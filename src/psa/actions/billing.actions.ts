// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';

/**
 * The body of Prepare Billing (hotcrm#2621). Each refusal is a code of the
 * action's `refusals` catalogue, and a reason under it where the code has
 * several, so the person reads it in their own language (the packs under
 * `../translations/`). The message given to `new Error` is for the log only.
 */
const PREPARE_BILLING_SOURCE = `
      const userId = ctx.session && ctx.session.userId ? String(ctx.session.userId) : '';
      const positions = (ctx.session && Array.isArray(ctx.session.positions)) ? ctx.session.positions : [];
      const refOf = (v) => (v && typeof v === 'object' ? String(v.id || '') : String(v || ''));
      const round2 = (v) => Math.round(v * 100) / 100;
      const num = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
      const day = (v) => (v ? String(v).slice(0, 10) : '');
      const id = ctx.recordId ? String(ctx.recordId) : '';
      const P = ctx.api.object('crm_project');
      const project = id ? await P.findOne({
        where: { id: id },
        fields: ['id', 'name', 'project_number', 'project_manager', 'billing_type', 'crm_sales_order', 'crm_contract'],
      }) : null;
      if (!project) throw Object.assign(new Error('prepare_billing: the project is gone'), { code: 'RECORD_NOT_FOUND' });

      // Who may run it: the project's own manager, a project director or the
      // PMO, and an administrator. The body writes as the system, so it judges
      // the caller first; a project member is none of these.
      const LEADS = ['crm_project_director', 'crm_pmo', 'platform_admin', 'org_owner', 'org_admin'];
      const manages = userId !== '' && refOf(project.project_manager) === userId;
      if (!manages && !positions.some((p) => LEADS.includes(p))) {
        throw Object.assign(new Error('prepare_billing: the caller may not bill this project'), { code: 'FORBIDDEN' });
      }
      if (project.billing_type === 'non_billable') {
        throw Object.assign(new Error('prepare_billing: a non-billable project'), { code: 'VALIDATION_FAILED', reason: 'non_billable' });
      }
      const through = day(input.through_date);
      if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(through)) {
        throw Object.assign(new Error('prepare_billing: no through date'), { code: 'VALIDATION_FAILED', reason: 'no_date' });
      }

      // The step goes under the project's order, or its contract when it has
      // no order; with neither there is no payment plan to put it on.
      const orderId = refOf(project.crm_sales_order);
      const contractId = refOf(project.crm_contract);
      if (!orderId && !contractId) {
        throw Object.assign(new Error('prepare_billing: no order or contract'), { code: 'VALIDATION_FAILED', reason: 'no_source' });
      }
      const source = orderId
        ? await ctx.api.object('crm_sales_order').findOne({ where: { id: orderId } })
        : await ctx.api.object('crm_contract').findOne({ where: { id: contractId } });
      if (!source) {
        throw Object.assign(new Error('prepare_billing: the order or contract is gone'), { code: 'VALIDATION_FAILED', reason: 'no_source' });
      }
      // Order to Cash turned off: checked before anything is written. A script
      // body's write into a disabled module's object is served (objectstack#34900,
      // ruled so), so nothing else would stop a step being left there. While a
      // module is disabled the platform withholds the fields it contributes from
      // every read, this body's included (measured on 19.0.0-next.3), so the
      // order's or contract's Planned, Order to Cash's own summary on both, is
      // present exactly while Order to Cash is on.
      if (!('planned_amount' in source)) {
        throw Object.assign(new Error('prepare_billing: Order to Cash is disabled'), { code: 'VALIDATION_FAILED', reason: 'o2c_off' });
      }
      // A Cancelled order takes no more billing (hotcrm#2940, ruling A): its
      // plan was taken off the books when it was cancelled, so a step put on
      // it would be billed against an order that no longer stands. Only
      // Cancelled (ruling 2a): a Completed order may still have time to bill.
      if (orderId && source.status === 'cancelled') {
        throw Object.assign(new Error('prepare_billing: the order is cancelled'), { code: 'VALIDATION_FAILED', reason: 'order_cancelled' });
      }

      // One platform transaction for the whole run (ctx.api.transaction):
      // the reads of what is unbilled, the step, and every stamp commit
      // together or not at all. A failure midway, a refusal below, or the
      // sandbox's wall clock cutting the run off rolls all of it back, so no
      // step and no stamp is left and a retry bills each row once.
      const PAGE = 200;
      const all = async (object, where, fields) => {
        const rows = [];
        for (let offset = 0; ; offset += PAGE) {
          const page = await ctx.api.object(object).find({ where: where, fields: fields, orderBy: [{ field: 'id', order: 'asc' }], top: PAGE, offset: offset });
          for (const r of page) rows.push(r);
          if (page.length < PAGE) return rows;
        }
      };
      // A refusal thrown inside (nothing to bill, a short count) leaves with its
      // own code once the unit has rolled back; any other error is rethrown as
      // it came, after the same rollback, and the platform answers it 500 with
      // its cause in the log. Nothing is wrapped as a refusal it is not.
      let result = null;
      await ctx.api.transaction(async () => {
        // What is taken: billable entries on the project's approved
        // timesheets, and the project's approved billable expenses, dated up
        // to the through date and on no step yet. Every read is keyed to the
        // project.
        const sheets = await all('crm_timesheet', { crm_project: id, status: 'approved' }, ['id']);
        const entries = sheets.length ? await all('crm_time_entry', {
          crm_timesheet: { $in: sheets.map((s) => String(s.id)) },
          is_billable: true,
          entry_date: { $lte: through },
          crm_billing_milestone: null,
        }, ['id', 'entry_date', 'bill_amount']) : [];
        const expenses = await all('crm_expense', {
          crm_project: id,
          status: 'approved',
          is_billable: true,
          expense_date: { $lte: through },
          crm_billing_milestone: null,
        }, ['id', 'expense_date', 'amount']);
        if (!entries.length && !expenses.length) {
          throw Object.assign(new Error('prepare_billing: nothing to bill'), { code: 'VALIDATION_FAILED', reason: 'nothing_to_bill', params: { through: through } });
        }

        // One step for the run. Its name is the project number and the dates
        // it covers, which read the same in every language (a script body is
        // given no locale). Planned for today: it is ready to bill now.
        const dates = entries.map((r) => day(r.entry_date)).concat(expenses.map((r) => day(r.expense_date))).filter(Boolean).sort();
        const from = dates.length ? dates[0] : through;
        const label = String(project.project_number || project.name || '');
        const total = round2(entries.reduce((s, r) => s + num(r.bill_amount), 0) + expenses.reduce((s, r) => s + num(r.amount), 0));
        const step = { name: label + ' ' + (from === through ? through : from + ' – ' + through), crm_project: id, origin: 'billing', planned_amount: total, planned_date: new Date().toISOString().slice(0, 10) };
        if (refOf(source.crm_account)) step.crm_account = refOf(source.crm_account);
        if (orderId) step.crm_sales_order = orderId;
        else step.crm_contract = contractId;
        const made = await ctx.api.object('crm_billing_milestone').insert(step);
        const stepId = refOf(made && made.id);

        // Each stamp lands only on a row still unbilled: another run that
        // took the same row first leaves it out. Then the rows on this step
        // are counted; a count short of what was summed means another run
        // billed some of them, and the whole run is rolled back and refused
        // rather than bill a row twice or a total that is not on its rows.
        // The predicate path (multi) is the engine's compare-and-set: it
        // writes only the rows matching every key, Billed On still empty
        // included; a by-id update would ignore that key.
        const stamp = async (object, rows) => {
          for (let i = 0; i < rows.length; i += PAGE) {
            const ids = rows.slice(i, i + PAGE).map((r) => String(r.id));
            await ctx.api.object(object).update({ crm_billing_milestone: stepId }, { where: { id: { $in: ids }, crm_billing_milestone: null }, multi: true });
          }
          return rows.length ? await ctx.api.object(object).count({ where: { crm_billing_milestone: stepId } }) : 0;
        };
        const stampedEntries = await stamp('crm_time_entry', entries);
        const stampedExpenses = await stamp('crm_expense', expenses);
        if (stampedEntries !== entries.length || stampedExpenses !== expenses.length) {
          throw Object.assign(new Error('prepare_billing: another run billed some of these rows first'), { code: 'CONFLICT' });
        }

        // The order's generated step (hotcrm#2939, deriving what hotcrm#2934
        // reduced run by run): the full-amount step the order's confirmation
        // generated (origin = order_confirmation) is the REMAINDER of the
        // plan, the order's Total Price less every other step of the order,
        // this run's own step included (the read is inside the run's unit, so
        // it sees it). Derived from what is there, not from what this run
        // billed, so a plan an earlier run or a deleted step left off is put
        // right too, an order billed before this rule included. The floor
        // (ruling 3A' on hotcrm#2942): never below what is received on the
        // step, nor below what is invoiced against it (the invoices naming it,
        // a cancelled one counting for nothing), nor below 0; a step with
        // money received or any invoice naming it is never deleted. When the
        // floor binds, the plan stays above the order and Payment Plan Differs
        // says so: an invoice already issued for the whole order is not
        // hidden by billing that takes the step down. At 0 with nothing on it
        // the step is deleted (ruling B-1 on hotcrm#2933). Only when the order has exactly one generated step
        // (ruling 3A on hotcrm#2938): with several there is no one remainder,
        // and they are left as they are. A cancelled order's plan is the
        // cancel flow's. A contract has no generated step, so a run on a
        // contract changes nothing else. Compare-and-set, like the stamps: the
        // write lands only while the step still holds the amount read, and
        // another writer between the read and the write refuses and rolls the
        // run back (CONFLICT, the retry derives again).
        let orderStep = null;
        if (orderId) {
          const order = await ctx.api.object('crm_sales_order').findOne({ where: { id: orderId }, fields: ['id', 'status', 'total_price'] });
          const plan = order && order.status !== 'cancelled'
            ? await all('crm_billing_milestone', { crm_sales_order: orderId }, ['id', 'origin', 'planned_amount', 'received_amount'])
            : [];
          const autos = plan.filter((s) => s.origin === 'order_confirmation');
          if (autos.length === 1) {
            const auto = autos[0];
            const autoId = refOf(auto.id);
            const before = num(auto.planned_amount);
            const received = num(auto.received_amount);
            const others = plan.filter((s) => refOf(s.id) !== autoId).reduce((s, r) => s + num(r.planned_amount), 0);
            const target = round2(num(order.total_price) - others);
            const invoices = await all('crm_invoice', { crm_billing_milestone: autoId }, ['id', 'amount', 'status']);
            const invoiced = round2(invoices.filter((v) => v.status !== 'cancelled').reduce((s, v) => s + num(v.amount), 0));
            const named = received > 0 || invoices.length > 0;
            const M = ctx.api.object('crm_billing_milestone');
            if (!(target > 0) && !named) {
              const gone = await M.delete({ where: { id: autoId, planned_amount: before }, multi: true });
              if (gone !== 1) {
                throw Object.assign(new Error('prepare_billing: the order\\'s plan changed during the run'), { code: 'CONFLICT' });
              }
              orderStep = { id: autoId, amount: 0, deleted: true };
            } else {
              const after = round2(Math.max(target, received, invoiced, 0));
              if (after !== before) {
                const written = await M.update({ planned_amount: after }, { where: { id: autoId, planned_amount: before }, multi: true });
                if (written !== 1) {
                  throw Object.assign(new Error('prepare_billing: the order\\'s plan changed during the run'), { code: 'CONFLICT' });
                }
              }
              orderStep = { id: autoId, amount: after, deleted: false };
            }
          }
        }
        result = { id: stepId, amount: total, time_entries: entries.length, expenses: expenses.length, order_step: orderStep };
      });
      return result;
`;

/**
 * Prepare Billing (hotcrm#2621, Project Delivery phase 3 step 3a; REQ-0002,
 * REQ-0007): a project's approved billable time and expenses, up to a date,
 * go on one new payment plan step under the project's order, or its contract
 * when it has no order. Finance then records the invoice and the payment as
 * for any step; billing is Order to Cash's (ruling 4 of 2026-11-15), and one
 * billing run is one plan step (`module-split-plan.md`, item 21).
 *
 * **What it takes.** Time entries that are billable, on an approved
 * timesheet of the project, dated up to the through date and on no step yet;
 * and the project's expenses that are billable, approved, dated up to the
 * through date and on no step yet. The step's Planned Amount is their total
 * (each entry's Amount to Bill, each expense's amount), the same figures the
 * project's Approved to Bill sums; its name is the project number and the
 * dates it covers. Each row taken is stamped with the step (Billed On), so a
 * second run takes only what is new. Nothing to take, and it refuses and
 * creates nothing.
 *
 * **The order's generated step** (hotcrm#2939; hotcrm#2934 reduced it run
 * by run). An order confirmed with no plan gets one step for its full amount
 * (`origin = order_confirmation`,
 * `src/o2c/flows/sales-order-confirmed-plan-step.flow.ts`). Each run, in its
 * transaction, sets that step to the plan's remainder: the order's Total
 * Price less every other step of the order, this run's included. So the plan
 * still adds up to the order and *Payment Plan Differs*
 * (`src/o2c/extensions/sales-order.extension.ts`) reads true only when the
 * plan really differs. The step never goes below what is received on it, nor
 * below what is invoiced against it (cancelled invoices aside), nor below 0
 * (ruling 3A' on hotcrm#2942); at 0 with no money and no invoice on it, it is
 * deleted. When a floor
 * binds the plan stays above the order, and the order says so. The order
 * must have exactly one generated step; with several they are left as they
 * are. A deleted billing step and a changed Total Price derive it the same
 * way (`billing_step_derive_remainder`, `src/o2c/objects/billing_milestone.hook.ts`;
 * `src/o2c/flows/sales-order-amount-plan-step.flow.ts`). The cases are
 * `test/psa-prepare-billing-order-step.test.ts`.
 *
 * **Who runs it.** The project's own manager, a project director or the PMO
 * (the `crm_project_director` and `crm_pmo` positions, which hold the
 * `project_manager` and `finance_controller` sets), and an administrator. ⛔
 * Never a project member. A script, so it writes as the system: the project
 * sets keep no create or edit grant on plan steps, and the body judges the
 * caller before it reads anything else. `visible` shows it to the same people
 * and not on a Non-billable project; the body refuses both again, because a
 * REST caller has no button.
 *
 * **Order to Cash disabled.** The step would be written into a disabled
 * module: a script body's write is served there (objectstack#34900, ruled
 * so), so the body refuses before it writes anything. The button is also
 * hidden then, because the caller's permissions leave the module's objects
 * out (`current_user.can`).
 *
 * **A Cancelled order** (hotcrm#2940, the maintainer's rulings 1A, 2a, 3a).
 * Cancelling an order deletes the plan steps that received nothing, which
 * clears Billed On on the rows they billed (objectstack#34899), and time can
 * still be approved after the cancel; without a check the next run would put
 * a new step on the cancelled order. So the body refuses a project whose order
 * is Cancelled, before it writes anything, and says to link the project to its
 * current order; relinked, the run bills onto that order. Only Cancelled: a
 * Completed order, and a contract in any status, are billed as before. The
 * button stays shown, so the person reads the reason. The cases are
 * `test/psa-prepare-billing-cancelled-order.test.ts`.
 *
 * **One transaction.** The probe (hotcrm#2618, on 18.5.0) measured no
 * transaction for a script body; since 19.0.0-next.3 the platform gives a body
 * `ctx.api.transaction` (capability `api.transaction`). The reads of what is
 * unbilled, the step and every stamp run in it: a failure midway, a refusal,
 * or the sandbox's wall clock cutting a long run off rolls back all of it, so
 * no step and no stamp is left and a retry bills each row once. Two runs at
 * the same time cannot bill a row twice: a stamp lands only on a row still
 * unbilled, the rows on the new step are then counted, and a count short of
 * what was summed refuses and rolls the run back (CONFLICT). The cases are
 * `test/psa-prepare-billing.test.ts` (a forced failure, two runs at once) and
 * `test/psa-prepare-billing-timeout.test.ts` (the wall clock).
 */
export const PrepareBillingAction: Action = {
  name: 'prepare_billing',
  label: 'Prepare Billing',
  objectName: 'crm_project',
  icon: 'receipt',
  type: 'script',
  description: 'Put the approved billable time and expenses up to a date on a new payment plan step of this project\'s order or contract.',
  submitText: 'Prepare',
  body: {
    language: 'js',
    source: PREPARE_BILLING_SOURCE,
    capabilities: ['api.read', 'api.write', 'api.transaction'],
    timeoutMs: 30000,
  },
  refusals: {
    FORBIDDEN: {
      message: 'Only the project\'s manager, a project director, the PMO or an administrator prepares billing.',
      status: 403,
    },
    RECORD_NOT_FOUND: {
      message: 'This project no longer exists.',
      status: 404,
    },
    VALIDATION_FAILED: {
      message: 'Nothing was billed.',
      status: 400,
      params: ['through'],
      reasons: {
        no_date: { message: 'Choose the date to bill up to.' },
        non_billable: { message: 'This project is Non-billable, so it is not billed.' },
        no_source: { message: 'Link this project to its order or its contract first: the billing step goes on that order\'s or contract\'s payment plan.' },
        o2c_off: { message: 'Order to Cash is turned off, so there is no payment plan to bill on. Ask an administrator to turn it on.' },
        order_cancelled: { message: 'This project\'s order is Cancelled, so nothing more is billed on it. Link the project to its current order, then prepare billing again.' },
        nothing_to_bill: { message: 'There is no approved billable time or expense up to {{through}} that is not billed yet.' },
      },
    },
    CONFLICT: {
      message: 'Billing could not be prepared, and nothing was billed: no payment plan step was kept and no time or expense was marked as billed. Try again.',
      status: 409,
    },
  },
  params: [
    { name: 'through_date', label: 'Bill Up To', type: 'date', required: true, helpText: 'Approved billable time and expenses dated up to this day are billed.' },
  ],
  locations: ['record'],
  visible: P`!(has(record.billing_type) && record.billing_type == "non_billable")
    && current_user.can("crm_billing_milestone", "read")
    && ((has(record.project_manager) && record.project_manager == current_user.id)
      || "crm_project_director" in current_user.positions || "crm_pmo" in current_user.positions
      || "platform_admin" in current_user.positions || "org_owner" in current_user.positions || "org_admin" in current_user.positions)`,
  successMessage: 'Billing prepared for {{ record.name }}: a new payment plan step holds the approved billable time and expenses.',
  refreshAfter: true,
};

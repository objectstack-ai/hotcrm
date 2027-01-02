// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api';
import { createSellerCompanyHook } from './_seller-company';

/**
 * Contract lifecycle hook.
 *
 * - The status moves by the buttons and the approval only; submitting stamps
 *   what the approval reads; Pending Signature locks the terms; uploading
 *   the signed copy activates it (`contract_approval_status`, hotcrm#3086).
 * - The contract's form, its order contract's value, and the change inputs
 *   only an applied change order writes (`contract_form_and_change`,
 *   hotcrm#2804, #3093). A person's direct change of the signed terms of an
 *   Activated or Expired contract is refused there too (hotcrm#3220).
 * - Refuses an `end_date` before `start_date` as such, then validates
 *   `end_date` ≈ `start_date + contract_term_months`.
 * - On a write that files the signed copy (`signed_copy`): fills
 *   `signed_date` when it is empty (#2317).
 * - On `activated`: stamps `signed_date` (if missing) on the activating write
 *   itself, then promotes the account to `customer`. Renewal reminders are
 *   owned by the `contract_renewal` flow.
 * - A person never deletes an Activated or Expired contract, administrators
 *   included, and anyone but an administrator deletes only a Draft never
 *   submitted for approval (`contract_delete_guard`, hotcrm#2875, #3087).
 * - No new contract while the account is Pending or Rejected in account
 *   approval (`contract_account_approval`, hotcrm#2981).
 */

// NB: helpers used by handlers are declared INSIDE each handler — L2 hook
// bodies run body-only in the QuickJS sandbox, so module scope is not
// available at runtime (cf. opportunity.hook.ts). Module-level copies were
// dead code that invited silent divergence.

/**
 * The contract's form, an order contract's value, and Change (hotcrm#2804,
 * maintainer ruling 2026-11-26). Runs before `contract_validation`, so the
 * term check judges the dates a Change leaves behind.
 *
 * **Form.** A person picks Framework or Other while the contract is a draft;
 * Order is made by Draft Contract alone, whose insert is elevated. So a
 * person who writes Order, or moves an order contract to another form, or
 * changes the form of a contract that is no longer a draft, is refused.
 * `readonlyWhen` on `contract_form` keeps the form read-only in those states
 * and would drop the write in silence; the refusal says why.
 *
 * **Backfill (ruling item 7).** A contract saved before the form existed
 * takes it on its next write, by the rule as written: drafted by the draft
 * action (it carries the drafted mark, `automation_key`, and an order names
 * it) ⇒ Order, with that order as its source; no amount ⇒ Other; the rest ⇒
 * Framework. Its value is left alone: an order contract whose value already
 * differs from its order shows Differs from the Order Amount, and
 * `scripts/backfill-contract-form.ts` lists them, but nothing corrects them.
 *
 * **An order contract's value.** While the contract is a draft it follows its
 * order: when the platform rewrites `linked_order_amount` (the order's total,
 * summed; a system write after any order under the contract changes), the
 * value takes it. A person never types it; their direct write is refused.
 * Once activated it stays as signed: a later order change shows Differs from
 * the Order Amount, and a change order with Take Order Amount takes the new
 * amount.
 *
 * **Change, through a change order (hotcrm#3093).** On an activated contract
 * the value, the end date and the payment terms are locked (`readonlyWhen`,
 * every caller). A person's direct write to one is refused here, by name.
 * Change (`../actions/contract.actions.ts`) makes a change order
 * (`crm_contract_change`); once it is approved and its supplementary
 * agreement is uploaded, `contract_change_effect` writes, AS THE SYSTEM, a
 * reason, the agreement and the `change_new_*` inputs. A person's write of
 * those inputs is refused (`FORBIDDEN`, reason `change_order`): that was the
 * old door, which changed the contract on save with no approval. On the
 * system's write this hook requires the reason and a NEW agreement, moves
 * each input given onto its field, takes the order's amount on Take Order
 * Amount (an order contract is offered no amount), re-counts the term's
 * months when the new end date leaves them out of step, and clears the
 * inputs. The fields' history records each value before and after, who and
 * when. A value written here is derived, not the caller's, so the lock keeps
 * it. The status stays Activated.
 */
const contractFormAndChange: Hook = {
  name: 'contract_form_and_change',
  object: 'crm_contract',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 150,
  description: "Hold the contract's form, keep a draft order contract's value on its order, refuse a person's write of the change inputs, and apply an applied change order to an activated contract.",
  refusals: {
    FORBIDDEN: {
      message: 'An order contract is drafted from its order with Draft Contract. Choose Framework Agreement or Other.',
      status: 403,
      reasons: {
        change_order: { message: "A contract's change inputs are written only by an applied change order. Choose Change to make one: the contract changes once it is approved and the supplementary agreement is uploaded on it." },
      },
    },
    RECORD_LOCKED: {
      message: "An order contract's value is its order's amount: change the order, and a draft contract follows it.",
      status: 409,
      reasons: {
        form: { message: "A contract's form is chosen while it is a draft, and an order contract stays an order contract." },
        contract_value: { message: "An activated contract's Contract Value changes only through a change order: choose Change, and the change applies once it is approved and the supplementary agreement is uploaded on it." },
        end_date: { message: "An activated contract's End Date changes only through a change order: choose Change, and the change applies once it is approved and the supplementary agreement is uploaded on it." },
        payment_terms: { message: "An activated contract's Payment Terms change only through a change order: choose Change, and the change applies once it is approved and the supplementary agreement is uploaded on it." },
        start_date: { message: "An activated contract's Start Date is set by the signed contract and is not edited directly: it changes only through a change order. Choose Change, and the change takes effect once it is approved and the supplementary agreement is uploaded on it." },
        contract_term_months: { message: "An activated contract's Contract Term (Months) is set by the signed contract and is not edited directly: it changes only through a change order. Choose Change, and the change takes effect once it is approved and the supplementary agreement is uploaded on it." },
        billing_frequency: { message: "An activated contract's Billing Frequency is set by the signed contract and is not edited directly: it changes only through a change order. Choose Change, and the change takes effect once it is approved and the supplementary agreement is uploaded on it." },
        contract_type: { message: "An activated contract's Contract Type is set by the signed contract and is not edited directly: it changes only through a change order. Choose Change, and the change takes effect once it is approved and the supplementary agreement is uploaded on it." },
        special_terms: { message: "An activated contract's Special Terms are set by the signed contract and are not edited directly: they change only through a change order. Choose Change, and the change takes effect once it is approved and the supplementary agreement is uploaded on it." },
        crm_account: { message: "An activated contract's Account is set by the signed contract and is not edited directly: it changes only through a change order. Choose Change, and the change takes effect once it is approved and the supplementary agreement is uploaded on it." },
        signed_date: { message: "An activated contract's Signed Date is set by the signed contract and is not edited directly: it changes only through a change order. Choose Change, and the change takes effect once it is approved and the supplementary agreement is uploaded on it." },
        signed_by: { message: "An activated contract's Signed By is set by the signed contract and is not edited directly: it changes only through a change order. Choose Change, and the change takes effect once it is approved and the supplementary agreement is uploaded on it." },
        signed_copy: { message: "An activated contract's Signed Copy is the contract as signed and is not replaced: a supplementary agreement goes on a change order. Choose Change, and the change takes effect once it is approved and the supplementary agreement is uploaded on it." },
        expired: { message: "An expired contract stays on record as it was signed: its terms, its account and the facts of its signing are not edited. A renewal is a new contract." },
      },
    },
    VALIDATION_FAILED: {
      message: 'A change order applies with its reason and its newly uploaded supplementary agreement.',
      status: 400,
      reasons: {
        not_activated: { message: 'A change order applies only to an activated contract, and this contract is not activated.' },
        order_value: { message: "An order contract's value is not typed in a change: choose Take Order Amount to take the order's amount." },
      },
    },
  },
  handler: async (ctx: HookContext) => {
    // The refusal envelope (#1075). Mirrored from `src/sales/objects/_refusal.ts` because a
    // lowered body has no module scope and `extractHookBody` THROWS on an
    // import; `test/refusal-envelope.test.ts` pins every copy against it.
    function refuse(
      message: string,
      code: string,
      status: number,
      userMessage: string = message,
    ): Error {
      const err = new Error(message) as Error & {
        code: string;
        status: number;
        userMessage: string;
      };
      err.code = code;
      err.status = status;
      err.userMessage = userMessage;
      return err;
    }
    // Empty: absent, null, or a blank string. A file value is an id or an
    // object; either is a value.
    function blank(v: unknown): boolean {
      return v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
    }
    // Two stored values are the same value: blanks are one value, numbers by
    // number (a currency may arrive as a string), dates by their day, files
    // by their serialized form.
    function same(a: unknown, b: unknown): boolean {
      if (blank(a) && blank(b)) return true;
      if (blank(a) || blank(b)) return false;
      if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b);
      if (typeof a === 'string' && typeof b === 'string') {
        // Two dates compare by their day, every other text whole.
        const date = /^\d{4}-\d{2}-\d{2}(?:[T ][\d:.]+(?:Z|[+-][\d:]+)?)?$/;
        return a.trim() === b.trim() || (date.test(a) && date.test(b) && a.slice(0, 10) === b.slice(0, 10));
      }
      return JSON.stringify(a) === JSON.stringify(b);
    }
    // A locked field's new value against its stored one (hotcrm#3220), each
    // by what it is: a date by its day (a stored date may come back as a
    // timestamp), the signed copy and the account by their id (the read shape
    // `{ id, name, ... }` sent back unchanged is the same file, the same
    // account), a number by its number, and any other text exactly, so a
    // Signed By or Special Terms that keeps its first characters is still a
    // change.
    const LOCKED_DATES = new Set(['start_date', 'end_date', 'signed_date']);
    const idOf = (v: unknown): unknown =>
      v !== null && typeof v === 'object' && 'id' in (v as Record<string, unknown>) ? (v as Record<string, unknown>).id : v;
    function sameLocked(field: string, a: unknown, b: unknown): boolean {
      if (blank(a) && blank(b)) return true;
      if (blank(a) || blank(b)) return false;
      if (field === 'signed_copy' || field === 'crm_account') {
        const [x, y] = [idOf(a), idOf(b)];
        return typeof x !== 'object' && typeof y !== 'object' ? String(x) === String(y) : JSON.stringify(x) === JSON.stringify(y);
      }
      if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b);
      if (typeof a === 'string' && typeof b === 'string') {
        return LOCKED_DATES.has(field) ? a.slice(0, 10) === b.slice(0, 10) : a === b;
      }
      return JSON.stringify(a) === JSON.stringify(b);
    }
    // As `contract_validation` counts them, and spelled the same: whole months
    // on the UTC calendar, the End Date inclusive (hotcrm#3221).
    // `test/contract-term-months.test.ts` pins the two copies to one answer.
    function monthsBetween(startISO: string, endISO: string): number {
      const s = new Date(startISO);
      const e = new Date(endISO);
      e.setUTCDate(e.getUTCDate() + 1);
      const monthEnd = new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth() + 1, 0)).getUTCDate();
      return (
        (e.getUTCFullYear() - s.getUTCFullYear()) * 12 +
        (e.getUTCMonth() - s.getUTCMonth()) +
        (e.getUTCDate() >= Math.min(s.getUTCDate(), monthEnd) ? 0 : -1)
      );
    }

    const { event, input, previous } = ctx;
    // A person, not an automation: the drafting flows and the platform's own
    // roll-up write as the system.
    const person = Boolean(ctx.user?.id) && !ctx.session?.isSystem;

    if (event === 'beforeInsert') {
      if (person && input.contract_form === 'order') {
        throw refuse(
          'An order contract is drafted from its order with Draft Contract. Choose Framework Agreement or Other.',
          'FORBIDDEN',
          403,
        );
      }
      return;
    }

    const prev = previous ?? {};
    let form = typeof prev.contract_form === 'string' ? prev.contract_form : '';
    let backfilled = false;

    // ── Backfill: a contract saved before the form existed (ruling item 7).
    // The rule decides, whatever form the write carries.
    if (form === '') {
      let derived = 'framework';
      let sourceOrder = '';
      const api = ctx.api as HookApi | undefined;
      const id = typeof input.id === 'string' ? input.id : (typeof prev.id === 'string' ? prev.id : '');
      if (api && id && !blank(prev.automation_key)) {
        const orders = await api.object('crm_sales_order').find({
          where: { crm_contract: id }, fields: ['id', 'created_at'], top: 50,
        });
        // The earliest order naming it: the one whose Draft Contract drafted it.
        const first = orders
          .filter((o) => typeof o.id === 'string')
          .sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')))[0];
        if (first) {
          derived = 'order';
          sourceOrder = String(first.id);
        }
      }
      if (derived !== 'order') {
        const value = 'contract_value' in input ? input.contract_value : prev.contract_value;
        if (blank(value) || Number(value) === 0) derived = 'other';
      }
      input.contract_form = derived;
      if (sourceOrder) input.crm_sales_order = sourceOrder;
      form = derived;
      backfilled = true;
    }

    const status = typeof prev.status === 'string' ? prev.status : '';

    // ── The form.
    if (person && !backfilled && 'contract_form' in input && !same(input.contract_form, form)) {
      if (input.contract_form === 'order') {
        throw refuse(
          'An order contract is drafted from its order with Draft Contract. Choose Framework Agreement or Other.',
          'FORBIDDEN',
          403,
        );
      }
      if (form === 'order' || status !== 'draft') {
        throw Object.assign(refuse(
          "A contract's form is chosen while it is a draft, and an order contract stays an order contract.",
          'RECORD_LOCKED',
          409,
        ), { reason: 'form' });
      }
    }

    // ── A person's direct write to a locked field. Each by its label (#2338
    // item 12; `test/refusal-labels.test.ts`). Judged on the STORED status:
    // the save that uploads the signed copy, and so activates the contract,
    // is not a write to an activated contract (hotcrm#3220).
    if (person && status === 'activated') {
      const LOCKED: Array<[string, string]> = [
        ['contract_value', "An activated contract's Contract Value changes only through a change order: choose Change, and the change applies once it is approved and the supplementary agreement is uploaded on it."],
        ['end_date', "An activated contract's End Date changes only through a change order: choose Change, and the change applies once it is approved and the supplementary agreement is uploaded on it."],
        ['payment_terms', "An activated contract's Payment Terms change only through a change order: choose Change, and the change applies once it is approved and the supplementary agreement is uploaded on it."],
        // The terms lock on activation (hotcrm#3220): the other terms, the
        // account and the facts of the signing are set by the signed
        // contract. No change order carries them, so the refusal says the
        // change goes through one, the supplementary agreement included.
        ['start_date', "An activated contract's Start Date is set by the signed contract and is not edited directly: it changes only through a change order. Choose Change, and the change takes effect once it is approved and the supplementary agreement is uploaded on it."],
        ['contract_term_months', "An activated contract's Contract Term (Months) is set by the signed contract and is not edited directly: it changes only through a change order. Choose Change, and the change takes effect once it is approved and the supplementary agreement is uploaded on it."],
        ['billing_frequency', "An activated contract's Billing Frequency is set by the signed contract and is not edited directly: it changes only through a change order. Choose Change, and the change takes effect once it is approved and the supplementary agreement is uploaded on it."],
        ['contract_type', "An activated contract's Contract Type is set by the signed contract and is not edited directly: it changes only through a change order. Choose Change, and the change takes effect once it is approved and the supplementary agreement is uploaded on it."],
        ['special_terms', "An activated contract's Special Terms are set by the signed contract and are not edited directly: they change only through a change order. Choose Change, and the change takes effect once it is approved and the supplementary agreement is uploaded on it."],
        ['crm_account', "An activated contract's Account is set by the signed contract and is not edited directly: it changes only through a change order. Choose Change, and the change takes effect once it is approved and the supplementary agreement is uploaded on it."],
        ['signed_date', "An activated contract's Signed Date is set by the signed contract and is not edited directly: it changes only through a change order. Choose Change, and the change takes effect once it is approved and the supplementary agreement is uploaded on it."],
        ['signed_by', "An activated contract's Signed By is set by the signed contract and is not edited directly: it changes only through a change order. Choose Change, and the change takes effect once it is approved and the supplementary agreement is uploaded on it."],
        ['signed_copy', "An activated contract's Signed Copy is the contract as signed and is not replaced: a supplementary agreement goes on a change order. Choose Change, and the change takes effect once it is approved and the supplementary agreement is uploaded on it."],
      ];
      for (const [field, sentence] of LOCKED) {
        if (!(field in input)) continue;
        if (!sameLocked(field, input[field], prev[field])) {
          throw Object.assign(refuse(sentence, 'RECORD_LOCKED', 409), { reason: field });
        }
        // Unchanged, so not written: `sameLocked` reads only the id of a file
        // or an account, and `{ id: <stored id>, name: <another> }` must not
        // reach storage. Only the stored value stays (hotcrm#3220 review).
        delete input[field];
      }
    }
    // An Expired contract keeps the same fields locked (hotcrm#3220, an
    // interim choice of the coordinator's pending the maintainer's approval).
    // No change order applies to it, so the refusal says what it is: the
    // contract as signed, and a renewal is a new contract. Terminated is not
    // locked here: a Draft can be terminated too.
    if (person && status === 'expired') {
      const LOCKED_EXPIRED = [
        'contract_value', 'end_date', 'payment_terms', 'start_date', 'contract_term_months', 'billing_frequency',
        'contract_type', 'special_terms', 'crm_account', 'signed_date', 'signed_by', 'signed_copy',
      ];
      for (const field of LOCKED_EXPIRED) {
        if (!(field in input)) continue;
        if (!sameLocked(field, input[field], prev[field])) {
          throw Object.assign(refuse(
            "An expired contract stays on record as it was signed: its terms, its account and the facts of its signing are not edited. A renewal is a new contract.",
            'RECORD_LOCKED',
            409,
          ), { reason: 'expired' });
        }
        delete input[field]; // unchanged, so not written: as on an Activated contract above
      }
    }
    if (person && form === 'order' && 'contract_value' in input && !same(input.contract_value, prev.contract_value)) {
      throw refuse(
        "An order contract's value is its order's amount: change the order, and a draft contract follows it.",
        'RECORD_LOCKED',
        409,
      );
    }

    // ── A draft order contract follows its order. Only the platform's own
    // roll-up write carries `linked_order_amount` this far: a person's copy of a
    // summary field is held back from hooks and dropped. A CHANGE of the
    // amount, from one the contract already held: not the write that
    // backfills the form, and not the first value the platform materialises
    // on a contract that predates the field (`os migrate summary-nulls`,
    // NULL → the order's total). Neither may correct an old value (ruling
    // item 7); the next change of the order does. A new contract is born
    // holding 0 (its orders are named after it), so its first order counts.
    if (ctx.session?.isSystem && !backfilled && form === 'order' && status === 'draft' && 'linked_order_amount' in input
      && typeof prev.linked_order_amount === 'number' && !same(input.linked_order_amount, prev.linked_order_amount)) {
      input.contract_value = blank(input.linked_order_amount) ? 0 : Number(input.linked_order_amount);
    }

    // ── The write that activates the contract is not a Change (hotcrm#2947).
    // Change applies to a contract that is ALREADY activated; on the save that
    // moves it into Activated, whatever change inputs ride along — a
    // whole-record fallback echoing the staging fields, or a stale reason —
    // are not a change request. They are dropped rather than judged, so the
    // activation saves on its own merits (signed copy, status progression)
    // and records no change. The staging fields hold nothing between Changes,
    // so they are written empty; the reason and the amendment keep their
    // stored values.
    if ('status' in input && input.status === 'activated' && status !== 'activated') {
      if ('change_new_value' in input) input.change_new_value = null;
      if ('change_new_end_date' in input) input.change_new_end_date = null;
      if ('change_new_payment_terms' in input) input.change_new_payment_terms = null;
      if ('change_from_order' in input) input.change_from_order = false;
      if ('change_reason' in input) delete input.change_reason;
      if ('change_amendment' in input) delete input.change_amendment;
      return;
    }

    // ── Change.
    const staged = !blank(input.change_new_value) || !blank(input.change_new_end_date)
      || !blank(input.change_new_payment_terms) || input.change_from_order === true;
    const recorded = ('change_reason' in input && !same(input.change_reason, prev.change_reason))
      || ('change_amendment' in input && !same(input.change_amendment, prev.change_amendment));
    if (!staged && !recorded) return;

    // The old door is closed (hotcrm#3093): the change inputs are the change
    // order's apply step, written as the system (`contract_change_effect`,
    // `./contract_change.hook.ts`). A person's write of them — the API, an
    // import, a whole-record save — is refused, whatever the contract's
    // status, so no change reaches an activated contract without approval.
    if (person) {
      throw Object.assign(refuse(
        "A contract's change inputs are written only by an applied change order. Choose Change to make one: the contract changes once it is approved and the supplementary agreement is uploaded on it.",
        'FORBIDDEN',
        403,
      ), { reason: 'change_order' });
    }

    if (status !== 'activated' || ('status' in input && input.status !== 'activated')) {
      throw Object.assign(refuse(
        'A change order applies only to an activated contract, and this contract is not activated.',
        'VALIDATION_FAILED',
        400,
      ), { reason: 'not_activated' });
    }
    if (blank(input.change_reason) || blank(input.change_amendment) || same(input.change_amendment, prev.change_amendment)) {
      throw refuse('A change order applies with its reason and its newly uploaded supplementary agreement.', 'VALIDATION_FAILED', 400);
    }
    if (form === 'order' && !blank(input.change_new_value)) {
      throw Object.assign(refuse(
        "An order contract's value is not typed in a change: choose Take Order Amount to take the order's amount.",
        'VALIDATION_FAILED',
        400,
      ), { reason: 'order_value' });
    }

    if (form === 'order') {
      if (input.change_from_order === true) {
        input.contract_value = blank(prev.linked_order_amount) ? 0 : Number(prev.linked_order_amount);
      }
    } else if (!blank(input.change_new_value)) {
      input.contract_value = Number(input.change_new_value);
    }
    if (!blank(input.change_new_end_date)) {
      const end = String(input.change_new_end_date).slice(0, 10);
      input.end_date = end;
      const start = typeof prev.start_date === 'string' ? prev.start_date : '';
      const term = typeof prev.contract_term_months === 'number' ? prev.contract_term_months : 0;
      if (start && end > start) {
        const calc = monthsBetween(start, end);
        if (!term || Math.abs(calc - term) > 1) input.contract_term_months = Math.max(1, calc);
      }
    }
    if (!blank(input.change_new_payment_terms)) {
      input.payment_terms = input.change_new_payment_terms;
    }
    input.change_new_value = null;
    input.change_new_end_date = null;
    input.change_new_payment_terms = null;
    input.change_from_order = false;
  },
};

/**
 * The contract's status moves by its buttons and its approval (hotcrm#3086,
 * the contract-approval plan of 2026-12-24). Runs before
 * `contract_form_and_change` (150), so the activation it derives is the one
 * the rest of the chain sees.
 *
 * **Nobody sets the status by hand.** A person's status change is one of the
 * buttons' moves or it is refused:
 *
 *   - Submit for Approval: Draft → In Approval, which starts
 *     `contract_approval` (`../flows/contract-approval.flow.ts`);
 *   - Back to Draft: Pending Signature → Draft, to change the terms and
 *     submit again;
 *   - Terminate: Draft or Pending Signature → Terminated, with its reason
 *     (`termination_reason`, hotcrm#3279). On an Activated contract the button
 *     makes a change order instead: see below;
 *   - Pending Signature → Activated, which is what uploading the signed copy
 *     does (below); a write that says so outright, with the copy, is the
 *     same move.
 *
 * The approval writes Pending Signature, and Draft on a rejection or a
 * recall, as the platform: those writes carry no person and are not judged
 * here. Every other move a person asks for — into Pending Signature or
 * Activated before approval above all — is refused, through the API as on
 * the form. In Approval itself is held by the approval's lock.
 *
 * **The administrator's one entry.** An administrator (`platform_admin`,
 * `org_owner`, `org_admin`) may make any other move the status route
 * allows, with Set Status (`set_contract_status`), which asks for the reason
 * in `status_change_reason`: a move off the buttons' path without a NEW
 * reason is refused. Both fields keep their history, so every use is
 * recorded with who and when. It is for importing historical contracts and
 * fixing data. Nobody else writes the reason.
 *
 * **An Activated contract ends only through its approval (hotcrm#3279).** The
 * move Activated → Terminated is refused to everyone — a rep, a sales manager,
 * an automation writing as the system — unless an Approved change order of the
 * kind Termination is open on the contract and the write is the system's, which
 * is `contract_change_effect` applying it (`./contract_change.hook.ts`). The one
 * other way is an administrator's Set Status with its reason, which is copied
 * to the Termination Reason when none is given. Every move into Terminated
 * stamps the day. The move is judged, never the state: a contract terminated
 * before this rule saves its other edits with no reason.
 *
 * **A new contract starts as a Draft**, except an administrator's import:
 * a person who is not an administrator creating a contract in any other
 * status is refused (the status route already refuses In Approval to
 * everyone, it has no request behind it).
 *
 * **Submitting stamps the approval's inputs** on the submitting write itself,
 * so the request's snapshot carries them: Submitted By (the person) and the
 * Approval Amount — an order contract's order amount (`linked_order_amount`,
 * its value when that has never been counted), any other contract's value.
 *
 * **Pending Signature locks the terms.** A person's write that changes the
 * value, the dates, the term, the payment terms, the billing frequency, the
 * special terms, the contract type, the account, the primary contact or the
 * seller company (hotcrm#3066) of a
 * Pending Signature contract is refused (administrators included: the way is
 * Back to Draft and a new approval). `readonlyWhen` holds the same fields
 * read-only on the form.
 *
 * **Uploading the signed copy activates it.** A write that files a new
 * signed copy on a Pending Signature contract moves it to Activated in the
 * same write, whoever writes it, so the signed-date stamp, the account's
 * promotion, the billing hand-off and the expiry and renewal sweeps see an
 * activation exactly as before.
 *
 * **A sales rep writes a Draft, and a Pending Signature contract's signed
 * copy (hotcrm#3087).** A rep holds edit on Contract (`sales-rep.profile.ts`)
 * to draft their own contracts, and the card is plain that a contract In
 * Approval or in effect is not edited directly. So a person who keeps none
 * of the positions that run contracts — `crm_sales_manager`,
 * `crm_sales_director` or an administrator's — writes a contract only while
 * it is a Draft or Pending Signature (where the terms are locked above, and
 * the signed copy and Back to Draft are what is left); In Approval is the approval's lock. Any other write of theirs that changes a field
 * is refused (`locked` below). A sales manager keeps Change on an Activated
 * contract until the change order replaces it (hotcrm#2809, #3093).
 */
const contractApprovalStatus: Hook = {
  name: 'contract_approval_status',
  object: 'crm_contract',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 140,
  description: "Move a contract's status only by its buttons and its approval, stamp what the approval reads when it is submitted, lock the terms while it waits for signature, and activate it when its signed copy is uploaded.",
  refusals: {
    FORBIDDEN: {
      message: "A contract's status is not set by hand: Submit for Approval, Back to Draft and Terminate move it, its approval decides it, and uploading the signed copy activates it.",
      status: 403,
      reasons: {
        insert: { message: 'A new contract starts as a Draft. Submit it for approval when it is ready.' },
        approval: { message: 'A contract moves to Pending Signature only when its approval is approved. Submit it for approval.' },
        activate: { message: 'A contract is activated by uploading its signed copy, once its approval is approved and it is Pending Signature.' },
        reason_field: { message: 'Only an administrator sets the status by hand, with Set Status and a reason.' },
        terminate: { message: "An activated contract is terminated only through an approval: choose Terminate and give the reason. The contract ends once the change order it makes is approved. If you do not see that button, ask the contract's owner or a sales manager." },
        termination_reason: { message: 'The termination reason is written by Terminate, and is not edited afterwards.' },
        locked: { message: 'A sales rep edits a contract while it is a Draft. Once it is submitted, its approval decides it; once it is activated, it changes or ends only with Change or Terminate, which make a change order for approval.' },
      },
    },
    VALIDATION_FAILED: {
      message: 'Give the reason for setting the status by hand.',
      status: 400,
      reasons: {
        termination_reason: { message: 'Give the reason for terminating the contract.' },
      },
    },
    RECORD_LOCKED: {
      message: 'This contract is approved and waiting for signature, so its terms are locked. Send it back to Draft to change them, then submit it for approval again.',
      status: 409,
    },
  },
  handler: async (ctx: HookContext & { timezone?: string }) => {
    // The refusal envelope (#1075). Mirrored from `src/sales/objects/_refusal.ts` because a
    // lowered body has no module scope and `extractHookBody` THROWS on an
    // import; `test/refusal-envelope.test.ts` pins every copy against it.
    function refuse(
      message: string,
      code: string,
      status: number,
      userMessage: string = message,
    ): Error {
      const err = new Error(message) as Error & {
        code: string;
        status: number;
        userMessage: string;
      };
      err.code = code;
      err.status = status;
      err.userMessage = userMessage;
      return err;
    }
    function blank(v: unknown): boolean {
      return v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
    }
    // As `contract_form_and_change` compares stored values.
    function same(a: unknown, b: unknown): boolean {
      if (blank(a) && blank(b)) return true;
      if (blank(a) || blank(b)) return false;
      if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b);
      if (typeof a === 'string' && typeof b === 'string') {
        // Two dates compare by their day, every other text whole.
        const date = /^\d{4}-\d{2}-\d{2}(?:[T ][\d:.]+(?:Z|[+-][\d:]+)?)?$/;
        return a.trim() === b.trim() || (date.test(a) && date.test(b) && a.slice(0, 10) === b.slice(0, 10));
      }
      return JSON.stringify(a) === JSON.stringify(b);
    }
    const forbid = (message: string, reason?: string): Error =>
      Object.assign(refuse(message, 'FORBIDDEN', 403), reason ? { reason } : {});

    const input = (ctx.input ?? {}) as Record<string, unknown>;
    const prev = (ctx.previous ?? {}) as Record<string, unknown>;
    const userId = ctx.user?.id ? String(ctx.user.id) : '';
    const person = userId !== '' && !ctx.session?.isSystem;
    const ADMIN_IDENTITIES = ['platform_admin', 'org_owner', 'org_admin'];
    const admin = ((ctx.session?.positions ?? []) as string[]).some((p) => ADMIN_IDENTITIES.includes(p));
    const asked = 'status' in input && !blank(input.status) ? String(input.status) : '';
    const reasonGiven = 'status_change_reason' in input && !blank(input.status_change_reason)
      && !same(input.status_change_reason, prev.status_change_reason);

    if (person && !admin && reasonGiven) {
      throw forbid('Only an administrator sets the status by hand, with Set Status and a reason.', 'reason_field');
    }

    // The termination reason travels with the move into Terminated, and with
    // no other save.
    const text = (v: unknown): string => (blank(v) ? '' : String(v).trim());
    const terminating = asked === 'terminated' && prev.status !== 'terminated';
    if (person && !admin && !terminating && 'termination_reason' in input
      && !same(input.termination_reason, prev.termination_reason)) {
      throw forbid('The termination reason is written by Terminate, and is not edited afterwards.', 'termination_reason');
    }

    if (ctx.event === 'beforeInsert') {
      if (person && !admin && asked !== '' && asked !== 'draft') {
        throw forbid('A new contract starts as a Draft. Submit it for approval when it is ready.', 'insert');
      }
      return;
    }

    const was = typeof prev.status === 'string' && prev.status !== '' ? prev.status : 'draft';
    const moving = asked !== '' && asked !== was;

    // ── A sales rep writes a Draft or a Pending Signature contract (hotcrm#3087).
    // Everyone else who may edit a contract holds one of these positions.
    const KEEPERS = ['crm_sales_manager', 'crm_sales_director', ...ADMIN_IDENTITIES];
    const keeper = ((ctx.session?.positions ?? []) as string[]).some((p) => KEEPERS.includes(p));
    // In Approval is the approval's own lock (`lockRecord`), not judged here.
    if (person && !keeper && was !== 'draft' && was !== 'pending_signature' && was !== 'in_approval'
      && !(was === 'activated' && asked === 'terminated')) {
      // Bookkeeping the platform writes beside a person's patch is no edit.
      const BOOKKEEPING = ['id', 'created_at', 'created_by', 'updated_at', 'updated_by', 'modified_at', 'modified_by', 'organization_id'];
      const changed = Object.keys(input).some((field) => !BOOKKEEPING.includes(field) && !same(input[field], prev[field]));
      if (changed) {
        throw forbid(
          'A sales rep edits a contract while it is a Draft. Once it is submitted, its approval decides it; once it is activated, it changes or ends only with Change or Terminate, which make a change order for approval.',
          'locked',
        );
      }
    }

    // ── A person's move: the buttons', or an administrator's with a reason.
    if (person && moving) {
      const button = (was === 'draft' && asked === 'in_approval')
        || (was === 'pending_signature' && (asked === 'draft' || asked === 'activated'))
        || (asked === 'terminated' && (was === 'draft' || was === 'pending_signature'));
      if (!button) {
        if (admin) {
          if (!reasonGiven) throw refuse('Give the reason for setting the status by hand.', 'VALIDATION_FAILED', 400);
        } else if (was === 'activated' && asked === 'terminated') {
          throw forbid("An activated contract is terminated only through an approval: choose Terminate and give the reason. The contract ends once the change order it makes is approved. If you do not see that button, ask the contract's owner or a sales manager.", 'terminate');
        } else if (asked === 'pending_signature') {
          throw forbid('A contract moves to Pending Signature only when its approval is approved. Submit it for approval.', 'approval');
        } else if (asked === 'activated') {
          throw forbid('A contract is activated by uploading its signed copy, once its approval is approved and it is Pending Signature.', 'activate');
        } else {
          throw forbid("A contract's status is not set by hand: Submit for Approval, Back to Draft and Terminate move it, its approval decides it, and uploading the signed copy activates it.");
        }
      }
    }

    // ── Into Terminated: with a reason, and from Activated only by the approval.
    if (moving && asked === 'terminated') {
      if (person) {
        if (text(input.termination_reason) === '' && admin && reasonGiven) input.termination_reason = input.status_change_reason;
        if (text(input.termination_reason) === '') {
          throw Object.assign(refuse('Give the reason for terminating the contract.', 'VALIDATION_FAILED', 400), { reason: 'termination_reason' });
        }
      } else if (was === 'activated') {
        const api = ctx.api as HookApi | undefined;
        const id = typeof prev.id === 'string' ? prev.id : String(input.id ?? '');
        const approved = api && id ? await api.object('crm_contract_change').count({
          where: { crm_contract: id, kind: 'termination', status: 'approved' },
        }) : 0;
        if (approved === 0) {
          throw forbid("An activated contract is terminated only through an approval: choose Terminate and give the reason. The contract ends once the change order it makes is approved. If you do not see that button, ask the contract's owner or a sales manager.", 'terminate');
        }
      }
      // The day is the organization's (`ctx.timezone`), not the UTC day.
      input.terminated_on = new Intl.DateTimeFormat('en-CA', {
        timeZone: ctx.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
      }).format(new Date());
    }

    // ── Pending Signature: the terms the approval decided are locked.
    if (person && was === 'pending_signature') {
      const TERMS = ['contract_value', 'start_date', 'end_date', 'contract_term_months', 'payment_terms',
        'billing_frequency', 'special_terms', 'contract_type', 'crm_account', 'crm_contact', 'seller_company'];
      for (const field of TERMS) {
        if (field in input && !same(input[field], prev[field])) {
          throw refuse(
            'This contract is approved and waiting for signature, so its terms are locked. Send it back to Draft to change them, then submit it for approval again.',
            'RECORD_LOCKED',
            409,
          );
        }
      }
    }

    // ── Submitting: what the approval reads, on this very write.
    if (was === 'draft' && asked === 'in_approval') {
      if (person) input.submitted_by = userId;
      const form = 'contract_form' in input ? input.contract_form : prev.contract_form;
      const value = 'contract_value' in input ? input.contract_value : prev.contract_value;
      const linked = prev.linked_order_amount;
      input.approval_amount = form === 'order' && !blank(linked) ? Number(linked) : (blank(value) ? 0 : Number(value));

      // A framework agreement drafted from an order is approved with it
      // (hotcrm#3091): the approver reads the order's Total Price and its
      // deepest discount against the standard price, as
      // `sales_order_approval_status` judges it — the deal price takes the
      // line's and the order's Discount %, and a line without a list price,
      // or no line at all, leaves it empty. The order confirms on the
      // approved agreement while both still hold.
      const sourceId = 'crm_sales_order' in input ? input.crm_sales_order : prev.crm_sales_order;
      const api = ctx.api as HookApi | undefined;
      if (form === 'framework' && !blank(sourceId) && api) {
        const order = await api.object('crm_sales_order').findOne({
          where: { id: String(sourceId) }, fields: ['id', 'total_price', 'discount'],
        });
        if (order) {
          const lines = (await api.object('crm_sales_order_line').find({
            where: { crm_sales_order: String(order.id) }, fields: ['list_price', 'unit_price', 'discount'], top: 5000,
          })) ?? [];
          const num = (v: unknown): number => (blank(v) || Number.isNaN(Number(v)) ? 0 : Number(v));
          let unknown = lines.length === 0;
          let deepest = 0;
          for (const line of lines) {
            const list = num(line.list_price);
            if (list <= 0) {
              unknown = true;
              continue;
            }
            const deal = num(line.unit_price) * (1 - num(line.discount) / 100) * (1 - num(order.discount) / 100);
            const off = Math.round((1 - deal / list) * 10000) / 100;
            if (off > deepest) deepest = off;
          }
          input.source_order_amount = num(order.total_price);
          input.source_order_discount = unknown ? null : deepest;
        }
      }
    }

    // ── The signed copy, uploaded on a Pending Signature contract, activates it.
    if (was === 'pending_signature' && (asked === '' || asked === 'pending_signature')
      && 'signed_copy' in input && !blank(input.signed_copy) && !same(input.signed_copy, prev.signed_copy)) {
      input.status = 'activated';
    }
  },
};

const contractValidation: Hook = {
  name: 'contract_validation',
  object: 'crm_contract',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 200,
  description: 'Enforce contract term math.',
  refusals: {
    VALIDATION_FAILED: {
      message: 'Contract term ({{term}} months) does not match date range ({{calc}} months from {{start}} to {{end}}).',
      status: 400,
      params: ['term', 'calc', 'start', 'end'],
      reasons: {
        end_before_start: { message: 'The End Date ({{end}}) is before the Start Date ({{start}}). Choose an End Date after the Start Date.' },
      },
    },
  },
  handler: async (ctx: HookContext) => {
    // The refusal envelope (#1075). Mirrored from `src/sales/objects/_refusal.ts` because a
    // lowered body has no module scope and `extractHookBody` THROWS on an
    // import; `test/refusal-envelope.test.ts` pins every copy against it.
    function refuse(
      message: string,
      code: string,
      status: number,
      userMessage: string = message,
    ): Error {
      const err = new Error(message) as Error & {
        code: string;
        status: number;
        userMessage: string;
      };
      err.code = code;
      err.status = status;
      err.userMessage = userMessage;
      return err;
    }
    const { input, previous } = ctx;

    // Both operands are stored `YYYY-MM-DD` values, which the date-only parse
    // anchors at UTC MIDNIGHT — so they are read here on the calendar they were
    // written on. The local accessors are one day earlier west of Greenwich
    // (`new Date('2026-01-01').getDate()` answers 31 in `America/New_York`, 1 in
    // `Europe/Berlin`), and this count feeds a hard refusal that the +/-1 month
    // tolerance does not absorb at the boundary: a legal contract spanning
    // `term + 1` months measured `term + 2` and the save was rejected, quoting a
    // month count its own dates do not have.
    //
    // The End Date is the term's last day, inclusive (hotcrm#3221): a 12-month
    // term from 2026-12-24 ends 2027-12-23, the day before the anniversary. So
    // the count runs to the day after the End Date, and a month is complete
    // once that day reaches the start's day-of-month, or its own month's last
    // day when the month is shorter (2026-01-31 to 2026-02-27 is one month).
    // `contract_form_and_change` carries the same copy;
    // `test/contract-term-months.test.ts` pins the two to one answer.
    function monthsBetween(startISO: string, endISO: string): number {
      const s = new Date(startISO);
      const e = new Date(endISO);
      e.setUTCDate(e.getUTCDate() + 1);
      const monthEnd = new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth() + 1, 0)).getUTCDate();
      return (
        (e.getUTCFullYear() - s.getUTCFullYear()) * 12 +
        (e.getUTCMonth() - s.getUTCMonth()) +
        (e.getUTCDate() >= Math.min(s.getUTCDate(), monthEnd) ? 0 : -1)
      );
    }

    // The patch's value, else the stored one; an empty string or a 0 / NaN
    // term counts as absent, so the check below stands down.
    const startDate = [input.start_date, previous?.start_date].find((v): v is string => typeof v === 'string' && v !== '');
    const endDate = [input.end_date, previous?.end_date].find((v): v is string => typeof v === 'string' && v !== '');
    const term = [input.contract_term_months, previous?.contract_term_months].find((v): v is number => typeof v === 'number' && !!v);

    // Dates in the wrong order are said as such (hotcrm#2831), ahead of the
    // term count, which would quote a negative month count instead. It refuses
    // nothing new: the object's `end_after_start` rule refuses the same writes
    // after this hook, and a term of at least one month never matches them.
    if (startDate && endDate && endDate.slice(0, 10) < startDate.slice(0, 10)) {
      const start = startDate.slice(0, 10);
      const end = endDate.slice(0, 10);
      throw Object.assign(refuse(
        `The End Date (${end}) is before the Start Date (${start}). Choose an End Date after the Start Date.`,
        'VALIDATION_FAILED',
        400,
      ), { reason: 'end_before_start', params: { start, end } });
    }

    // Two stored values are the same value, as `contract_form_and_change`
    // compares them: blanks are one value, numbers by number, dates by their
    // day. A Date is read as its ISO string first, so a `YYYY-MM-DD` stored
    // value and a Date or ISO timestamp sent for the same day agree.
    function same(a: unknown, b: unknown): boolean {
      const blank = (v: unknown): boolean =>
        v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
      const x = a instanceof Date ? a.toISOString() : a;
      const y = b instanceof Date ? b.toISOString() : b;
      if (blank(x) && blank(y)) return true;
      if (blank(x) || blank(y)) return false;
      if (typeof x === 'number' || typeof y === 'number') return Number(x) === Number(y);
      if (typeof x === 'string' && typeof y === 'string') return x.slice(0, 10) === y.slice(0, 10) || x === y;
      return JSON.stringify(x) === JSON.stringify(y);
    }

    // An update is judged only when it changes the term or a date
    // (hotcrm#3221). A save that changes none of them (Back to Draft,
    // Terminate, the signed copy, Set Status, a note) leaves them as stored,
    // and re-judging those would hold the contract hostage to a term stored
    // under an older count: at Pending Signature the term is locked, so nobody
    // could correct it. The console's edit form re-sends every field, so a key
    // carried with its stored value is not a change. A wrong stored term is
    // judged on the next change of the term or the dates.
    const judged = ctx.event !== 'beforeUpdate'
      || (['contract_term_months', 'start_date', 'end_date'] as const)
        .some((field) => field in input && !same(input[field], previous?.[field]));

    if (judged && startDate && endDate && term) {
      const calc = monthsBetween(startDate, endDate);
      if (Math.abs(calc - term) > 1) {
        throw Object.assign(refuse(
          `Contract term (${term} months) does not match date range (${calc} months from ${startDate} to ${endDate}).`,
          'VALIDATION_FAILED',
          400,
        ), { params: { term, calc, start: startDate, end: endDate } });
      }
    }

    // An activated contract's End Date no longer has a rule of its own here:
    // it changes only through an applied change order, which may move it
    // either way (`contract_form_and_change`, which runs first, hotcrm#2804, #3093).
  },
};

// The stamp rides on the activating write (`beforeUpdate`), not on a second
// write after it: `billing_handoff_contract_activated` is bound to that write's
// after-update and reads `signed_date` off the record it saved, so a date
// written later reached the database but never the billing system (#2325).
// The value the write will leave behind decides — the patch's, else the stored
// one — so a date typed in the activating edit, or already on the contract, is
// kept.
const contractSignedDateStamp: Hook = {
  name: 'contract_signed_date_stamp',
  object: 'crm_contract',
  events: ['beforeUpdate'],
  priority: 300,
  description: 'On the transition into activated: stamp signed_date on the activating write when none is present.',
  handler: async (ctx: HookContext) => {
    const { input, previous } = ctx;
    if (input.status !== 'activated' || previous?.status === 'activated') return;
    const signed = 'signed_date' in input ? input.signed_date : previous?.signed_date;
    if (typeof signed === 'string' && signed !== '') return;
    input.signed_date = new Date().toISOString().slice(0, 10);
  },
};

// The signed copy dates the signature (REQ-0008 phase 3, #2317). A write that
// carries a file in `signed_copy` fills `signed_date` with today when the
// value the write leaves behind — the patch's, else the stored one — is empty,
// so a date typed on the same save, or already on the contract, is kept. It
// rides on the filing write itself (before-hooks), as the activation stamp
// below does, so the billing hand-off that reads `signed_date` off the
// activating write sees it. A write that clears the file leaves the date
// alone: when the contract was signed did not change.
const contractSignedCopyDate: Hook = {
  name: 'contract_signed_copy_date',
  object: 'crm_contract',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 290,
  description: 'When the signed copy is filed: fill signed_date with today when it is empty; a set date is left alone.',
  handler: async (ctx: HookContext) => {
    const { input, previous } = ctx;
    if (!('signed_copy' in input)) return;
    const file = input.signed_copy;
    if (file === null || file === undefined || file === '') return;
    const signed = 'signed_date' in input ? input.signed_date : previous?.signed_date;
    if (typeof signed === 'string' && signed !== '') return;
    input.signed_date = new Date().toISOString().slice(0, 10);
  },
};

const contractActivation: Hook = {
  name: 'contract_on_activation',
  object: 'crm_contract',
  events: ['afterUpdate'],
  priority: 800,
  async: true,
  onError: 'log',
  description: 'On activation: promote account.',
  handler: async (ctx: HookContext) => {
    const { input, previous } = ctx;
    if (input.status !== 'activated' || previous?.status === 'activated') return;
    const api = ctx.api as HookApi | undefined;
    if (!api) return;

    const accountId = [input.crm_account, previous?.crm_account].find((v): v is string => typeof v === 'string' && v !== '');

    if (accountId) {
      const account = await api.object('crm_account').findOne({ where: { id: accountId } });
      if (account && account.type !== 'customer') {
        await api.object('crm_account').update(
          { id: accountId, type: 'customer' },
          { where: { id: accountId } },
        );
      }
    }

    // No renewal task here: renewal reminders are owned by the
    // `contract_renewal` scheduled flow, which honours the per-contract
    // `renewal_notice_days`. The activation-time task this hook used to
    // create hardcoded a 60-day notice and duplicated the flow's task.
  },
};

/**
 * An Activated or Expired contract is not deleted by hand (hotcrm#2875).
 *
 * Maintainer ruling on hotcrm#2862, contract half (「合同同样处理，另开
 * PR」): no person deletes an Activated or Expired contract, administrators
 * included. Deleting a signed contract took its record of what was agreed
 * with it, cleared Contract on a framework contract's orders and removed
 * those orders' payment-plan steps, with no status change and no warning.
 * An Activated contract is terminated first (through its approval, or an
 * administrator's Set Status, hotcrm#3279) and a Terminated one may then be deleted; an Expired contract
 * is final and stays on record.
 *
 * **Everyone but an administrator deletes only a Draft never submitted
 * (hotcrm#3087).** A sales rep and a sales manager hold delete on Contract
 * for one case: a Draft whose Submitted By is empty — `contract_approval_status`
 * stamps it on every submission and a rejection or a recall keeps it, so an
 * empty one means the contract never went to approval. Once submitted, a
 * contract is terminated, not deleted: what was submitted and decided stays on
 * record. A Draft that was submitted and rejected is refused with that reason
 * (`submitted`), and any other status with its own (`not_draft`). An
 * administrator (`platform_admin`, `org_owner`, `org_admin`) deletes Draft,
 * In Approval, Pending Signature and Terminated contracts as before, to fix
 * data.
 *
 * The #2761 / #2862 form: a delete with no person on it (the system's own,
 * a seed) is not judged, and neither is the engine's cascade from the
 * account (the #2078 rule), which carries `referentialCascadeDelete`; the
 * account's own guard (`account_protection`) already refuses an account
 * that still holds an Activated contract.
 */
const contractDeleteGuard: Hook = {
  name: 'contract_delete_guard',
  object: 'crm_contract',
  events: ['beforeDelete'],
  priority: 100,
  description: 'Keep an Activated or Expired contract from being deleted by hand, administrators included; an activated one is terminated first. Anyone but an administrator deletes only a Draft never submitted for approval.',
  refusals: {
    RECORD_LOCKED: {
      message: 'Contract "{{contract}}" is Activated, so it cannot be deleted. Terminate it first.',
      status: 409,
      params: ['contract'],
      reasons: {
        expired: { message: 'Contract "{{contract}}" is Expired, so it cannot be deleted: an expired contract stays on record.' },
        submitted: { message: 'Contract "{{contract}}" was submitted for approval, so it cannot be deleted: a submitted contract stays on record. Terminate it instead.' },
        not_draft: { message: 'Contract "{{contract}}" is not a Draft, so it cannot be deleted: only a Draft that was never submitted for approval is deleted.' },
      },
    },
  },
  handler: async (ctx: HookContext) => {
    // The refusal envelope (#1075). Mirrored from `src/sales/objects/_refusal.ts` because a
    // lowered body has no module scope and `extractHookBody` THROWS on an
    // import; `test/refusal-envelope.test.ts` pins every copy against it.
    function refuse(
      message: string,
      code: string,
      status: number,
      userMessage: string = message,
    ): Error {
      const err = new Error(message) as Error & {
        code: string;
        status: number;
        userMessage: string;
      };
      err.code = code;
      err.status = status;
      err.userMessage = userMessage;
      return err;
    }
    const person = Boolean(ctx.user?.id) && !ctx.session?.isSystem;
    if (!person || ctx.referentialCascadeDelete === true) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const was = typeof previous.status === 'string' ? previous.status : '';
    const ADMIN_IDENTITIES = ['platform_admin', 'org_owner', 'org_admin'];
    const admin = ((ctx.session?.positions ?? []) as string[]).some((p) => ADMIN_IDENTITIES.includes(p));
    const submitted = previous.submitted_by !== undefined && previous.submitted_by !== null
      && String(previous.submitted_by).trim() !== '';
    let reason = '';
    if (was === 'activated') reason = 'activated';
    else if (was === 'expired') reason = 'expired';
    else if (!admin && submitted) reason = 'submitted';
    else if (!admin && was !== 'draft' && was !== '') reason = 'not_draft';
    if (reason === '') return;
    // The contract's name is its title (#2746); a contract saved before the
    // name existed is called by its number.
    const named = typeof previous.name === 'string' && previous.name.trim() !== '';
    const contract = String(named ? previous.name : previous.contract_number ?? '');
    const SENTENCES: Record<string, string> = {
      activated: `Contract "${contract}" is Activated, so it cannot be deleted. Terminate it first.`,
      expired: `Contract "${contract}" is Expired, so it cannot be deleted: an expired contract stays on record.`,
      submitted: `Contract "${contract}" was submitted for approval, so it cannot be deleted: a submitted contract stays on record. Terminate it instead.`,
      not_draft: `Contract "${contract}" is not a Draft, so it cannot be deleted: only a Draft that was never submitted for approval is deleted.`,
    };
    throw Object.assign(refuse(SENTENCES[reason]!, 'RECORD_LOCKED', 409), {
      reason: reason === 'activated' ? undefined : reason,
      params: { contract },
    });
  },
};

/**
 * The account-approval gate on a NEW contract (hotcrm#2981): while the
 * contract's account is Pending or Rejected in account approval, a new
 * contract is refused — by either door: a contract made by hand (an order
 * contract or a framework agreement), and the one Draft Contract drafts from an
 * order (`sales_order_draft_contract_write`, hotcrm#2961), whose elevated
 * insert is a system write and is judged all the same. Draft Contract says it
 * first, as its own refusal before the form question (`refuse_account_pending`,
 * `refuse_account_rejected`), with this gate's sentences; this stays the
 * backstop for an account sent back to approval while the form is open. The whole reading —
 * `beforeInsert` only, Empty and Approved pass, no system-write exemption,
 * the elevated read and a refusal that names no account — is on
 * `sales_order_account_approval` (`./sales_order.hook.ts`), not restated.
 *
 * Priority 80 runs it ahead of `contract_form_and_change` (150).
 */
const contractAccountApproval: Hook = {
  name: 'contract_account_approval',
  object: 'crm_contract',
  events: ['beforeInsert'],
  priority: 80,
  runAs: 'system',
  description: 'Refuse a NEW contract while its account is Pending or Rejected in account approval.',
  refusals: {
    VALIDATION_FAILED: {
      message: 'This account has not passed account approval yet, so a contract cannot be created for it. Ask the approver to decide it in the approval inbox, then try again.',
      status: 400,
      reasons: {
        account_rejected: { message: 'This account\'s approval was rejected. Correct the account\'s details and resubmit it for approval.' },
      },
    },
  },
  handler: async (ctx: HookContext) => {
    // The refusal envelope (#1075). Mirrored from `./_refusal.ts` because a
    // lowered body has no module scope and `extractHookBody` THROWS on an
    // import; `test/refusal-envelope.test.ts` pins every copy against it.
    function refuse(
      message: string,
      code: string,
      status: number,
      userMessage: string = message,
    ): Error {
      const err = new Error(message) as Error & {
        code: string;
        status: number;
        userMessage: string;
      };
      err.code = code;
      err.status = status;
      err.userMessage = userMessage;
      return err;
    }
    const api = ctx.api as HookApi | undefined;
    const input = (ctx.input ?? {}) as Record<string, unknown>;
    if (!api) return;
    const accountId = input.crm_account;
    if (typeof accountId !== 'string' || accountId === '') return;
    const org = input.organization_id;
    const account = await api.object('crm_account').findOne({
      where: { id: accountId, ...(typeof org === 'string' && org ? { organization_id: org } : {}) },
      fields: ['approval_status'],
    });
    // ⛔ "this account", never a number, a name or an id.
    if (account?.approval_status === 'pending') {
      throw refuse(
        'This account has not passed account approval yet, so a contract cannot be created for it. Ask the approver to decide it in the approval inbox, then try again.',
        'VALIDATION_FAILED',
        400,
      );
    }
    if (account?.approval_status === 'rejected') {
      throw Object.assign(refuse(
        'This account\'s approval was rejected. Correct the account\'s details and resubmit it for approval.',
        'VALIDATION_FAILED',
        400,
      ), { reason: 'account_rejected' });
    }
  },
};

/** Fill Seller Company, and copy the seller onto the contract when it is activated (hotcrm#3066). */
const contractSellerCompany = createSellerCompanyHook('crm_contract', 'contract_seller_company');

export default [contractApprovalStatus, contractFormAndChange, contractValidation, contractSignedCopyDate, contractSignedDateStamp, contractActivation, contractDeleteGuard, contractAccountApproval, contractSellerCompany];

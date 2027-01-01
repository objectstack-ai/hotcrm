// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../../sales/objects/_hook-api';
import { createNamedSourceOpen } from './_named-source-open';
import { createOwnerFromSource } from './_owner-from-source';
import { createO2cRowStamp } from './_row-stamp';
import { createSourceUnseen } from './_source-unseen';
import { createSellerCompanyHook } from '../../sales/objects/_seller-company';

/** The account stamp and Synced At — see `_row-stamp.ts`. */
const invoiceRowStamp: Hook = createO2cRowStamp('crm_invoice', 'invoice_row_stamp');

/** A plan step of another account the writer cannot open — see `_source-unseen.ts`. */
const invoiceSourceUnseen: Hook = createSourceUnseen('crm_invoice', 'invoice_source_unseen');

/** Whose the invoice is: the owner of its order, contract or customer — see `_owner-from-source.ts`. */
const invoiceOwnerFromSource: Hook = createOwnerFromSource('crm_invoice', 'invoice_owner_from_source');

/**
 * An invoice's own derived figures, on every save:
 *
 *   - `due_date`, when it is empty: the issue date plus the Payment Terms of
 *     the contract, or else of the order (hotcrm#2560; the shared
 *     `payment_terms` picklist: Net 15/30/60/90 days, Due on Receipt the same
 *     day). Finance may always write a due date outright; the hook only fills
 *     a gap. An invoice whose contract and order carry no terms, or that names
 *     neither (hotcrm#2557), has none to read, so its due date stays as typed.
 *     `invoice_row_stamp` (priority 50) has already filled the contract from
 *     the order or the step, so an order under a contract reads the
 *     contract's terms first.
 *   - `open_amount` = amount − paid, never below 0, and `overpaid_amount` =
 *     paid − amount when the payments exceed the invoice, else 0 (#2513).
 *     Hidden since the 2026-11-26 ruling (hotcrm#2806: an invoice is not set
 *     against payments), and kept current on the rows entered before.
 *     `paid_amount` is a summary the engine recomputes by an UPDATE of this
 *     invoice when a payment is written, so that update passes through here
 *     too and both figures follow the payment. A cancelled or a red-reversed
 *     invoice is open for nothing and overpaid by nothing.
 *
 * `runAs: 'system'` for the two reads of the terms, pinned to the invoice's
 * organization (rules 9 and 10): the contract of an order finance reads can be
 * another company's (hotcrm#3069 part C), and the due date would stay empty.
 */
const invoiceFigures: Hook = {
  name: 'invoice_figures',
  object: 'crm_invoice',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 100,
  runAs: 'system',
  description: 'Fill an empty Due Date from the payment terms of the contract, or else the order, and keep Open = Amount − Paid (never below 0) and Overpaid = the excess.',
  handler: async (ctx: HookContext) => {
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const { input } = ctx;
    if (!input) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const pick = (key: string): unknown => (key in input ? input[key] : previous[key]);
    const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

    // Due date — only where none is held.
    const dueDate = pick('due_date');
    const issueDate = pick('issue_date');
    const api = ctx.api as HookApi | undefined;
    if ((dueDate == null || dueDate === '') && typeof issueDate === 'string' && issueDate !== '' && api) {
      const termDays: Record<string, number> = { net_15: 15, net_30: 30, net_60: 60, net_90: 90, due_on_receipt: 0 };
      const termsOf = (row: Record<string, unknown> | null | undefined): string =>
        typeof row?.payment_terms === 'string' && row.payment_terms in termDays ? row.payment_terms : '';
      const org = pick('organization_id');
      const inOrg = typeof org === 'string' && org ? { organization_id: org } : {};
      const contractId = refId(pick('crm_contract'));
      const contract = contractId
        ? await api.object('crm_contract').findOne({ where: { id: contractId, ...inOrg }, fields: ['id', 'payment_terms'] })
        : null;
      let terms = termsOf(contract);
      const orderId = refId(pick('crm_sales_order'));
      if (!terms && orderId) {
        terms = termsOf(await api.object('crm_sales_order').findOne({ where: { id: orderId, ...inOrg }, fields: ['id', 'payment_terms'] }));
      }
      if (terms) {
        const day = new Date(`${issueDate.slice(0, 10)}T00:00:00.000Z`);
        if (!Number.isNaN(day.getTime())) {
          day.setUTCDate(day.getUTCDate() + termDays[terms]);
          input.due_date = day.toISOString().slice(0, 10);
        }
      }
    }

    // Open and Overpaid — only when a figure they read is part of this write.
    // Payments above the amount are allowed (#2513): the invoice is then fully
    // paid, Open floors at 0 and the excess is Overpaid, so no receivable that
    // sums Open goes negative. A cancelled or a red-reversed invoice leaves
    // every figure (hotcrm#3059).
    if ('amount' in input || 'paid_amount' in input || 'status' in input || ctx.event === 'beforeInsert') {
      const gone = pick('status') === 'cancelled' || pick('status') === 'red_reversed';
      const diff = gone ? 0 : Math.round((num(pick('amount')) - num(pick('paid_amount'))) * 100) / 100;
      input.open_amount = diff > 0 ? diff : 0;
      input.overpaid_amount = diff < 0 ? -diff : 0;
    }
  },
};

/**
 * An invoice's plan step belongs to the invoice's account (hotcrm#2755). The
 * form's picker lists every account's steps since the lookup lost its
 * `dependsOn` (see the field), and an import or an API write could always name
 * any step, so this rule is what keeps an invoice from counting toward one
 * account's receivable and another account's plan.
 *
 * It judges a write that sets the step, or that moves the account under a step
 * the invoice keeps, and reads the account as `invoice_row_stamp` (priority
 * 50, before this hook) left it: stamped from the order or the contract when
 * there is one. The refusal names the step, which is what the user chose. It
 * reads as the writer; a step they cannot open is `invoice_source_unseen`'s.
 */
const invoicePlanStepGuard: Hook = {
  name: 'invoice_plan_step_guard',
  object: 'crm_invoice',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 90,
  refusals: {
    VALIDATION_FAILED: {
      message: 'This payment plan belongs to another account. Choose a payment plan of this invoice\'s account.',
      status: 400,
      params: ['milestone'],
      reasons: {
        milestone_named: { message: '{{milestone}} belongs to another account. Choose a payment plan of this invoice\'s account.' },
      },
    },
  },
  description: 'Refuse an invoice whose payment plan belongs to another account.',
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
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const { input } = ctx;
    const api = ctx.api as HookApi | undefined;
    if (!input || !api) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const stepId = refId('crm_billing_milestone' in input ? input.crm_billing_milestone : previous.crm_billing_milestone);
    const accountId = ('crm_account' in input ? refId(input.crm_account) : '') || refId(previous.crm_account);
    if (!stepId || !accountId) return;
    // Only a write that can change the answer: the summary recompute and an
    // edit of the amount pass through here too.
    if (!('crm_billing_milestone' in input) && accountId === refId(previous.crm_account)) return;

    const step = await api.object('crm_billing_milestone').findOne({
      where: { id: stepId }, fields: ['id', 'name', 'crm_account'],
    });
    const owner = refId(step?.crm_account);
    if (!owner || owner === accountId) return;
    const named = typeof step?.name === 'string' && step.name !== '';
    const name = named ? String(step?.name) : 'This payment plan';
    throw Object.assign(refuse(
      `${name} belongs to another account. Choose a payment plan of this invoice's account.`,
      'VALIDATION_FAILED',
      400,
    ), named ? { reason: 'milestone_named', params: { milestone: name } } : {});
  },
};

/**
 * An Invoice Number is issued once per account (hotcrm#2830, the maintainer's
 * ruling 「2830 直接派发」). Measured on `main` at `776e7b7`: a second invoice
 * with the same number on the same account answered 201 at REST and at the
 * import, and the account's Invoiced counted both.
 *
 * Refused: a write that leaves a live invoice holding the number of another
 * live invoice of the same account (409 `DUPLICATE_VALUE`, naming
 * the number and the account, declared in `refusals` so a zh-CN, ja-JP or
 * es-ES caller reads it in their language). Allowed: the number of a
 * `cancelled` invoice, which is how a number is issued again after a
 * cancellation or a full credit at the source; and the same number on
 * another account. Live is Issued and Red Reversal In Progress, which still
 * counts as invoiced (hotcrm#3059, maintainer 2026-12-23: 「发票号唯一校验同样视
 * 红冲中为有效」); a Red Reversed invoice's number is not live, as a cancelled
 * one's is not.
 *
 * A hook, not an index: "issued rows only" is a partial unique index, which
 * the spec retired at protocol 17, and a plain unique index would refuse the
 * cancelled number the ruling allows. So two creates racing past this read at
 * once both land; the import writes row by row, so the race is two people
 * saving the same number in the same moment.
 *
 * Judged on an insert, and on an edit that moves the number, the account or
 * the status (an edit form re-sends every field, so a key carried unchanged
 * moves nothing): a pair stored before this rule stays editable, and only a
 * new duplicate is refused. It reads the account as `invoice_row_stamp`
 * (priority 50, before this hook) left it, stamped from the order or the
 * contract when the write names one.
 *
 * It reads as the writer, and names an invoice they can go and open. One they
 * cannot is `invoice_number_unique_unseen`'s, below.
 */
const invoiceNumberUnique: Hook = {
  name: 'invoice_number_unique',
  object: 'crm_invoice',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 95,
  description: 'Refuse a second live invoice (Issued, or Red Reversal In Progress) with the same Invoice Number on the same account, naming both; a cancelled or red-reversed invoice\'s number may be issued again.',
  refusals: {
    DUPLICATE_VALUE: {
      message: 'Invoice {{ number }} is already issued to {{ account }}. Open that invoice, or cancel it before issuing its number again.',
      status: 409,
      params: ['number', 'account'],
    },
  },
  handler: async (ctx: HookContext) => {
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const api = ctx.api as HookApi | undefined;
    const input = ctx.input;
    if (!api || !input) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const text = (value: unknown): string => (typeof value === 'string' ? value : '');
    if (ctx.event === 'beforeUpdate') {
      const moves = ('invoice_number' in input && text(input.invoice_number) !== text(previous.invoice_number))
        || ('crm_account' in input && refId(input.crm_account) !== refId(previous.crm_account))
        || ('status' in input && input.status !== previous.status);
      if (!moves) return;
    }
    const pick = (key: string): unknown => (key in input ? input[key] : previous[key]);
    // An insert that names no status takes the field's default, Issued.
    const status = String(pick('status') ?? 'issued');
    const LIVE = ['issued', 'red_reversal_in_progress'];
    const number = text(pick('invoice_number'));
    const accountId = refId(pick('crm_account'));
    if (!LIVE.includes(status) || !number || !accountId) return;
    const selfId = refId(previous.id ?? input.id);
    const twins = (await api.object('crm_invoice').find({
      where: { crm_account: accountId, invoice_number: number, status: { $in: LIVE } },
      fields: ['id'],
      top: 2,
    })).filter((row) => refId(row.id) !== selfId);
    if (twins.length === 0) return;

    const account = await api.object('crm_account').findOne({ where: { id: accountId }, fields: ['id', 'name'] });
    const name = typeof account?.name === 'string' && account.name !== '' ? account.name : 'this account';
    const err = new Error(`Invoice ${number} is already issued to ${name}. Open that invoice, or cancel it before issuing its number again.`) as Error & {
      code: string;
      params: Record<string, string>;
    };
    err.code = 'DUPLICATE_VALUE';
    err.params = { number, account: name };
    throw err;
  },
};

/**
 * The same rule for an invoice the writer cannot open (hotcrm#3069 part C): the
 * number is one per customer whichever company issues it, and on a customer two
 * companies share, the other company's invoice is out of the writer's reach.
 *
 * `invoice_number_unique` (95) has let the write through, so a twin found here,
 * as the system and pinned to the invoice's organization (rules 9 and 10), is
 * one the writer cannot open: the sentence repeats the number they typed and
 * says neither whose it is nor which.
 */
const invoiceNumberUniqueUnseen: Hook = {
  name: 'invoice_number_unique_unseen',
  object: 'crm_invoice',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 96,
  runAs: 'system',
  description: 'Refuse a second live invoice with the same Invoice Number on the same account when the first is one the writer cannot open.',
  refusals: {
    DUPLICATE_VALUE: {
      message: 'Invoice Number {{ number }} is already used on an invoice of this customer that you cannot open. Check the number, or ask an administrator.',
      status: 409,
      params: ['number'],
    },
  },
  handler: async (ctx: HookContext) => {
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const api = ctx.api as HookApi | undefined;
    const input = ctx.input;
    if (!api || !input) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const text = (value: unknown): string => (typeof value === 'string' ? value : '');
    // When it is judged, and what is live: as in `invoice_number_unique`.
    if (ctx.event === 'beforeUpdate') {
      const moves = ('invoice_number' in input && text(input.invoice_number) !== text(previous.invoice_number))
        || ('crm_account' in input && refId(input.crm_account) !== refId(previous.crm_account))
        || ('status' in input && input.status !== previous.status);
      if (!moves) return;
    }
    const pick = (key: string): unknown => (key in input ? input[key] : previous[key]);
    const LIVE = ['issued', 'red_reversal_in_progress'];
    const number = text(pick('invoice_number'));
    const accountId = refId(pick('crm_account'));
    if (!LIVE.includes(String(pick('status') ?? 'issued')) || !number || !accountId) return;
    const org = pick('organization_id') ?? ctx.session?.organizationId;
    const selfId = refId(previous.id ?? input.id);
    const twins = (await api.object('crm_invoice').find({
      where: {
        crm_account: accountId, invoice_number: number, status: { $in: LIVE },
        ...(typeof org === 'string' && org ? { organization_id: org } : {}),
      },
      fields: ['id'],
      top: 2,
    })).filter((row) => refId(row.id) !== selfId);
    if (twins.length === 0) return;
    const err = new Error(`Invoice Number ${number} is already used on an invoice of this customer that you cannot open. Check the number, or ask an administrator.`) as Error & {
      code: string;
      params: Record<string, string>;
    };
    err.code = 'DUPLICATE_VALUE';
    err.params = { number };
    throw err;
  },
};

/**
 * Red reversal moves an invoice through two statuses of its own (hotcrm#3059,
 * part of #3050): **Red Reversal In Progress** while its red reversal request
 * is in approval or approved, and **Red Reversed** once finance registers the
 * red invoice. Neither is a person's to set on the invoice:
 *
 *   - **In Progress, and back to Issued**, follow the request
 *     (`invoice_reversal_invoice_sync`, `invoice_reversal.hook.ts`): Request
 *     Red Reversal makes one, its approval decides it.
 *   - **Red Reversed** is Register Red Reversal's (finance, on an approved
 *     request; `../actions/invoice.actions.ts`), and it stays: no status
 *     follows it.
 *   - **An invoice In Progress is not cancelled** or set back by hand: its
 *     request is decided first. A paper invoice is voided only while Issued.
 *
 * A system write (the request's hook, the action's script, a seed) is not
 * judged here; an administrator (`platform_admin`, `org_owner`, `org_admin`)
 * may take any move, to repair an invoice. A new invoice may be entered or
 * imported already Red Reversed: one reversed at the source before it came
 * to the CRM. It may not start In Progress, which needs a request.
 */
const invoiceRedReversalGuard: Hook = {
  name: 'invoice_red_reversal_guard',
  object: 'crm_invoice',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 40,
  description: 'Keep Red Reversal In Progress and Red Reversed to the red reversal request and Register Red Reversal: a person neither sets them nor moves an invoice out of them.',
  refusals: {
    FORBIDDEN: {
      message: 'An invoice is red-reversed with Request Red Reversal, which goes through approval; its status follows the request.',
      status: 403,
      reasons: {
        register_reversal: { message: 'A red reversal is registered by finance with Register Red Reversal, once its request is approved.' },
        in_progress: { message: 'A red reversal of this invoice is in progress. It cannot be cancelled or set back until its request is decided.' },
        reversed: { message: 'This invoice is red-reversed. Its status does not change any more.' },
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
    const { input } = ctx;
    if (!input || !('status' in input)) return;
    const userId = ctx.user?.id ? String(ctx.user.id) : '';
    if (userId === '' || ctx.session?.isSystem) return;
    const positions = (ctx.session?.positions ?? []) as string[];
    const ADMIN_IDENTITIES = ['platform_admin', 'org_owner', 'org_admin'];
    if (positions.some((p) => ADMIN_IDENTITIES.includes(p))) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const next = String(input.status ?? '');
    const prior = ctx.event === 'beforeInsert' ? '' : String(previous.status ?? 'issued');
    if (next === prior) return;
    if (prior === 'red_reversed') {
      throw Object.assign(refuse('This invoice is red-reversed. Its status does not change any more.', 'FORBIDDEN', 403), { reason: 'reversed' });
    }
    if (prior === 'red_reversal_in_progress') {
      throw Object.assign(refuse('A red reversal of this invoice is in progress. It cannot be cancelled or set back until its request is decided.', 'FORBIDDEN', 403), { reason: 'in_progress' });
    }
    if (next === 'red_reversal_in_progress') {
      throw refuse('An invoice is red-reversed with Request Red Reversal, which goes through approval; its status follows the request.', 'FORBIDDEN', 403);
    }
    if (next === 'red_reversed' && ctx.event === 'beforeUpdate') {
      throw Object.assign(refuse('A red reversal is registered by finance with Register Red Reversal, once its request is approved.', 'FORBIDDEN', 403), { reason: 'register_reversal' });
    }
  },
};

/**
 * Voiding a paper invoice (hotcrm#3141, the rules the maintainer agreed on
 * 2026-12-25), on every door a person writes through: the Void button
 * (`void_invoice`, which runs `invoice_void` as the person), a typed edit and
 * an imported row.
 *
 *   - **When it is registered.** A void is registered in the invoice's issue
 *     month. The one exception is the month after: the **Finance Controller**
 *     may register it then, giving the **Late Registration Reason** and
 *     ticking **Voided for Tax in the Issue Month**. Accounts Receivable is
 *     refused then, and everyone is refused later still: after that the
 *     invoice is only red-reversed. The **Void Date** itself stays in the
 *     issue month, between the issue date and today — the object's
 *     validations (`invoice_paper_void_in_issue_month`,
 *     `invoice_paper_void_date_window`), which hold for every write.
 *   - **A voided invoice stays voided.** Nobody but an administrator moves a
 *     Cancelled invoice to another status.
 *
 * "This month" is the server's day, as every other date this app stamps
 * (`new Date().toISOString()`). An e-invoice is never voided
 * (`invoice_e_invoice_not_voided`), so only paper is judged here, and an
 * invoice with no medium counts as paper. A save that keeps an invoice
 * Cancelled is not a new void and is not judged. A system write (a seed, a
 * script) is not judged; an administrator (`platform_admin`, `org_owner`,
 * `org_admin`) is not either, to repair an invoice.
 */
const invoiceVoidGuard: Hook = {
  name: 'invoice_void_guard',
  object: 'crm_invoice',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 41,
  description: 'Register a paper invoice\'s void in its issue month (the Finance Controller also the month after, with a reason and the tax confirmation), and keep a voided invoice voided.',
  refusals: {
    FORBIDDEN: {
      message: 'This invoice is voided. Only an administrator can change its status.',
      status: 403,
      reasons: {
        controller_only: { message: 'In the month after the issue month, only the Finance Controller registers a void.' },
      },
    },
    VALIDATION_FAILED: {
      message: 'A paper invoice\'s void is registered in its issue month, or by the Finance Controller in the month after. This one can no longer be voided: request a red-letter reversal instead.',
      status: 400,
      reasons: {
        late_details: { message: 'To register a void in the month after the issue month, enter the Late Registration Reason and tick Voided for Tax in the Issue Month.' },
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
    const { input } = ctx;
    if (!input || !('status' in input)) return;
    const userId = ctx.user?.id ? String(ctx.user.id) : '';
    if (userId === '' || ctx.session?.isSystem) return;
    const positions = (ctx.session?.positions ?? []) as string[];
    const ADMIN_IDENTITIES = ['platform_admin', 'org_owner', 'org_admin'];
    if (positions.some((p) => ADMIN_IDENTITIES.includes(p))) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const next = String(input.status ?? '');
    const prior = ctx.event === 'beforeInsert' ? '' : String(previous.status ?? 'issued');
    if (next === prior) return;
    if (prior === 'cancelled') {
      throw refuse('This invoice is voided. Only an administrator can change its status.', 'FORBIDDEN', 403);
    }
    if (next !== 'cancelled') return;
    const read = (key: string): unknown => (key in input ? input[key] : previous[key]);
    const medium = String(read('invoice_medium') ?? '');
    if (medium !== '' && medium !== 'paper') return;
    const issued = String(read('issue_date') ?? '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(issued)) return;
    const thisMonth = new Date().toISOString().slice(0, 7);
    if (thisMonth <= issued) return;
    const year = Number(issued.slice(0, 4));
    const month = Number(issued.slice(5, 7));
    const following = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
    if (thisMonth !== following) {
      throw refuse('A paper invoice\'s void is registered in its issue month, or by the Finance Controller in the month after. This one can no longer be voided: request a red-letter reversal instead.', 'VALIDATION_FAILED', 400);
    }
    if (!positions.includes('crm_finance_controller')) {
      throw Object.assign(refuse('In the month after the issue month, only the Finance Controller registers a void.', 'FORBIDDEN', 403), { reason: 'controller_only' });
    }
    const lateReason = String(read('void_late_reason') ?? '').trim();
    const taxConfirmed = read('void_tax_confirmed');
    if (lateReason === '' || !(taxConfirmed === true || taxConfirmed === 1)) {
      throw Object.assign(refuse('To register a void in the month after the issue month, enter the Late Registration Reason and tick Voided for Tax in the Issue Month.', 'VALIDATION_FAILED', 400), { reason: 'late_details' });
    }
  },
};

/**
 * Invoice Kind — the official combined name of the type and the medium
 * (hotcrm#3052, SAT announcement 2024 No. 11), e.g. 「电子发票（增值税专用发票）」
 * or 「增值税专用发票（纸质）」, written on every save that sets either. An
 * invoice with no medium counts as paper (maintainer, 2026-12-23); one with no
 * type has no kind. The labels are the select's options, so each locale reads
 * its own (`../translations/`).
 */
const invoiceKind: Hook = {
  name: 'invoice_kind',
  object: 'crm_invoice',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 110,
  description: 'Derive Invoice Kind, the official combined name, from Invoice Type and Invoice Medium (no medium counts as paper).',
  handler: async (ctx: HookContext) => {
    const { input } = ctx;
    if (!input) return;
    if (ctx.event === 'beforeUpdate' && !('invoice_type' in input) && !('invoice_medium' in input)) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const pick = (key: string): unknown => (key in input ? input[key] : previous[key]);
    const type = pick('invoice_type');
    const medium = pick('invoice_medium') === 'e_invoice' ? 'e' : 'paper';
    input.invoice_kind = type === 'vat_special' || type === 'vat_ordinary' ? `${medium}_${type}` : null;
  },
};

/**
 * An invoice issued, cancelled, changed or deleted moves its order's and its
 * contract's Uninvoiced, and so their Available to Request (hotcrm#3055): it
 * refreshes Available to Request and the Quota Check on the invoice requests
 * In Approval on that order or contract — it writes their check empty, and
 * `invoice_request_quota` (`invoice_request.hook.ts`) decides the value. How
 * finance sees that an invoice registered directly took part of what a
 * request in approval asks for (the maintainer 2026-12-23: no automatic
 * rejection; the page marks it).
 *
 * Only a write that can move Uninvoiced: an insert or a delete, or an update
 * that changes the status, the amount, the order or the contract. `async`, so
 * it runs once the invoice's write, and the summary recompute that moves the
 * deal's Invoiced and Uninvoiced, are done; `runAs: 'system'` (the requests
 * are not all the writer's), pinned to the invoice's organization (AGENTS.md
 * rule 10).
 */
const invoiceQuotaRefresh: Hook = {
  name: 'invoice_quota_refresh',
  object: 'crm_invoice',
  events: ['afterInsert', 'afterUpdate', 'afterDelete'],
  priority: 400,
  runAs: 'system',
  async: true,
  onError: 'log',
  description: "Refresh the Quota Check on the invoice requests In Approval on the invoice's order or contract when the invoice moves their Uninvoiced.",
  handler: async (ctx: HookContext) => {
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const row = (ctx.event === 'afterDelete' ? {} : (ctx.result ?? {})) as Record<string, unknown>;
    if (ctx.event === 'afterUpdate') {
      const moved = ['status', 'amount', 'crm_sales_order', 'crm_contract'].some((k) => {
        const a = previous[k];
        const b = row[k];
        return (typeof a === 'object' || typeof b === 'object') ? refId(a) !== refId(b) : a !== b;
      });
      if (!moved) return;
    }
    const org = row.organization_id ?? previous.organization_id;
    const inOrg = typeof org === 'string' && org ? { organization_id: org } : {};
    const targets: Array<[string, string]> = [];
    for (const field of ['crm_sales_order', 'crm_contract']) {
      for (const id of [refId(previous[field]), refId(row[field])]) {
        if (id && !targets.some(([f, v]) => f === field && v === id)) targets.push([field, id]);
      }
    }
    const done: string[] = [];
    for (const [field, id] of targets) {
      const open = await api.object('crm_invoice_request').find({
        where: { [field]: id, status: 'in_approval', ...inOrg },
        fields: ['id'],
        top: 500,
      });
      for (const r of open) {
        const rid = refId(r.id);
        if (!rid || done.includes(rid)) continue;
        done.push(rid);
        // Held between an approval decision and its judgement (hotcrm#3227):
        // the platform refuses this write RECORD_LOCKED. Skip that request and
        // go on, as `sales_order_status_request_check` does (`guarded`), so one
        // held request does not leave the others unrefreshed. Anything else
        // still throws.
        try {
          await api.object('crm_invoice_request').update({ id: rid, quota_check: null }, { where: { id: rid } });
        } catch (err) {
          if ((err as { code?: unknown } | null)?.code !== 'RECORD_LOCKED') throw err;
        }
      }
    }
  },
};

/**
 * Registering an invoice against an invoice request (hotcrm#3057, part of
 * #3050), and an invoice's Amount once it has lines:
 *
 *   - **Lines.** An invoice with lines carries their sum as its Amount: the
 *     lines' summary recompute is an update of this invoice, and the Amount
 *     follows it here. One with no lines keeps the Amount typed or imported.
 *   - **The request's own invoice.** An invoice that names a request takes
 *     the request's account, order and contract, on every save that names
 *     it, so it counts where the request holds (the order's, the contract's
 *     and the account's Invoiced). A new invoice, or one moved onto another
 *     request, is taken only by a request To Invoice or Partly Invoiced.
 *   - **The cap.** An issued invoice is at most what its request has not
 *     registered yet, its own registered amount given back (#3050:
 *     「单次登记金额不超过申请未登记金额」). The same bound on a line is
 *     `invoice_line_cap` (`invoice_line.hook.ts`). A cancelled invoice is not
 *     bounded and counts nowhere.
 *
 * The request's Registered sums its issued invoices, and its status follows
 * (`invoice_request_registration`, `invoice_request.hook.ts`).
 *
 * Priority 45, before `invoice_row_stamp` (50), which then holds the stamped
 * order and contract to the account as on any invoice. `runAs: 'system'`:
 * the request is read whoever writes; the read pins the invoice's
 * organization (AGENTS.md rule 10).
 */
const invoiceRequestRegister: Hook = {
  name: 'invoice_request_register',
  object: 'crm_invoice',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 45,
  runAs: 'system',
  description: "Carry the lines' sum as the Amount; stamp a registered invoice's account, order and contract from its invoice request; take a new invoice only on a request To Invoice or Partly Invoiced, and at most its Not Yet Registered amount.",
  refusals: {
    VALIDATION_FAILED: {
      message: 'An invoice is registered only against an invoice request that is To Invoice or Partly Invoiced.',
      status: 400,
      params: ['amount', 'unregistered'],
      reasons: {
        over_request: { message: "This invoice's Total (Tax Incl.) ({{amount}}) is above what its invoice request has not registered yet ({{unregistered}}). Lower it to at most that." },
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
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const { input } = ctx;
    const api = ctx.api as HookApi | undefined;
    if (!input || !api) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const num = (v: unknown): number => {
      const n = typeof v === 'number' ? v : Number(v ?? 0);
      return Number.isFinite(n) ? n : 0;
    };
    const cents = (n: number): number => Math.round(n * 100) / 100;
    // The lines moved: the Amount follows their sum.
    if (ctx.event === 'beforeUpdate' && 'lines_amount' in input && num(input.lines_amount) !== num(previous.lines_amount)) {
      input.amount = cents(num(input.lines_amount));
    }
    const pick = (key: string): unknown => (key in input ? input[key] : previous[key]);
    const requestId = refId(pick('crm_invoice_request'));
    if (!requestId) return;
    const inserting = ctx.event === 'beforeInsert';
    const moved = inserting || ('crm_invoice_request' in input && refId(input.crm_invoice_request) !== refId(previous.crm_invoice_request));
    const status = String(pick('status') ?? 'issued');
    const judged = moved || ('amount' in input && num(input.amount) !== num(previous.amount))
      || ('status' in input && input.status !== previous.status);
    const org = pick('organization_id');
    const inOrg = typeof org === 'string' && org ? { organization_id: org } : {};
    const request = await api.object('crm_invoice_request').findOne({
      where: { id: requestId, ...inOrg },
      fields: ['id', 'status', 'total_amount', 'registered_amount', 'crm_account', 'crm_sales_order', 'crm_contract'],
    });
    if (!request) return;
    if (moved && request.status !== 'to_invoice' && request.status !== 'partly_invoiced') {
      throw refuse(
        'An invoice is registered only against an invoice request that is To Invoice or Partly Invoiced.',
        'VALIDATION_FAILED',
        400,
      );
    }
    // The request's deal, exactly: its order and contract, or none.
    if (moved || 'crm_account' in input || 'crm_sales_order' in input || 'crm_contract' in input) {
      input.crm_account = refId(request.crm_account) || input.crm_account;
      input.crm_sales_order = refId(request.crm_sales_order) || null;
      input.crm_contract = refId(request.crm_contract) || null;
    }
    if (!judged || status !== 'issued') return;
    // What this invoice already counts in the request's Registered: issued,
    // or under red reversal (hotcrm#3059), so a reversal rejected back to
    // Issued is judged against its own amount, not refused by it.
    const REGISTERED = ['issued', 'red_reversal_in_progress', 'red_reversed'];
    const own = REGISTERED.includes(String(previous.status ?? '')) && refId(previous.crm_invoice_request) === requestId ? num(previous.amount) : 0;
    const unregistered = cents(num(request.total_amount) - num(request.registered_amount) + own);
    const amount = cents(num(pick('amount')));
    if (amount <= unregistered) return;
    const fmt = (n: number): string => n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    throw Object.assign(refuse(
      `This invoice's Total (Tax Incl.) (${fmt(amount)}) is above what its invoice request has not registered yet (${fmt(unregistered)}). Lower it to at most that.`,
      'VALIDATION_FAILED',
      400,
    ), { reason: 'over_request', params: { amount: fmt(amount), unregistered: fmt(unregistered) } });
  },
};

/** Take the seller of the invoice request, the order or the contract the invoice comes from (hotcrm#3066). */
const invoiceSellerCompany = createSellerCompanyHook('crm_invoice', 'invoice_seller_company');

/** What the write names, the writer can open — see `_named-source-open.ts`. */
const invoiceNamedSourceOpen: Hook = createNamedSourceOpen('crm_invoice', 'invoice_named_source_open');

export default [invoiceNamedSourceOpen, invoiceRedReversalGuard, invoiceVoidGuard, invoiceRequestRegister, invoiceRowStamp, invoicePlanStepGuard, invoiceSourceUnseen, invoiceNumberUnique, invoiceNumberUniqueUnseen, invoiceFigures, invoiceKind, invoiceOwnerFromSource, invoiceQuotaRefresh, invoiceSellerCompany];

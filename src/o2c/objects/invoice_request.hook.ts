// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../../sales/objects/_hook-api';
import { createOwnerFromSource } from './_owner-from-source';
import { createO2cRowStamp } from './_row-stamp';
import { createSellerCompanyHook } from '../../sales/objects/_seller-company';

/**
 * The invoice request's hooks (hotcrm#3054, part of #3050), in the order they
 * run on a save:
 *
 *   40 `invoice_request_source_guard`   — who may change the order, the
 *                                          contract or the account of a
 *                                          stored request
 *   50 `invoice_request_row_stamp`      — account and contract from the order,
 *                                          account from the contract (`_row-stamp.ts`)
 *   60 `invoice_request_billing`         — the account's Default Billing Info,
 *                                          the snapshot, the Billing Details
 *                                          Reminder
 *   65 `invoice_request_registration`    — To Invoice, Partly Invoiced or
 *                                          Invoiced, from what is registered
 *   70 `invoice_request_status_guard`    — the requester stamp, who may move
 *                                          the request to which status, the
 *                                          submit checks and stamps
 *   80 `invoice_request_account_approval` — no new request for an account
 *                                          Pending or Rejected in approval
 *
 * with `invoice_request_quota` (hotcrm#3055) at 75, between the last two:
 * the deal's status and Available to Request on submit (refused on an order
 * not confirmed, or a contract not active, hotcrm#3146; refused above the
 * figure) and while In Approval.
 * After a save, `invoice_request_quota_refresh` (400): a request that takes
 * or releases a hold refreshes the quota of the requests In Approval on the
 * same order or contract.
 */

/**
 * Who changes what a stored request is for (hotcrm#3288): its order, its
 * contract and its account are chosen by the person who requested it, its
 * owner, or an administrator. They decide whose the request is
 * (`_owner-from-source.ts`), and so whose steps the submit and the cancel are
 * (`invoice_request_status_guard`).
 *
 * Judged on what the write itself names, so it runs before the row stamp
 * (50), which fills the contract and the account in: a colleague's save of
 * anything else passes, also one that sends the same three back unchanged:
 * they are taken out of it, so the stamp fills nothing in on that save. A write
 * by filter has no stored row to compare with and is refused when it
 * names one of them. A system write is not judged.
 */
const invoiceRequestSourceGuard: Hook = {
  name: 'invoice_request_source_guard',
  object: 'crm_invoice_request',
  events: ['beforeUpdate'],
  priority: 40,
  description: 'Let only the requester, the owner or an administrator change the order, the contract or the account of a stored request.',
  refusals: {
    FORBIDDEN: {
      message: 'Only the person who requested this invoice, or its owner, can change its order, contract or account.',
      status: 403,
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
    const userId = ctx.user?.id ? String(ctx.user.id) : '';
    if (!input || userId === '' || ctx.session?.isSystem) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const named = ['crm_sales_order', 'crm_contract', 'crm_account'].filter((key) => key in input);
    if (!named.length || refId(previous.requested_by) === userId || refId(previous.owner_id) === userId) return;
    const positions = (ctx.session?.positions ?? []) as string[];
    const ADMIN_IDENTITIES = ['platform_admin', 'org_owner', 'org_admin'];
    if (positions.some((p) => ADMIN_IDENTITIES.includes(p))) return;
    if (named.some((key) => refId(input[key]) !== refId(previous[key]))) {
      throw refuse('Only the person who requested this invoice, or its owner, can change its order, contract or account.', 'FORBIDDEN', 403);
    }
    for (const key of named) delete input[key];
  },
};

/** The account stamp — see `_row-stamp.ts`. A request carries no source, so Synced At never applies. */
const invoiceRequestRowStamp: Hook = createO2cRowStamp('crm_invoice_request', 'invoice_request_row_stamp');

/** Whose the request is: the owner of its order or contract, never the person who files it — see `_owner-from-source.ts`. */
const invoiceRequestOwnerFromSource: Hook = createOwnerFromSource('crm_invoice_request', 'invoice_request_owner_from_source');

/**
 * The billing details of a request (hotcrm#3054; the reminder hotcrm#3144):
 *
 *   - **The Default.** A request that names no Billing Info while it is open
 *     (Draft, Rejected, Withdrawn) takes its account's Default, when that one
 *     is enabled. A request whose account changed under a Billing Info of the
 *     old account takes the new account's Default instead.
 *   - **A choice is the account's own, and enabled.** Choosing another
 *     account's Billing Info, or a Disabled one, is refused on save; the
 *     form's picker offers neither.
 *   - **The snapshot.** Choosing a Billing Info (or taking the Default) copies
 *     its type, medium, title, taxpayer ID, address and phone, bank and
 *     account, recipient, mailing address and email onto the request,
 *     overwriting what was there — the form's `lookupAutofill` does the same
 *     on the pick. The copied details stay editable while the request is open;
 *     the request's `readonlyWhen` holds them from In Approval on, so the
 *     invoice is issued from the details Accounts Receivable approved,
 *     whatever the Billing Info later becomes.
 *   - **The Billing Details Reminder** — what Accounts Receivable should look
 *     at while approving, since approving is what confirms the details
 *     (hotcrm#3144). Written while the request is open and on its submit,
 *     against the last request approved (To Invoice, Partly Invoiced or
 *     Invoiced; the latest submitted) on the same Billing Info:
 *       · **First Use** when there is none;
 *       · **Differs from the Last Invoice** when its buyer's name, taxpayer
 *         ID, address, phone, bank or account is not this request's, the
 *         ones that differ listed in **Changed Since the Last Invoice**;
 *       · **Details Incomplete** on a fully digital special invoice without
 *         the address, phone, bank or account, listed in **Missing Details**
 *         (a paper special invoice cannot be submitted without them: the
 *         fields' `requiredWhen`).
 *     Empty when none applies. From the submit on it is left as written, but
 *     for **Billing Info Changed After Submit**, which
 *     `billing_info_request_check` (`billing_info.hook.ts`) adds.
 *
 * Reads run as the writer: whoever writes a request reads its account, and so
 * its Billing Info and its other requests (`controlled_by_parent`).
 */
const invoiceRequestBilling: Hook = {
  name: 'invoice_request_billing',
  object: 'crm_invoice_request',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 60,
  description: "Fill the account's Default Billing Info, refuse another account's or a disabled one, copy the chosen one's details onto the request, and write the Billing Details Reminder.",
  refusals: {
    VALIDATION_FAILED: {
      message: 'This billing info belongs to another account. Choose a billing info of this request\'s account.',
      status: 400,
      reasons: {
        billing_info_disabled: { message: 'This billing info is disabled. Choose an enabled billing info of this request\'s account.' },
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
    const pick = (key: string): unknown => (key in input ? input[key] : previous[key]);
    // Snapshot field on the request ← field on the Billing Info.
    const SNAPSHOT: Record<string, string> = {
      invoice_type: 'default_invoice_type',
      invoice_medium: 'default_invoice_medium',
      invoice_title: 'invoice_title',
      tax_id: 'tax_id',
      billing_address: 'billing_address',
      billing_phone: 'billing_phone',
      bank_name: 'bank_name',
      bank_account: 'bank_account',
      recipient_name: 'recipient_name',
      recipient_mobile: 'recipient_mobile',
      mailing_address: 'mailing_address',
      receiving_email: 'receiving_email',
    };
    // The buyer's details printed on an invoice, which the reminder compares
    // (`BILLING_DETAIL_OPTIONS`, `_invoice-request-status.ts`).
    const BUYER = ['invoice_title', 'tax_id', 'billing_address', 'billing_phone', 'bank_name', 'bank_account'];
    // What a fully digital special invoice may go without (hotcrm#3144).
    const OPTIONAL_ON_DIGITAL_SPECIAL = ['billing_address', 'billing_phone', 'bank_name', 'bank_account'];
    const submitting = ctx.event === 'beforeUpdate' && 'status' in input && input.status === 'in_approval'
      && previous.status !== 'in_approval';
    const touched = ctx.event === 'beforeInsert' || submitting
      || ['crm_account', 'crm_billing_info', ...Object.keys(SNAPSHOT)].some((k) => k in input);
    if (!touched) return;

    // Open: the status the request had before this save (a new one is a draft).
    const before = ctx.event === 'beforeInsert' ? String(input.status ?? 'draft') : String(previous.status ?? 'draft');
    const open = before === 'draft' || before === 'rejected' || before === 'withdrawn';
    // Locked from the submit on: the snapshot and its reminder stay as written.
    if (!open) return;
    const accountId = refId(pick('crm_account'));
    const accountMoved = ctx.event === 'beforeUpdate' && 'crm_account' in input && refId(input.crm_account) !== refId(previous.crm_account);
    const named = refId(pick('crm_billing_info'));
    const chosen = 'crm_billing_info' in input && named !== '' && (ctx.event === 'beforeInsert' || named !== refId(previous.crm_billing_info));
    const INFO_FIELDS = ['id', 'crm_account', 'disabled', ...Object.values(SNAPSHOT)];

    let info: Record<string, unknown> | null = null;
    let infoId = named;
    let copy = false;
    if (infoId && (chosen || accountMoved)) {
      info = await api.object('crm_billing_info').findOne({ where: { id: infoId }, fields: INFO_FIELDS });
      const ofAccount = !info || !accountId || refId(info.crm_account) === accountId;
      if (!ofAccount && !chosen) {
        // The account moved under the old account's Billing Info: start
        // again from the new account's Default.
        info = null;
        infoId = '';
        input.crm_billing_info = null;
      } else if (!ofAccount) {
        throw refuse(
          'This billing info belongs to another account. Choose a billing info of this request\'s account.',
          'VALIDATION_FAILED',
          400,
        );
      } else if (chosen && info?.disabled === true) {
        throw Object.assign(refuse(
          'This billing info is disabled. Choose an enabled billing info of this request\'s account.',
          'VALIDATION_FAILED',
          400,
        ), { reason: 'billing_info_disabled' });
      }
      if (info && chosen) copy = true;
    }
    if (!infoId && accountId) {
      const defaults = await api.object('crm_billing_info').find({
        where: { crm_account: accountId, is_default: true },
        fields: INFO_FIELDS,
        top: 5,
      });
      const found = defaults.find((r) => r.disabled !== true);
      if (found && typeof found.id === 'string') {
        info = found;
        infoId = found.id;
        input.crm_billing_info = found.id;
        copy = true;
      }
    }
    if (copy && info) {
      for (const [mine, theirs] of Object.entries(SNAPSHOT)) {
        const v = info[theirs];
        input[mine] = v === undefined || v === '' ? null : v;
      }
    }

    // The reminder.
    if (!infoId) {
      input.billing_reminder = null;
      input.billing_differences = null;
      input.billing_missing = null;
      return;
    }
    const norm = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim());
    const self = ctx.event === 'beforeInsert' ? '' : refId(previous.id);
    const approved = await api.object('crm_invoice_request').find({
      where: { crm_billing_info: infoId, status: { $in: ['to_invoice', 'partly_invoiced', 'invoiced'] } },
      fields: ['id', 'submitted_at', ...BUYER],
      top: 500,
    });
    const when = (v: unknown): number => {
      const t = v instanceof Date ? v.getTime() : typeof v === 'number' ? v : Date.parse(norm(v));
      return Number.isFinite(t) ? t : 0;
    };
    let last: Record<string, unknown> | null = null;
    for (const r of approved) {
      if (self && refId(r.id) === self) continue;
      if (!last || when(r.submitted_at) > when(last.submitted_at)) last = r;
    }
    const reminder: string[] = [];
    const differences = last ? BUYER.filter((f) => norm(pick(f)) !== norm(last![f])) : [];
    if (!last) reminder.push('first_use');
    else if (differences.length) reminder.push('differs_from_last');
    const digitalSpecial = pick('invoice_type') === 'vat_special' && pick('invoice_medium') === 'e_invoice';
    const missing = digitalSpecial ? OPTIONAL_ON_DIGITAL_SPECIAL.filter((f) => norm(pick(f)) === '') : [];
    if (missing.length) reminder.push('incomplete');
    input.billing_reminder = reminder.length ? reminder : null;
    input.billing_differences = differences.length ? differences : null;
    input.billing_missing = missing.length ? missing : null;
  },
};

/**
 * The request's status follows what is registered against it (hotcrm#3057):
 * on the write that recomputes **Registered** (the summary over the request's
 * issued invoices), a request To Invoice, Partly Invoiced or Invoiced by its
 * registrations becomes
 *
 *   - **To Invoice** with nothing registered,
 *   - **Partly Invoiced** with part of its Amount registered,
 *   - **Invoiced** once its whole Amount is registered.
 *
 * So two invoices that together make the Amount leave it Invoiced, and a
 * registered paper invoice voided takes it back. A request finance closed with
 * Invoicing Complete (Invoicing Completed At stamped) stays Invoiced: what was
 * not invoiced is closed. **Not Yet Registered** follows in the same write
 * (its expression), and with it the deal's Requested.
 */
const invoiceRequestRegistration: Hook = {
  name: 'invoice_request_registration',
  object: 'crm_invoice_request',
  events: ['beforeUpdate'],
  priority: 65,
  description: 'Move a request between To Invoice, Partly Invoiced and Invoiced as its registered invoices add up.',
  handler: async (ctx: HookContext) => {
    const { input } = ctx;
    if (!input || !('registered_amount' in input)) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const pick = (key: string): unknown => (key in input ? input[key] : previous[key]);
    const num = (v: unknown): number => {
      const n = typeof v === 'number' ? v : Number(v ?? 0);
      return Number.isFinite(n) ? n : 0;
    };
    const cents = (n: number): number => Math.round(n * 100) / 100;
    const status = String(pick('status') ?? '');
    const closed = status === 'invoiced' && pick('invoicing_completed_at') != null && pick('invoicing_completed_at') !== '';
    if (closed || (status !== 'to_invoice' && status !== 'partly_invoiced' && status !== 'invoiced')) return;
    const registered = cents(num(pick('registered_amount')));
    const total = cents(num(pick('total_amount')));
    const next = registered <= 0 ? 'to_invoice' : registered >= total ? 'invoiced' : 'partly_invoiced';
    if (next !== status) input.status = next;
  },
};

/**
 * Who moves an invoice request, and what moving it takes (hotcrm#3054; the
 * table under 「权限」 on #3050). The state machine on the object says which
 * moves exist; this says whose they are. A person's write only: a system
 * write (the approval of #3057, the registered invoices deriving Partly
 * Invoiced and Invoiced, a seed) is not judged here.
 *
 *   - **Create** — the person who creates a request is its **Requested By**.
 *   - **Withdraw** (→ Withdrawn, from In Approval) — the requester's. While
 *     its approval is open that is the approval's Recall, the submitter's or an
 *     administrator's.
 *   - **Submit** (→ In Approval, from Draft, Rejected or Withdrawn) — the
 *     requester's and the owner's (hotcrm#3288): a request follows its order to
 *     a new owner, who carries it on. The owner who submits becomes **Requested By**, before the
 *     approval reads whose manager is asked; an administrator does not.
 *   - **Cancel** — theirs on a Draft, Rejected or Withdrawn request;
 *     finance's (the `crm_ar_accountant` and `crm_finance_controller`
 *     positions) on one To Invoice, with a Cancellation Reason (the field's
 *     `requiredWhen`).
 *   - **Invoicing Complete** (→ Invoiced, from To Invoice or Partly Invoiced)
 *     — finance's; it closes the part not yet invoiced and stamps when.
 *   - **To Invoice and Rejected** are the approval's
 *     (`invoice_request_approval`, hotcrm#3057), **Partly Invoiced** the
 *     registered invoices' (`invoice_request_registration`); a person sets
 *     none of them.
 *
 * An administrator (`platform_admin`, `org_owner`, `org_admin`) may take any
 * move the state machine allows, to repair a request.
 *
 * Entering In Approval, by anyone, needs at least one line, and stamps
 * Submitted At: the billing details the request carries then are the
 * snapshot the approvers read and the invoice is issued from. What else the
 * submit needs by the invoice type is the fields' `requiredWhen`
 * (hotcrm#3144, `invoice_request.object.ts`). The Available to Request check
 * (hotcrm#3055) runs right after this hook, in `invoice_request_quota`: it
 * reads the deal's other requests elevated, which this hook, run as the
 * writer, does not (AGENTS.md rule 9: only the read that needs it is elevated).
 */
const invoiceRequestStatusGuard: Hook = {
  name: 'invoice_request_status_guard',
  object: 'crm_invoice_request',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 70,
  description: 'Stamp the requester; let the requester and the owner submit and cancel, and finance cancel and complete; require a line to submit.',
  refusals: {
    FORBIDDEN: {
      message: 'Only the person who requested this invoice, or its owner, can submit or cancel it.',
      status: 403,
      reasons: {
        approval_decides: { message: 'An invoice request is approved or rejected by its approvers, from their Inbox, once it is submitted.' },
        invoices_derive: { message: 'Partly Invoiced follows from the invoices registered against the request; it is not set by hand.' },
        finance_cancels: { message: 'A request that is To Invoice is cancelled by finance (Accounts Receivable or Finance Controller), with a reason.' },
        finance_completes: { message: 'Only finance (Accounts Receivable or Finance Controller) completes the invoicing of a request.' },
      },
    },
    VALIDATION_FAILED: {
      message: 'Add at least one line before you submit this invoice request.',
      status: 400,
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
    if (!input) return;
    const userId = ctx.user?.id ? String(ctx.user.id) : '';
    const person = userId !== '' && !ctx.session?.isSystem;
    if (ctx.event === 'beforeInsert') {
      if (person) input.requested_by = userId;
    }
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const next = 'status' in input ? String(input.status ?? '') : '';
    const prior = ctx.event === 'beforeInsert' ? '' : String(previous.status ?? 'draft');
    if (!next || next === prior) return;
    // The status a registration derived (`invoice_request_registration`,
    // just before this hook): it rides on the Registered recompute, whoever
    // wrote the invoice, and is not a person's move. A caller's own write
    // never carries Registered: a summary is read-only.
    const derived = 'registered_amount' in input && (next === 'to_invoice' || next === 'partly_invoiced' || next === 'invoiced');

    if (person && !derived) {
      const positions = (ctx.session?.positions ?? []) as string[];
      const ADMIN_IDENTITIES = ['platform_admin', 'org_owner', 'org_admin'];
      const FINANCE = ['crm_ar_accountant', 'crm_finance_controller'];
      const admin = positions.some((p) => ADMIN_IDENTITIES.includes(p));
      const finance = positions.some((p) => FINANCE.includes(p));
      const owner = refId(previous.owner_id) === userId;
      const requester = refId(previous.requested_by) === userId;
      const theirs = owner || requester;
      const deny = (reason: string, message: string): Error =>
        Object.assign(refuse(message, 'FORBIDDEN', 403), reason ? { reason } : {});
      const THEIRS_ONLY = 'Only the person who requested this invoice, or its owner, can submit or cancel it.';
      if (!admin && ctx.event === 'beforeUpdate') {
        if ((next === 'in_approval' && !theirs) || (next === 'withdrawn' && !requester)) throw deny('', THEIRS_ONLY);
        if (next === 'to_invoice' || next === 'rejected') {
          throw deny('approval_decides', 'An invoice request is approved or rejected by its approvers, from their Inbox, once it is submitted.');
        }
        if (next === 'partly_invoiced') {
          throw deny('invoices_derive', 'Partly Invoiced follows from the invoices registered against the request; it is not set by hand.');
        }
        if (next === 'cancelled') {
          if (prior === 'to_invoice' && !finance) {
            throw deny('finance_cancels', 'A request that is To Invoice is cancelled by finance (Accounts Receivable or Finance Controller), with a reason.');
          }
          if (prior !== 'to_invoice' && !theirs) throw deny('', THEIRS_ONLY);
        }
        if (next === 'invoiced' && !finance) {
          throw deny('finance_completes', 'Only finance (Accounts Receivable or Finance Controller) completes the invoicing of a request.');
        }
      }
      if (next === 'in_approval' && owner) input.requested_by = userId;
      if (next === 'invoiced') input.invoicing_completed_at = new Date().toISOString();
    }

    if (next === 'in_approval') {
      const api = ctx.api as HookApi | undefined;
      const id = refId(previous.id);
      if (api && id) {
        const lines = await api.object('crm_invoice_request_line').count({ where: { crm_invoice_request: id } });
        if (!lines) {
          throw refuse('Add at least one line before you submit this invoice request.', 'VALIDATION_FAILED', 400);
        }
      }
      // The Available to Request check: `invoice_request_quota`, next (#3055).
      input.submitted_at = new Date().toISOString();
    }
  },
};

/**
 * The invoice quota of a request (hotcrm#3055, part of #3050; the maintainer
 * 2026-12-22 and 2026-12-23):
 *
 *   - **The level.** A request that names an order is judged against the
 *     order; one that names only a contract, against the contract (whose
 *     Uninvoiced, on a contract with orders, is what was ordered under it).
 *   - **Available to Request** = the deal's Uninvoiced less what its OTHER
 *     requests In Approval, To Invoice or Partly Invoiced still hold (each its
 *     Not Yet Registered amount), never below 0. The deal's own Requested and
 *     Available to Request (`../extensions/contract-account.extension.ts`) are
 *     the same figures with this request counted; it is left out here because
 *     it is the request being judged.
 *   - **The deal's status, on submit** (hotcrm#3146, the rule settled on
 *     2026-12-22): a request that names an order is submitted only while the
 *     order is Confirmed or Completed — a Draft (or In Approval) order is
 *     refused, asking to confirm it first, and a Cancelled one is refused;
 *     the contract's status does not count then. One that names only a
 *     contract is submitted only while the contract is Activated, Expired or
 *     Terminated (what was delivered may still need invoicing); every status
 *     before Activated is refused. For everyone, administrators included; a
 *     draft is created and edited as usual.
 *   - **On submit** (→ In Approval, from Draft, Rejected or Withdrawn — a
 *     resubmitted request holds again and is checked again): an Amount above
 *     Available to Request is refused, and the refusal names what is
 *     available. Until pre-invoicing (#3061) there is no way past it.
 *   - **While In Approval** there is no automatic rejection (the maintainer,
 *     2026-12-23): the request carries the figure it was judged against
 *     (`available_to_request`) and **Quota Check**, Over Available once the
 *     Amount no longer fits — another request submitted at the same time, an
 *     invoice registered directly, a lowered order — and finance decides.
 *     Both are refreshed by a write of the check alone, empty: what
 *     `invoice_request_quota_refresh` below and `invoice_quota_refresh`
 *     (`invoice.hook.ts`) do when the deal's figures move, as
 *     `billing_info_request_check` refreshes the Billing Check. **Order
 *     Check** is the same kind of reminder (hotcrm#3146): Order Not Confirmed
 *     or Order Cancelled once the request's order went back to Draft or was
 *     cancelled after the submit, refreshed by the same write, which
 *     `sales_order_status_request_check` (`../flows/`) makes on the order's
 *     requests In Approval when its status moves. The approver decides.
 *
 * `runAs: 'system'`: the deal's other requests are read whoever submits, and
 * a rep who reads the order may not read every request on it. Nothing else is
 * elevated (AGENTS.md rule 9), and every elevated read pins the request's
 * organization (rule 10). The other requests' holds are read from their rows,
 * not from the deal's Requested summary, so this request is left out exactly.
 */
const invoiceRequestQuota: Hook = {
  name: 'invoice_request_quota',
  object: 'crm_invoice_request',
  events: ['beforeUpdate'],
  priority: 75,
  runAs: 'system',
  description: 'Refuse a submit on an order not confirmed or a contract not active, or above Available to Request (Uninvoiced less what the other requests hold), and keep Available to Request, the Quota Check and the Order Check on a request In Approval.',
  refusals: {
    VALIDATION_FAILED: {
      message: 'This request\'s Total (Tax Incl.) is above what is available to request. Lower its lines to at most what is available.',
      status: 400,
      params: ['amount', 'available'],
      reasons: {
        order_not_confirmed: { message: 'The order is not confirmed yet, so the invoice request cannot be submitted. Confirm the order first.' },
        order_cancelled: { message: 'The order is cancelled, so the invoice request cannot be submitted.' },
        contract_not_active: { message: 'The contract is not active yet, so the invoice request cannot be submitted.' },
        over_order: { message: 'This request\'s Total (Tax Incl.) ({{amount}}) is above what is available to request on its order ({{available}}: the order\'s Uninvoiced less what its other invoice requests hold). Lower its lines to at most that.' },
        over_contract: { message: 'This request\'s Total (Tax Incl.) ({{amount}}) is above what is available to request on its contract ({{available}}: the contract\'s Uninvoiced less what its other invoice requests hold). Lower its lines to at most that.' },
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
    // `INVOICE_REQUEST_HOLDING_STATUSES` (`_invoice-request-status.ts`), spelled
    // here because a lowered body has no module scope.
    const HOLDING = ['in_approval', 'to_invoice', 'partly_invoiced'];
    const { input } = ctx;
    const api = ctx.api as HookApi | undefined;
    if (!input || !api) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const prior = String(previous.status ?? 'draft');
    const next = 'status' in input ? String(input.status ?? '') : prior;
    const submitting = next === 'in_approval' && prior !== 'in_approval';
    const refreshing = !submitting && prior === 'in_approval' && next === 'in_approval' && 'quota_check' in input;
    if (!submitting && !refreshing) return;

    const self = refId(previous.id);
    const pick = (key: string): unknown => (key in input ? input[key] : previous[key]);
    const orderId = refId(pick('crm_sales_order'));
    const contractId = refId(pick('crm_contract'));
    const onOrder = orderId !== '';
    const dealId = onOrder ? orderId : contractId;
    if (!dealId) return;
    const org = previous.organization_id;
    const inOrg = typeof org === 'string' && org ? { organization_id: org } : {};
    const num = (v: unknown): number => {
      const n = typeof v === 'number' ? v : Number(v ?? 0);
      return Number.isFinite(n) ? n : 0;
    };

    const deal = await api.object(onOrder ? 'crm_sales_order' : 'crm_contract').findOne({
      where: { id: dealId, ...inOrg },
      fields: ['id', 'uninvoiced_amount', 'status'],
    });
    // The deal's status (hotcrm#3146): judged on submit, a reminder after.
    const dealStatus = String(deal?.status ?? '');
    if (submitting && deal) {
      if (onOrder && dealStatus === 'cancelled') {
        throw Object.assign(refuse('The order is cancelled, so the invoice request cannot be submitted.', 'VALIDATION_FAILED', 400), {
          reason: 'order_cancelled',
        });
      }
      if (onOrder && dealStatus !== 'confirmed' && dealStatus !== 'completed') {
        throw Object.assign(refuse('The order is not confirmed yet, so the invoice request cannot be submitted. Confirm the order first.', 'VALIDATION_FAILED', 400), {
          reason: 'order_not_confirmed',
        });
      }
      if (!onOrder && dealStatus !== 'activated' && dealStatus !== 'expired' && dealStatus !== 'terminated') {
        throw Object.assign(refuse('The contract is not active yet, so the invoice request cannot be submitted.', 'VALIDATION_FAILED', 400), {
          reason: 'contract_not_active',
        });
      }
    }
    const holds = await api.object('crm_invoice_request').find({
      where: { [onOrder ? 'crm_sales_order' : 'crm_contract']: dealId, status: { $in: HOLDING }, ...inOrg },
      fields: ['id', 'unregistered_amount'],
      top: 5000,
    });
    let held = 0;
    for (const h of holds) {
      if (refId(h.id) !== self) held += num(h.unregistered_amount);
    }
    const cents = (n: number): number => Math.round(n * 100) / 100;
    const available = Math.max(0, cents(num(deal?.uninvoiced_amount) - held));
    // Nothing is registered against a request before it is approved, so on
    // submit and In Approval what it holds is its whole Amount.
    const amount = cents(num(pick('total_amount')));
    const over = amount > available;

    if (submitting && over) {
      const fmt = (n: number): string => n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      const where = onOrder ? 'order' : 'contract';
      const text = `This request's Amount (${fmt(amount)}) is above what is available to request on its ${where} (${fmt(available)}: the ${where}'s Uninvoiced less what its other invoice requests hold). Lower its lines to at most that.`;
      throw Object.assign(refuse(text, 'VALIDATION_FAILED', 400), {
        reason: onOrder ? 'over_order' : 'over_contract',
        params: { amount: fmt(amount), available: fmt(available) },
      });
    }
    input.available_to_request = available;
    input.quota_check = over ? 'over' : 'within';
    input.order_check = !onOrder || !deal || dealStatus === 'confirmed' || dealStatus === 'completed'
      ? null
      : (dealStatus === 'cancelled' ? 'cancelled' : 'not_confirmed');
  },
};

/**
 * A request that takes or releases a hold (hotcrm#3055) — submitted,
 * rejected, withdrawn, cancelled, completed (the remainder), deleted, or its
 * Not Yet Registered amount moved by a registration (#3057) — refreshes
 * Available to Request and the Quota Check on the OTHER requests In Approval
 * on the same order or contract: it writes their check empty, and
 * `invoice_request_quota` decides the value. A move between two holding
 * statuses (In Approval → To Invoice) changes no hold and refreshes nothing,
 * and a refreshed request changes no hold, so the refresh does not run again
 * from it.
 *
 * `runAs: 'system'` (the other requests are not all the writer's), pinned to
 * the request's organization (AGENTS.md rule 10).
 */
const invoiceRequestQuotaRefresh: Hook = {
  name: 'invoice_request_quota_refresh',
  object: 'crm_invoice_request',
  events: ['afterUpdate', 'afterDelete'],
  priority: 400,
  runAs: 'system',
  description: 'When a request takes or releases a hold, refresh the Quota Check on the other requests In Approval on the same order or contract.',
  handler: async (ctx: HookContext) => {
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const HOLDING = ['in_approval', 'to_invoice', 'partly_invoiced'];
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const row = (ctx.event === 'afterDelete' ? {} : (ctx.result ?? {})) as Record<string, unknown>;
    const num = (v: unknown): number => {
      const n = typeof v === 'number' ? v : Number(v ?? 0);
      return Number.isFinite(n) ? n : 0;
    };
    const heldBefore = HOLDING.includes(String(previous.status ?? '')) ? num(previous.unregistered_amount) : 0;
    const statusAfter = String(row.status ?? previous.status ?? '');
    const heldAfter = ctx.event === 'afterDelete' || !HOLDING.includes(statusAfter)
      ? 0
      : num(row.unregistered_amount ?? previous.unregistered_amount);
    if (heldBefore === heldAfter) return;
    const self = refId(previous.id) || refId(row.id);
    const org = previous.organization_id ?? row.organization_id;
    const inOrg = typeof org === 'string' && org ? { organization_id: org } : {};
    const targets: Array<[string, string]> = [];
    for (const field of ['crm_sales_order', 'crm_contract']) {
      for (const id of [refId(previous[field]), refId(row[field])]) {
        if (id && !targets.some(([f, v]) => f === field && v === id)) targets.push([field, id]);
      }
    }
    const done: string[] = [self];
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
        // held request neither fails the request's save nor leaves the others
        // unrefreshed. Anything else still throws.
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
 * The account-approval gate on a NEW invoice request (hotcrm#3054, as
 * hotcrm#2981): while the request's account is Pending or Rejected in account
 * approval, a new request is refused. The whole reading — `beforeInsert`
 * only, Empty and Approved pass, no system-write exemption, the elevated read
 * pinned to the organization and a refusal that names no account — is on
 * `sales_order_account_approval` (`src/sales/objects/sales_order.hook.ts`),
 * not restated. It runs after `invoice_request_row_stamp`, so a request that
 * names only its order or contract is judged on the account they give.
 */
const invoiceRequestAccountApproval: Hook = {
  name: 'invoice_request_account_approval',
  object: 'crm_invoice_request',
  events: ['beforeInsert'],
  priority: 80,
  runAs: 'system',
  description: 'Refuse a NEW invoice request while its account is Pending or Rejected in account approval.',
  refusals: {
    VALIDATION_FAILED: {
      message: 'This account has not passed account approval yet, so an invoice cannot be requested for it. Ask the approver to decide it in the approval inbox, then try again.',
      status: 400,
      reasons: {
        account_rejected: { message: 'This account\'s approval was rejected. Correct the account\'s details and resubmit it for approval.' },
      },
    },
  },
  handler: async (ctx: HookContext) => {
    // The refusal envelope (#1075). Mirrored from `src/sales/objects/_refusal.ts`
    // because a lowered body has no module scope and `extractHookBody` THROWS
    // on an import; `test/refusal-envelope.test.ts` pins every copy against it.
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
        'This account has not passed account approval yet, so an invoice cannot be requested for it. Ask the approver to decide it in the approval inbox, then try again.',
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

/** Take the seller of the order or the contract the request is made from (hotcrm#3066). */
const invoiceRequestSellerCompany = createSellerCompanyHook('crm_invoice_request', 'invoice_request_seller_company');

export default [invoiceRequestSourceGuard, invoiceRequestRowStamp, invoiceRequestBilling, invoiceRequestRegistration, invoiceRequestStatusGuard, invoiceRequestQuota, invoiceRequestAccountApproval, invoiceRequestOwnerFromSource, invoiceRequestQuotaRefresh, invoiceRequestSellerCompany];

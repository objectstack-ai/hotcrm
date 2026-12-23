// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../../sales/objects/_hook-api';
import { createO2cRowStamp } from './_row-stamp';

/**
 * The invoice request's hooks (hotcrm#3054, part of #3050), in the order they
 * run on a save:
 *
 *   50 `invoice_request_row_stamp`      — account and contract from the order,
 *                                          account from the contract (`_row-stamp.ts`)
 *   60 `invoice_request_billing`         — the account's Default Billing Info,
 *                                          the snapshot, the Billing Check
 *   70 `invoice_request_status_guard`    — the requester stamp, who may move
 *                                          the request to which status, the
 *                                          submit checks and stamps
 *   80 `invoice_request_account_approval` — no new request for an account
 *                                          Pending or Rejected in approval
 */

/** The account stamp — see `_row-stamp.ts`. A request carries no source, so Synced At never applies. */
const invoiceRequestRowStamp: Hook = createO2cRowStamp('crm_invoice_request', 'invoice_request_row_stamp');

/**
 * The billing details of a request (hotcrm#3054), on every save:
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
 *     the request's `readonlyWhen` holds them from In Approval on, so once it
 *     is approved they are frozen whatever the Billing Info later becomes.
 *   - **Billing Check** — finance's highlight: Matches; Differs from Billing
 *     Info (a snapshot value is not the chosen record's); Billing Info Not
 *     Verified; or both. Written whenever a save touches the account, the
 *     choice, a snapshot value or the check itself — which is how
 *     `billing_info_request_check` (`billing_info.hook.ts`) refreshes it on
 *     the requests that name a Billing Info just changed: it writes the check
 *     empty, and this hook decides the value, so the comparison lives here
 *     alone. Empty when no Billing Info is chosen.
 *
 * Reads run as the writer: whoever writes a request reads its account, and so
 * its Billing Info (`controlled_by_parent`).
 */
const invoiceRequestBilling: Hook = {
  name: 'invoice_request_billing',
  object: 'crm_invoice_request',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 60,
  description: "Fill the account's Default Billing Info, refuse another account's or a disabled one, copy the chosen one's details onto the request, and write the Billing Check.",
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
      mailing_address: 'mailing_address',
      receiving_email: 'receiving_email',
    };
    const touched = ctx.event === 'beforeInsert'
      || ['crm_account', 'crm_billing_info', 'billing_check', ...Object.keys(SNAPSHOT)].some((k) => k in input);
    if (!touched) return;

    // Open: the status the request had before this save (a new one is a draft).
    const before = ctx.event === 'beforeInsert' ? String(input.status ?? 'draft') : String(previous.status ?? 'draft');
    const open = before === 'draft' || before === 'rejected' || before === 'withdrawn';
    const accountId = refId(pick('crm_account'));
    const accountMoved = ctx.event === 'beforeUpdate' && 'crm_account' in input && refId(input.crm_account) !== refId(previous.crm_account);
    const named = refId(pick('crm_billing_info'));
    const chosen = 'crm_billing_info' in input && named !== '' && (ctx.event === 'beforeInsert' || named !== refId(previous.crm_billing_info));
    const INFO_FIELDS = ['id', 'crm_account', 'disabled', 'verified', ...Object.values(SNAPSHOT)];

    let info: Record<string, unknown> | null = null;
    let infoId = named;
    let copy = false;
    if (open) {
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
    }

    if (!infoId) {
      input.billing_check = null;
      return;
    }
    if (!info) info = await api.object('crm_billing_info').findOne({ where: { id: infoId }, fields: INFO_FIELDS });
    if (!info) return;
    const norm = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim());
    const differs = Object.entries(SNAPSHOT).some(([mine, theirs]) => norm(pick(mine)) !== norm(info![theirs]));
    const verified = info.verified === true;
    input.billing_check = differs
      ? (verified ? 'differs' : 'differs_not_verified')
      : (verified ? 'matches' : 'not_verified');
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
 *   - **Submit** (→ In Approval, from Draft, Rejected or Withdrawn) and
 *     **Withdraw** (→ Withdrawn, from In Approval) — the requester's.
 *   - **Cancel** — the requester's on a Draft, Rejected or Withdrawn request;
 *     finance's (the `crm_ar_accountant` and `crm_finance_controller`
 *     positions) on one To Invoice, with a Cancellation Reason (the field's
 *     `requiredWhen`).
 *   - **Invoicing Complete** (→ Invoiced, from To Invoice or Partly Invoiced)
 *     — finance's; it closes the part not yet invoiced and stamps when.
 *   - **To Invoice and Rejected** are the approval's (#3057), **Partly
 *     Invoiced** the registered invoices'; a person sets none of them.
 *
 * An administrator (`platform_admin`, `org_owner`, `org_admin`) may take any
 * move the state machine allows, to repair a request.
 *
 * Entering In Approval, by anyone, needs at least one line, and stamps
 * Submitted At and Snapshot Taken: the billing details the request carries
 * then are the snapshot the approvers read. **#3055 plugs in here**: the
 * Available to Request check belongs beside the lines check.
 */
const invoiceRequestStatusGuard: Hook = {
  name: 'invoice_request_status_guard',
  object: 'crm_invoice_request',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 70,
  description: 'Stamp the requester; let the requester submit, withdraw and cancel, and finance cancel and complete; require a line to submit.',
  refusals: {
    FORBIDDEN: {
      message: 'Only the person who requested this invoice can submit, withdraw or cancel it.',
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

    if (person) {
      const positions = (ctx.session?.positions ?? []) as string[];
      const ADMIN_IDENTITIES = ['platform_admin', 'org_owner', 'org_admin'];
      const FINANCE = ['crm_ar_accountant', 'crm_finance_controller'];
      const admin = positions.some((p) => ADMIN_IDENTITIES.includes(p));
      const finance = positions.some((p) => FINANCE.includes(p));
      const requester = refId(previous.requested_by) === userId;
      const deny = (reason: string, message: string): Error =>
        Object.assign(refuse(message, 'FORBIDDEN', 403), reason ? { reason } : {});
      const REQUESTER_ONLY = 'Only the person who requested this invoice can submit, withdraw or cancel it.';
      if (!admin && ctx.event === 'beforeUpdate') {
        if ((next === 'in_approval' || next === 'withdrawn') && !requester) throw deny('', REQUESTER_ONLY);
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
          if (prior !== 'to_invoice' && !requester) throw deny('', REQUESTER_ONLY);
        }
        if (next === 'invoiced' && !finance) {
          throw deny('finance_completes', 'Only finance (Accounts Receivable or Finance Controller) completes the invoicing of a request.');
        }
      }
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
      // ── #3055: the Available to Request check goes here. ──
      const now = new Date().toISOString();
      input.submitted_at = now;
      input.billing_snapshot_at = now;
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

export default [invoiceRequestRowStamp, invoiceRequestBilling, invoiceRequestStatusGuard, invoiceRequestAccountApproval];

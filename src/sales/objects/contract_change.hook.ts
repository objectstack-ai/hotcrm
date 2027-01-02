// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api';

/**
 * Change orders (hotcrm#2809, Contracts 5 of #3084): who makes one, what it
 * stamps, how it moves after the approval, and how it reaches the contract.
 * The object is `./contract_change.object.ts`; the approval is
 * `../flows/contract-change-approval.flow.ts`.
 *
 * NB: helpers are declared INSIDE each handler — a lowered hook body has no
 * module scope (AGENTS.md, Tech Stack rule 3).
 */

/**
 * A change order is made (the insert), as the person who makes it:
 *
 *   - **On an Activated contract only**, by its owner, a sales manager
 *     (`crm_sales_manager`) or an administrator.
 *   - **One open change order per contract**: none other In Approval or
 *     Approved.
 *   - **Something changes**: a new value, Take Order Amount, a new end date
 *     or new payment terms, each different from the contract's.
 *     A termination (hotcrm#3279) changes none of them: a new term on it is
 *     refused, and its reason is what it carries.
 *   - **An order contract's amount is its order's**: a typed new value is
 *     refused, and Take Order Amount writes the order's current amount as the
 *     new value. A framework agreement or an Other contract has no Take Order
 *     Amount.
 *   - **The stamps**: the contract's form, value, end date and payment terms
 *     before; the Value After Change the approval routes on; Submitted By and
 *     Submitted At. A change order is born In Approval: its approval starts
 *     on this insert.
 *
 * The contract is read as the writer, who reads it (a change order is
 * written only under it, `controlled_by_parent`). A framework agreement's
 * floor is `contract_change_effect`'s, below.
 */
const contractChangeOpen: Hook = {
  name: 'contract_change_open',
  object: 'crm_contract_change',
  events: ['beforeInsert'],
  priority: 50,
  description: "Accept a change order only on an activated contract, from its owner, a sales manager or an administrator, one open at a time; and stamp the contract's terms before, the value after, and who submitted it.",
  refusals: {
    VALIDATION_FAILED: {
      message: 'A change order changes an activated contract. This contract is not activated.',
      status: 400,
      reasons: {
        open: { message: 'This contract already has an open change order. Wait for it to be decided or applied, or recall or void it, before you make another.' },
        termination_terms: { message: 'A termination changes no terms. Leave the new value, Take Order Amount, the new end date and the new payment terms empty.' },
        nothing: { message: 'A change order changes the value, the end date or the payment terms. Give at least one new term that differs from the contract.' },
        order_value: { message: "An order contract's value is its order's amount: choose Take Order Amount instead of typing a value." },
        not_order: { message: 'Take Order Amount applies to an order contract only. Type the new value instead.' },
      },
    },
    FORBIDDEN: {
      message: "Only the contract's owner, a sales manager or an administrator can make a change order on it.",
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
    function blank(v: unknown): boolean {
      return v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
    }
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const invalid = (message: string, reason?: string): Error =>
      Object.assign(refuse(message, 'VALIDATION_FAILED', 400), reason ? { reason } : {});

    const input = (ctx.input ?? {}) as Record<string, unknown>;
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const userId = ctx.user?.id ? String(ctx.user.id) : '';
    const person = userId !== '' && !ctx.session?.isSystem;
    const positions = (ctx.session?.positions ?? []) as string[];
    const ADMIN_IDENTITIES = ['platform_admin', 'org_owner', 'org_admin'];
    const admin = positions.some((p) => ADMIN_IDENTITIES.includes(p));
    const manager = positions.includes('crm_sales_manager');

    const contractId = refId(input.crm_contract);
    if (!contractId) return;
    const contract = await api.object('crm_contract').findOne({ where: { id: contractId } });
    // A contract the writer cannot read: the master-detail refuses the write.
    if (!contract) return;

    if (String(contract.status ?? '') !== 'activated') {
      throw invalid('A change order changes an activated contract. This contract is not activated.');
    }
    if (person && !admin && !manager && refId(contract.owner_id) !== userId) {
      throw refuse("Only the contract's owner, a sales manager or an administrator can make a change order on it.", 'FORBIDDEN', 403);
    }
    const open = await api.object('crm_contract_change').count({
      where: { crm_contract: contractId, status: { $in: ['in_approval', 'approved'] } },
    });
    if (open > 0) {
      throw invalid('This contract already has an open change order. Wait for it to be decided or applied, or recall or void it, before you make another.', 'open');
    }

    const form = typeof contract.contract_form === 'string' && contract.contract_form !== '' ? contract.contract_form : 'framework';
    const oldValue = blank(contract.contract_value) ? 0 : Number(contract.contract_value);
    const oldEnd = blank(contract.end_date) ? null : String(contract.end_date).slice(0, 10);
    const oldTerms = blank(contract.payment_terms) ? null : String(contract.payment_terms);
    const fromOrder = input.from_order === true;
    const termination = input.kind === 'termination';
    if (blank(input.kind)) input.kind = 'terms';

    if (termination && (fromOrder || !blank(input.new_value) || !blank(input.new_end_date) || !blank(input.new_payment_terms))) {
      throw invalid('A termination changes no terms. Leave the new value, Take Order Amount, the new end date and the new payment terms empty.', 'termination_terms');
    }

    if (form === 'order') {
      if (!blank(input.new_value)) {
        throw invalid("An order contract's value is its order's amount: choose Take Order Amount instead of typing a value.", 'order_value');
      }
      if (fromOrder) {
        const linked = contract.linked_order_amount;
        input.new_value = blank(linked) ? 0 : Number(linked);
      }
    } else if (fromOrder) {
      throw invalid('Take Order Amount applies to an order contract only. Type the new value instead.', 'not_order');
    }

    const newEnd = blank(input.new_end_date) ? null : String(input.new_end_date).slice(0, 10);
    const newTerms = blank(input.new_payment_terms) ? null : String(input.new_payment_terms);
    const valueMoves = !blank(input.new_value) && Number(input.new_value) !== oldValue;
    const endMoves = newEnd !== null && newEnd !== oldEnd;
    const termsMove = newTerms !== null && newTerms !== oldTerms;
    if (!termination && !valueMoves && !endMoves && !termsMove) {
      throw invalid('A change order changes the value, the end date or the payment terms. Give at least one new term that differs from the contract.', 'nothing');
    }

    input.status = 'in_approval';
    input.contract_form = form;
    input.old_value = oldValue;
    input.old_end_date = oldEnd;
    input.old_payment_terms = oldTerms;
    input.approval_amount = blank(input.new_value) ? oldValue : Number(input.new_value);
    input.submitted_at = new Date().toISOString();
    if (person) input.submitted_by = userId;
  },
};

/**
 * What a person may do to a change order once it is made:
 *
 *   - **Its terms never change**: the reason, the new value, Take Order
 *     Amount, the new end date and the new payment terms are as made. A wrong
 *     change order is recalled, rejected or voided, and a new one made.
 *   - **Upload the supplementary agreement** on an Approved change order —
 *     its submitter, the contract's owner, a sales manager or an
 *     administrator. That save applies it: the status becomes Applied, with
 *     the version it makes and when (`contract_change_effect` writes the
 *     contract in the same save). An order contract's order must still hold
 *     the amount that was approved; when it moved, the change order is
 *     voided and a new one made.
 *     A termination applies on its approval, without the agreement; the same
 *     people may attach a signed one to it afterwards, once (hotcrm#3279).
 *   - **Void** an Approved change order whose agreement was never uploaded —
 *     its submitter or a sales manager.
 *
 * Every other status move is the approval's (`runAs: 'system'`, not judged
 * here); In Approval is held by its lock.
 */
const contractChangeProgress: Hook = {
  name: 'contract_change_progress',
  object: 'crm_contract_change',
  events: ['beforeUpdate'],
  priority: 50,
  description: "Keep a change order's terms as made, apply it when its supplementary agreement is uploaded after approval, and let its submitter or a sales manager void an approved one.",
  refusals: {
    RECORD_LOCKED: {
      message: 'A change order keeps the terms it was made with. Recall, reject or void it, and make a new one.',
      status: 409,
      reasons: {
        not_approved: { message: 'Upload the supplementary agreement once the change order is approved, not before.' },
        attached: { message: 'This change order already has its supplementary agreement, and it is not replaced.' },
        order_moved: { message: "The order's amount has changed since this change order was approved. Void it and make a new change order with Take Order Amount." },
      },
    },
    FORBIDDEN: {
      message: "A change order's status is moved by its approval, by uploading the supplementary agreement, and by Void.",
      status: 403,
      reasons: {
        void: { message: 'Only the submitter or a sales manager can void a change order.' },
        upload: { message: "Only the submitter, the contract's owner, a sales manager or an administrator can upload the supplementary agreement." },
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
    function blank(v: unknown): boolean {
      return v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
    }
    // A boolean left unset is false; otherwise as `contract_form_and_change` compares.
    function same(a: unknown, b: unknown): boolean {
      if (typeof a === 'boolean' || typeof b === 'boolean') return Boolean(a) === Boolean(b);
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
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }

    const input = (ctx.input ?? {}) as Record<string, unknown>;
    const prev = (ctx.previous ?? {}) as Record<string, unknown>;
    const userId = ctx.user?.id ? String(ctx.user.id) : '';
    const person = userId !== '' && !ctx.session?.isSystem;
    if (!person) return;
    const positions = (ctx.session?.positions ?? []) as string[];
    const ADMIN_IDENTITIES = ['platform_admin', 'org_owner', 'org_admin'];
    const admin = positions.some((p) => ADMIN_IDENTITIES.includes(p));
    const manager = positions.includes('crm_sales_manager');
    const submitter = refId(prev.submitted_by) === userId;
    const was = typeof prev.status === 'string' ? prev.status : '';

    const TERMS = ['crm_contract', 'reason', 'new_value', 'from_order', 'new_end_date', 'new_payment_terms'];
    for (const field of TERMS) {
      if (field in input && !same(input[field], prev[field])) {
        throw refuse('A change order keeps the terms it was made with. Recall, reject or void it, and make a new one.', 'RECORD_LOCKED', 409);
      }
    }

    // A change order saved before the kind existed is a change of terms.
    const kindOf = (v: unknown): string => (blank(v) ? 'terms' : String(v));
    const termination = kindOf(prev.kind) === 'termination';
    if ('kind' in input && kindOf(input.kind) !== kindOf(prev.kind)) {
      throw refuse('A change order keeps the terms it was made with. Recall, reject or void it, and make a new one.', 'RECORD_LOCKED', 409);
    }

    const asked = 'status' in input && !blank(input.status) ? String(input.status) : '';
    if (termination && was === 'applied' && !blank(prev.amendment) && 'amendment' in input && !same(input.amendment, prev.amendment)) {
      throw Object.assign(refuse('This change order already has its supplementary agreement, and it is not replaced.', 'RECORD_LOCKED', 409), { reason: 'attached' });
    }
    const uploading = 'amendment' in input && !blank(input.amendment) && !same(input.amendment, prev.amendment);

    if (asked !== '' && asked !== was) {
      if (!(was === 'approved' && asked === 'voided')) {
        throw refuse("A change order's status is moved by its approval, by uploading the supplementary agreement, and by Void.", 'FORBIDDEN', 403);
      }
      if (!submitter && !manager) {
        throw Object.assign(refuse('Only the submitter or a sales manager can void a change order.', 'FORBIDDEN', 403), { reason: 'void' });
      }
      if (uploading) {
        throw Object.assign(refuse('Upload the supplementary agreement once the change order is approved, not before.', 'RECORD_LOCKED', 409), { reason: 'not_approved' });
      }
      return;
    }

    if (!uploading) return;
    const attaching = termination && was === 'applied';
    if (was !== 'approved' && !attaching) {
      throw Object.assign(refuse('Upload the supplementary agreement once the change order is approved, not before.', 'RECORD_LOCKED', 409), { reason: 'not_approved' });
    }
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const contractId = refId(prev.crm_contract);
    const contract = contractId ? await api.object('crm_contract').findOne({ where: { id: contractId } }) : null;
    const owner = contract ? refId(contract.owner_id) === userId : false;
    if (!submitter && !owner && !manager && !admin) {
      throw Object.assign(refuse("Only the submitter, the contract's owner, a sales manager or an administrator can upload the supplementary agreement.", 'FORBIDDEN', 403), { reason: 'upload' });
    }
    if (attaching) return; // Already applied: the file is a record and moves nothing.
    // An order contract takes its order's amount: the amount approved must
    // still be the order's, or the contract would take an amount nobody approved.
    if (contract && prev.from_order === true && !same(contract.linked_order_amount ?? 0, prev.new_value ?? 0)) {
      throw Object.assign(refuse("The order's amount has changed since this change order was approved. Void it and make a new change order with Take Order Amount.", 'RECORD_LOCKED', 409), { reason: 'order_moved' });
    }
    input.status = 'applied';
    input.applied_at = new Date().toISOString();
    const current = contract && !blank(contract.version) ? Number(contract.version) : 1;
    input.version = current + 1;
  },
};

/**
 * A change order reaches its contract (`runAs: 'system'`):
 *
 *   - **A framework agreement's floor**, when the change order is made and
 *     again when it is applied (the maintainer's rule of
 *     2026-12-24T10:05Z): a new value below what is invoiced plus what its
 *     invoice requests in flight hold, or below what is received, is refused,
 *     naming the amounts. The figures are the Order to Cash module's on the
 *     contract, and so is the rule (`contract_value_below_invoiced` /
 *     `contract_value_below_received`, `src/o2c/extensions/contract-account.extension.ts`),
 *     which judges the contract's own write; this is the same floor said on
 *     the change order, because a change order is made, and its agreement
 *     uploaded, before any contract write happens. Read elevated, as the rule
 *     reads them, so a rep who may not read the figures is still held by
 *     them. A tenant without the module has no figures, and no floor.
 *     Invoices can be registered while the change order waits, so the second
 *     reading is the one that counts.
 *   - **The apply**: the save that makes it Applied writes the contract, as
 *     the system, through Change's own inputs (`change_reason`,
 *     `change_amendment`, `change_new_*`, `change_from_order`), so
 *     `contract_form_and_change` moves them onto the locked fields exactly
 *     as a Change does, the fields' history records each value before and
 *     after, and the module's floor judges the contract's write too. A
 *     refusal there refuses the upload.
 *   - **A termination** (hotcrm#3279): the approval flow moves it from Approved
 *     to Applied itself, and that save writes Terminated and the reason on the
 *     contract (`contract_approval_status` accepts it from here alone, by the
 *     Approved termination it finds, and stamps the day). A contract that is
 *     no longer Activated is left as it is: the change order is Voided instead
 *     and says why. How many orders are still confirmed under a framework
 *     agreement is counted when the termination is made, as the system, since
 *     its maker may not see them all.
 */
const contractChangeEffect: Hook = {
  name: 'contract_change_effect',
  object: 'crm_contract_change',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 300,
  runAs: 'system',
  description: "Hold a framework agreement's new value to what is invoiced, requested and received, when the change order is made and when it is applied, and write the applied change, or the approved termination, to the contract.",
  refusals: {
    VALIDATION_FAILED: {
      message: "A framework agreement's Contract Value cannot go below what was already invoiced under it ({{invoiced}}) plus what its invoice requests in flight hold ({{requested}}). Cancel or correct the invoices or the requests first, or choose a value of at least the two together.",
      status: 400,
      params: ['invoiced', 'requested', 'received'],
      reasons: {
        below_received: { message: "A framework agreement's Contract Value cannot go below what was already received under it ({{received}}). Deal with the overpayment first, or choose a value of at least that." },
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
    function blank(v: unknown): boolean {
      return v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
    }
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const amount = (v: unknown): number => (blank(v) ? 0 : Number(v));
    const shown = (n: number): string => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const input = (ctx.input ?? {}) as Record<string, unknown>;
    const prev = (ctx.previous ?? {}) as Record<string, unknown>;
    const pick = (key: string): unknown => (key in input ? input[key] : prev[key]);

    const applying = ctx.event === 'beforeUpdate' && input.status === 'applied' && prev.status === 'approved';
    if (ctx.event !== 'beforeInsert' && !applying) return;

    const contractId = refId(pick('crm_contract'));
    if (!contractId) return;
    const contract = await api.object('crm_contract').findOne({ where: { id: contractId } });

    // ── A termination: no floor and no new term, only the end.
    if (pick('kind') === 'termination') {
      if (!applying) {
        if (contract && contract.contract_form === 'framework') {
          input.open_order_count = await api.object('crm_sales_order').count({
            where: { crm_contract: contractId, status: 'confirmed' },
          });
        }
        return;
      }
      if (!contract || contract.status !== 'activated') {
        input.status = 'voided';
        input.void_reason = 'contract_not_activated';
        input.applied_at = null;
        input.version = null;
        return;
      }
      input.applied_at = new Date().toISOString();
      input.version = (blank(contract.version) ? 1 : Number(contract.version)) + 1;
      await api.object('crm_contract').update(
        { id: contractId, status: 'terminated', termination_reason: pick('reason') },
        { where: { id: contractId } },
      );
      return;
    }
    if (!contract) return;

    // ── The floor: a framework agreement's new value.
    const newValue = pick('new_value');
    const form = String(contract.contract_form ?? '');
    if (form === 'framework' && !blank(newValue) && amount(newValue) !== amount(contract.contract_value)) {
      const value = amount(newValue);
      const known = (k: string): boolean => k in contract;
      if (known('invoiced_amount') || known('requested_amount')) {
        const invoiced = amount(contract.invoiced_amount);
        const requested = amount(contract.requested_amount);
        if (value < invoiced + requested) {
          throw Object.assign(refuse(
            `A framework agreement's Contract Value cannot go below what was already invoiced under it (${shown(invoiced)}) plus what its invoice requests in flight hold (${shown(requested)}). Cancel or correct the invoices or the requests first, or choose a value of at least the two together.`,
            'VALIDATION_FAILED',
            400,
          ), { params: { invoiced: shown(invoiced), requested: shown(requested), received: shown(amount(contract.received_amount)) } });
        }
      }
      if (known('received_amount')) {
        const received = amount(contract.received_amount);
        if (value < received) {
          throw Object.assign(refuse(
            `A framework agreement's Contract Value cannot go below what was already received under it (${shown(received)}). Deal with the overpayment first, or choose a value of at least that.`,
            'VALIDATION_FAILED',
            400,
          ), {
            reason: 'below_received',
            params: { invoiced: shown(amount(contract.invoiced_amount)), requested: shown(amount(contract.requested_amount)), received: shown(received) },
          });
        }
      }
    }
    if (!applying) return;

    // ── The apply: Change's inputs, written as the system.
    const doc: Record<string, unknown> & { id: string } = {
      id: contractId,
      change_reason: pick('reason'),
      change_amendment: pick('amendment'),
    };
    if (form === 'order') {
      if (pick('from_order') === true) doc.change_from_order = true;
    } else if (!blank(newValue)) {
      doc.change_new_value = amount(newValue);
    }
    if (!blank(pick('new_end_date'))) doc.change_new_end_date = String(pick('new_end_date')).slice(0, 10);
    if (!blank(pick('new_payment_terms'))) doc.change_new_payment_terms = pick('new_payment_terms');
    await api.object('crm_contract').update(doc, { where: { id: contractId } });
  },
};

export default [contractChangeOpen, contractChangeProgress, contractChangeEffect];

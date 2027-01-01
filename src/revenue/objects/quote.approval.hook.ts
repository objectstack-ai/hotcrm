// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi, HookTextContext } from '../../sales/objects/_hook-api';

/**
 * Quote approval: by discount, and by the excess over the opportunity's
 * approved amount (hotcrm#3207), the discount read against the list price
 * (hotcrm#3208). Part of #3205. This hook is the one place that decides
 * whether a quote needs approval, for every door: the buttons, the API and
 * the console alike. The approval itself is `quote_discount_approval`
 * (`../flows/quote-discount-approval.flow.ts`).
 *
 * ## What needs approval
 *
 * The amount is the quote's Subtotal (before its own discount). A quote
 * needs approval for one or more reasons, stamped on the quote as its
 * Approval Reason:
 *
 * - `discount_over`: any line's effective discount is over
 *   `QUOTE_DISCOUNT_APPROVAL_PERCENT` (30). A line's effective discount is
 *   1 − final unit price ÷ list price, the final unit price taking the line's
 *   Discount % and the quote's (hotcrm#3208). A unit price above the list
 *   price is a 0 discount. Exactly 30 needs nothing. The algorithm is
 *   `sales_order_approval_status`'s (`src/sales/objects/sales_order.hook.ts`,
 *   hotcrm#3091), copied because a lowered body has no module scope.
 * - `discount_unknown` (「没有标准价，无法判断折扣」): the discount cannot be
 *   judged. WHEN that is so is decided in ONE place,
 *   `discountCannotBeJudged()` below (hotcrm#3208 rule 4), so it can be
 *   changed on its own.
 * - `over_approved_amount`: the Subtotal is 100,000 (`LARGE_DEAL_AMOUNT`) or
 *   more and above the opportunity's approved amount: its Approved Amount
 *   when its Large Deal Approval is Approved (the Amount, for a deal approved
 *   before that field existed), and 0 otherwise, a deal under the line never
 *   approved included. Each quote is compared on its own; quotes are not
 *   summed. A quote with no opportunity has an approved amount of 0.
 *
 * ## The four moments it judges
 *
 * 1. **Submit for Review** (a person's move into In Review, a create at In
 *    Review included): stamps Approval Reason, Approval Amount (the
 *    Subtotal), Approval Discount (the deepest effective discount, empty when
 *    it cannot be judged), the opportunity's approved amount and Submitted By.
 *    When an approval is needed, the flow opens on this write (its start
 *    condition reads Approval Amount) and the person is told
 *    (`ctx.notice`, text `submitted`); otherwise Approval Amount is cleared and
 *    the notice is `no_approval`. A quote approved before, whose Subtotal and
 *    discount are both within what was approved, needs no new approval
 *    (card rule 6).
 * 2. **Mark Presented** (a person's move into Presented, a create at it too):
 *    refused while an approval is needed and not granted, or what was
 *    approved is exceeded.
 * 3. **Accept**: the same, so a quote presented before this card that needs
 *    approval under it is revised and approved first (the card's existing
 *    data).
 * 4. **A price change on a Presented quote** (its Subtotal or Discount %, a
 *    line's change reaching it through `quote_total_rollup`): refused beyond
 *    the approved range (card rule 7). The platform's own roll-up writes
 *    (`line_items_total`, `max_line_discount`) are not judged: they also run
 *    when a quote is deleted with its lines.
 *
 * And, for any writer: **the approval granted** (the approval node's mirror
 * writing Approved to Discount Approval) stamps Approved Subtotal and Approved
 * Discount from the quote as it stands, with the same algorithm (card rule 5);
 * when the discount cannot be judged, the Approved Discount is the quote's own
 * Discount %, the one discount the approver could read.
 * The quote was locked while it waited, so that is the quote as submitted, and
 * a request opened before this card is stamped the same way when it is decided.
 *
 * And, for any writer, on every write that can change it (hotcrm#3209):
 * **Print Status**, whether Print Quote is offered, from the same `uncovered`
 * and the opportunity's Large Deal Approval (the block above
 * `stampPrintStatus`).
 *
 * ## Boundaries
 *
 * A write with no person on it (the seed, a system import, a flow) is not
 * judged at the first four moments, the boundary `sales_order_approval_status`
 * draws; a system write into In Review clears Approval Amount, so it opens no
 * request. The opportunity is read as the caller; a deal the caller cannot
 * read counts as an approved amount of 0.
 *
 * The numbers 100,000 and 30 are literals in the body (no module scope);
 * `test/quote-approval.test.ts` pins them to `LARGE_DEAL_AMOUNT` and
 * `QUOTE_DISCOUNT_APPROVAL_PERCENT`.
 *
 * Priority 220: after `quote_workflow` (200), whose refusals (a settled quote,
 * a deal not yet approved) are the ones a person reads first, and after
 * `quote_price_book` (210).
 */
const quoteApprovalStatus: Hook = {
  name: 'quote_approval_status',
  object: 'crm_quote',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 220,
  description: 'Decide whether a quote needs approval (discount against the list price, subtotal over the opportunity\'s approved amount); stamp what the approval reads; refuse presenting, accepting or repricing it beyond what was approved; write whether it can be printed.',
  refusals: {
    RECORD_LOCKED: {
      message: 'This quote must be approved before it can be presented to the customer.',
      status: 409,
      reasons: {
        over_approved: { message: 'The quote\'s amount or discount is above what was approved. Submit it for review again.' },
      },
    },
  },
  texts: {
    // Both are notices shown to the person who saved and stored nowhere, so
    // they are worded in that person's language (`locale: 'caller'`,
    // objectstack#47157), not the organization's (#3225).
    submitted: { message: 'The quote has been submitted for approval and cannot be changed while it is pending.', locale: 'caller' },
    no_approval: { message: 'This quote needs no approval. Once you send it to the customer, mark it Presented.', locale: 'caller' },
  },
  handler: async (ctx: HookContext & HookTextContext) => {
    // The refusal envelope. ⚠️ Mirrored from `src/sales/objects/_refusal.ts` because a lowered
    // body has no module scope and `extractHookBody` THROWS on an import;
    // `test/refusal-envelope.test.ts` pins every copy against it.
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
    function num(v: unknown): number {
      return blank(v) || Number.isNaN(Number(v)) ? 0 : Number(v);
    }

    // ─── hotcrm#3208 rule 4: WHEN the discount cannot be judged ──────────
    //
    // The one place this is decided, on purpose: the maintainer may relax it
    // (for instance, judge a quote with no lines on its own Discount %, or
    // leave a line without a list price out). Change this function, and
    // nothing else, to change the rule; every moment below reads it.
    //
    // As shipped: a quote with no lines, or with a line whose product has no
    // list price (an empty or 0 List Price on the line), cannot be judged, so
    // a sales manager approves it, the quote shows 「没有标准价，无法判断折扣」
    // (Approval Reason `discount_unknown`), and over 500,000 a sales director
    // too. The same rule as the order's (`sales_order_approval_status`).
    function discountCannotBeJudged(lines: Array<Record<string, unknown>>): boolean {
      return lines.length === 0 || lines.some((line) => num(line.list_price) <= 0);
    }

    const LARGE_DEAL_AMOUNT = 100000;
    const DISCOUNT_LINE = 30;

    const { event } = ctx;
    const input = (ctx.input ?? {}) as Record<string, unknown>;
    const prev = (ctx.previous ?? {}) as Record<string, unknown>;
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const now = (k: string): unknown => (k in input ? input[k] : prev[k]);
    const quoteId = typeof prev.id === 'string' && prev.id !== '' ? prev.id : '';
    const person = !!ctx.user?.id && !ctx.session?.isSystem;

    // The deepest effective discount of the quote's lines against their list
    // price, the final unit price taking the line's Discount % and the
    // quote's; `null` when it cannot be judged. The order's algorithm.
    async function deepestDiscount(): Promise<number | null> {
      const lines = quoteId === '' ? [] : (await api!.object('crm_quote_line_item').find({
        where: { crm_quote: quoteId }, fields: ['list_price', 'unit_price', 'discount'], top: 5000,
      })) ?? [];
      if (discountCannotBeJudged(lines)) return null;
      const quoteDiscount = num(now('discount'));
      let deepest = 0;
      for (const line of lines) {
        const list = num(line.list_price);
        const deal = num(line.unit_price) * (1 - num(line.discount) / 100) * (1 - quoteDiscount / 100);
        const off = Math.round((1 - deal / list) * 10000) / 100;
        if (off > deepest) deepest = off;
      }
      return deepest;
    }

    // The quote's opportunity, read once per write as the caller; `null` when
    // the quote has none, or the caller cannot read it, or the read fails.
    const dealId = [input.crm_opportunity, prev.crm_opportunity].find((v) => typeof v === 'string' && v !== '');
    let dealRead: Promise<Record<string, unknown> | null> | undefined;
    function readDeal(): Promise<Record<string, unknown> | null> {
      if (dealRead === undefined) {
        dealRead = dealId
          ? api!.object('crm_opportunity').findOne({
            where: { id: String(dealId) }, fields: ['stage', 'amount', 'approval_status', 'approved_amount'],
          }).then((d) => d ?? null).catch(() => null)
          : Promise.resolve(null);
      }
      return dealRead;
    }

    // What this quote needs approval for, and what of it is not covered by
    // the approval it has, the quote read as this write leaves it.
    async function assess() {
      const subtotal = num(now('subtotal'));
      const deepest = await deepestDiscount();
      const deal = await readDeal();
      const dealApproved = deal?.approval_status === 'approved'
        ? (typeof deal.approved_amount === 'number' ? deal.approved_amount : num(deal.amount))
        : 0;
      const reasons: string[] = [];
      if (deepest === null) reasons.push('discount_unknown');
      else if (deepest > DISCOUNT_LINE) reasons.push('discount_over');
      if (subtotal >= LARGE_DEAL_AMOUNT && subtotal > dealApproved) reasons.push('over_approved_amount');

      const approved = now('discount_approval_status') === 'approved';
      const approvedSubtotal = now('approved_subtotal');
      const approvedDiscount = now('approved_discount');
      const covers = (reason: string): boolean => {
        if (!approved) return false;
        if (reason === 'over_approved_amount') return !blank(approvedSubtotal) && subtotal <= num(approvedSubtotal) + 0.005;
        // The Approved Discount % covers a discount as deep or shallower: the
        // deepest line's, or, while it cannot be judged, the quote's own.
        if (blank(approvedDiscount)) return false;
        return (deepest === null ? num(now('discount')) : deepest) <= num(approvedDiscount) + 0.005;
      };
      const uncovered = reasons.filter((r) => !covers(r));
      return { subtotal, deepest, deal, dealApproved, approved, approvedSubtotal, approvedDiscount, uncovered };
    }

    // ─── Whether the quote can be printed (hotcrm#3209) ──────────────────
    //
    // Print Quote (`print_quote`) is offered while Print Status reads
    // anything but one of the two holds; this writes it, on every write that
    // can change the answer, whoever makes it (an administrator's, a flow's
    // and the seed's too):
    //
    // - `opportunity_unapproved`: the opportunity needs its Large Deal
    //   Approval and does not have it: open, Amount at or over
    //   `LARGE_DEAL_AMOUNT`, Approval Status not Approved (the hold
    //   `quote_workflow` puts on Submit for Review, hotcrm#3206). Opportunity
    //   Awaiting Approval mirrors it. When the opportunity cannot be read, the
    //   mirror as stored stands.
    // - `quote_unapproved`: the quote needs an approval it does not have, by
    //   the same `uncovered` that refuses Mark Presented: never approved,
    //   pending, rejected, or changed beyond what was approved.
    // - `printable`: neither.
    //
    // The opportunity's own changes reach the quote through
    // `quote_print_status_sync` (`../flows/quote-print-status-sync.flow.ts`).
    // Every insert is judged, a batch insert's rows included: each row of a
    // batch insert is dispatched `per-row` with its own input. A predicate
    // (bulk) update hands every row one payload (D3, `forecast.hook.ts`), so
    // it derives nothing here: a bulk price change leaves Print Status as it
    // was until the quote's next by-id write.
    const VERDICT_KEYS = [
      'subtotal', 'discount', 'line_items_total', 'max_line_discount', 'crm_opportunity', 'status',
      'discount_approval_status', 'approved_subtotal', 'approved_discount', 'opportunity_needs_approval',
    ];
    const judgesPrint = event === 'beforeInsert'
      || (event === 'beforeUpdate' && ctx.dispatch?.mode !== 'per-row' && VERDICT_KEYS.some((k) => k in input));
    async function stampPrintStatus(known?: { uncovered: string[] }): Promise<void> {
      if (!judgesPrint) return;
      const { uncovered } = known ?? await assess();
      const deal = await readDeal();
      const held = deal
        ? !String(deal.stage ?? '').startsWith('closed_') && num(deal.amount) >= LARGE_DEAL_AMOUNT && deal.approval_status !== 'approved'
        : !!dealId && prev.opportunity_needs_approval === true;
      input.opportunity_needs_approval = held;
      input.print_status = held ? 'opportunity_unapproved' : uncovered.length > 0 ? 'quote_unapproved' : 'printable';
    }

    // ─── The approval granted: stamp what was approved (card rule 5) ─────
    // When the discount could not be judged, the one discount the approver
    // could read, the quote's own Discount %, is what was approved: a deeper
    // one later is approved again.
    if (event === 'beforeUpdate' && input.discount_approval_status === 'approved' && prev.discount_approval_status !== 'approved') {
      const judged = await deepestDiscount();
      input.approved_subtotal = num(now('subtotal'));
      input.approved_discount = judged === null ? num(now('discount')) : judged;
      await stampPrintStatus();
      return;
    }

    const was = event === 'beforeInsert' ? '' : String(prev.status ?? '');
    const asked = typeof input.status === 'string' ? input.status : was;
    const entering = (s: string): boolean => asked === s && was !== s;

    // A system write into In Review is not judged, and opens no request.
    if (!person) {
      if (entering('in_review')) {
        input.approval_amount = null;
        input.approval_reason = [];
      }
      await stampPrintStatus();
      return;
    }

    const repricing = event === 'beforeUpdate' && was === 'presented' && asked === 'presented'
      && ['subtotal', 'discount'].some((k) => k in input && input[k] !== prev[k]);
    if (!entering('in_review') && !entering('presented') && !entering('accepted') && !repricing) {
      await stampPrintStatus();
      return;
    }

    const assessed = await assess();
    const { subtotal, deepest, dealApproved, approved, approvedSubtotal, approvedDiscount, uncovered } = assessed;

    // ─── 1. Submit for Review ───────────────────────────────────────────
    if (entering('in_review')) {
      input.approval_reason = uncovered;
      input.approval_discount = deepest;
      input.opportunity_approved_amount = dealApproved;
      if (uncovered.length > 0) {
        input.approval_amount = subtotal;
        input.submitted_by = String(ctx.user!.id);
      } else {
        input.approval_amount = null;
        if (!approved) input.discount_approval_status = 'not_required';
      }
      if (typeof ctx.notice === 'function') {
        ctx.notice(await ctx.text(uncovered.length > 0 ? 'submitted' : 'no_approval'));
      }
      await stampPrintStatus(assessed);
      return;
    }

    // ─── 2-4. Presented, Accepted, repriced on Presented ─────────────────
    if (uncovered.length === 0) {
      await stampPrintStatus(assessed);
      return;
    }
    const name = String(now('name') ?? '').trim();
    const what = `Quote ${name || '(new)'}`;
    const facts = `subtotal ${subtotal}, deepest discount ${deepest === null ? 'unknown' : deepest}, opportunity approved amount ${dealApproved}, needs ${uncovered.join(', ')}, discount_approval_status ${String(prev.discount_approval_status ?? 'unset')}`;
    if (approved) {
      throw Object.assign(refuse(
        `${what} is beyond its approval (${facts}, approved subtotal ${String(approvedSubtotal ?? 'unset')}, approved discount ${String(approvedDiscount ?? 'unset')}).`,
        'RECORD_LOCKED',
        409,
        'The quote\'s amount or discount is above what was approved. Submit it for review again.',
      ), { reason: 'over_approved' });
    }
    throw refuse(
      `${what} cannot move to ${asked} without approval (${facts}).`,
      'RECORD_LOCKED',
      409,
      'This quote must be approved before it can be presented to the customer.',
    );
  },
};

export default [quoteApprovalStatus];

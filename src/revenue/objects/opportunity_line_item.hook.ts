// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../../sales/objects/_hook-api';
import {
  createLineItemNumbering, createLineItemNumberingOnUpdate, createLineItemPriceFill, createLineItemPriceFillOnUpdate, createLineItemProductTitle,
} from './_line-item-price-fill';

/**
 * Opportunity amount rollup.
 *
 * Keeps `crm_opportunity.amount` in sync with the sum of its line items'
 * extended price. Fires after a line item is inserted / updated / deleted (the
 * console surfaces these as the opportunity's "Products" related list) and
 * recomputes the parent opportunity's amount from the current line set.
 *
 * Why this exists: `amount` was a free-typed currency field with no link to
 * `crm_opportunity_line_item`, so itemising a deal and its headline number
 * could drift apart. Once a deal is itemised, the line sum is authoritative.
 *
 * Design decisions:
 * - Recomputes from raw `quantity * unit_price * (1 - discount/100)`, the
 *   factors of the line's stored `total_price` (`LINE_AMOUNT_EXPRESSION`,
 *   hotcrm#2952), rather than summing that column: a line written before #2952
 *   holds no `total_price` until `os migrate stored-expressions` fills it, and
 *   summing it would drop such a line from the deal's amount.
 * - It writes `amount` and nothing else. The deal's line total is also the
 *   platform roll-up `pre_discount_amount`, which is ⛔ never `amount`:
 *   accepting a quote makes `amount` the quote's net figure (hotcrm#2945).
 * - If the opportunity has NO line items (e.g. the last one was just deleted),
 *   `amount` is left untouched — zeroing it would trip the `amount > 0`
 *   validation and wipe the manually-entered figure on opportunities that never
 *   used line items at all.
 * - Blocking, `onError: 'abort'` (#2493). The amount is not a convenience: it
 *   is the figure `opportunity_approval` judges and an approver signs, so a
 *   line is stored only together with the amount it makes. The rollup runs
 *   inside the line write and rides its unit of work: the line write returns
 *   once the deal carries the new sum, and once a deal the sum takes across
 *   the large-deal line has opened its approval and locked. A rollup the
 *   engine refuses takes the line down with it, and the writer gets the
 *   refusal, instead of a stored line beside a stale amount.
 *   Before #2493 this hook was `async: true` + `onError: 'log'`. Measured on
 *   18.5.0 over a dev server: three line inserts sent back to back on a
 *   40,000 deal (70,000, 44,000, 48,000) were all stored; the second one's
 *   rollup opened the approval at 114,000, the third passed
 *   `opportunity_line_item_freeze` before that lock landed, and its own
 *   rollup was refused by the lock and logged. The approver was asked to sign
 *   114,000 while the lines summed to 162,000.
 *   Two layers now hold the invariant: `opportunity_line_item_freeze`
 *   refuses a user's line write on a deal an approval already locks, before
 *   anything is stored (#2191), and this hook refuses the line whose rollup
 *   meets a lock that landed between that check and the write. Updating the
 *   parent does not re-trigger this hook (different object), so there is no
 *   loop.
 * - A line taken by its deal's own delete (`referentialCascadeDelete`,
 *   objectstack#23221) rolls nothing up: the deal is going away, and writing
 *   it would refuse the delete of a deal an approval locks.
 * - On re-parenting (update that moves a line to another opportunity), BOTH the
 *   old and new parents are recomputed.
 */
/**
 * Line-item price fill — one implementation shared with the quote line item;
 * see `_line-item-price-fill.ts` for the behaviour and the sandbox caveat.
 */
const opportunityLineItemPriceFill: Hook = createLineItemPriceFill(
  'crm_opportunity_line_item',
  'opportunity_line_item_price_fill',
);
const opportunityLineItemPriceFillUpdate: Hook = createLineItemPriceFillOnUpdate(
  'crm_opportunity_line_item',
  'opportunity_line_item_price_fill_update',
);

/** `line_number` assigner — see `_line-item-price-fill.ts` (#1828). */
const opportunityLineItemNumbering: Hook = createLineItemNumbering(
  'crm_opportunity_line_item',
  'opportunity_line_item_line_number',
);
const opportunityLineItemNumberingUpdate: Hook = createLineItemNumberingOnUpdate(
  'crm_opportunity_line_item',
  'opportunity_line_item_line_number_update',
);

/** `product_title` on an update (the price fill writes a new line's), the line's `nameField`; see `_line-item-price-fill.ts` (#2086). */
const opportunityLineItemProductTitle: Hook = createLineItemProductTitle(
  'crm_opportunity_line_item',
  'opportunity_line_item_product_title',
);

/**
 * A closed deal's LINES are frozen with it (#2077, the deal-side twin of the
 * settled-quote line freeze, `quote_line_item_freeze` and
 * `quote_line_item_freeze_update` in `quote_line_item.hook.ts`, #2060 item 1).
 *
 * Measured on 18.0.0-next.1 before this hook: a rep added a 3 × 500 line to
 * their own closed-won deal (admitted), `opportunity_amount_rollup` rightly
 * left the closed amount at 1,000, and the lines summed to 1,500. Changing a
 * closed-lost deal's line and moving an open deal's line onto a closed one were
 * admitted too.
 *
 * ⚠️ Not in `opportunity_lifecycle`, though that is the deal's own freeze: a
 * hook may not attach to another package's object (ADR-0130 R4), and this
 * object is `src/revenue`'s. The freeze is the same one, drawn the same way:
 * "closed" is the lifecycle's own test (`closed_won` / `closed_lost`), the
 * envelope is its `RECORD_LOCKED` / 409, and only USER writes are judged (a
 * write with no `ctx.user` — the seed, a migration — passes). An update is
 * judged by what it CHANGES, as the quote line freeze judges it, so the 4.0.0
 * line-number back-fill's `{ line_number: null }` touch still lands. Both
 * parents are judged, so a line moves neither onto a closed deal nor off one.
 * Priority 90 runs it ahead of the price fill and the numbering, so the
 * caller's own payload is what is judged, not the keys those two inject.
 *
 * A user's DELETE of a closed deal's line is refused too (#2088, ruling C of
 * #2078), and only a hand delete: deleting the deal cascades to its lines as
 * the deleting user, and that cascade is let through, so a closed deal stays
 * deletable (#720). Measured on 18.0.0-next.3 before this leg: a rep's REST
 * `DELETE` of a closed-won deal's line answered 200 and the line was gone.
 *
 * A deal an approval LOCKS holds its lines the same way while the approval is
 * in progress (#2191), on the same boundary and with the same envelope. The
 * lock is the platform's (`lockRecord: true` on the approval node): it refuses
 * every non-system write of the deal, and `opportunity_amount_rollup` writes the
 * deal AS the line's writer, so the rollup of any user line write is refused.
 * The rollup is `onError: 'log'`, so before this leg the line was stored and the
 * deal kept its old amount (OPP-007 broken). Measured on 18.0.0 before it: a
 * rep's REST insert of a second line on their deal under its Large Deal
 * Approval answered 201, the deal stayed at 100,000 while its lines summed to
 * 107,000, and the log read `opportunity_amount_rollup … RECORD_LOCKED
 * (onError=log; suppressing)`; a description-only edit was stored and its
 * rollup refused the same way. So the line write is refused up front instead,
 * and nothing is stored.
 *
 * "Locked" is read off the lock's own mirror (`approvalStatusField`), as the
 * quote acceptance gate reads it (#2014), for the one approval on this deal
 * whose node locks it: the status change. `status_change_approval_status`
 * `pending` also means an armed gate that has no request yet, which locks
 * nothing, so that hold needs a request: a `requested_status`. Neither the
 * Large Deal Approval (`lockRecord: false` since hotcrm#3206: the rep keeps
 * adding products while it is pending, and the approval approves the amount
 * submitted) nor a qualification (立项) approval locks, and a decided approval
 * holds nothing. A Large Deal Approval opened before #3206 was opened locking;
 * from 19.0 the platform itself holds a locked master's master-detail lines
 * (objectstack 1e018d6), so such a deal's lines stay held until it is decided.
 * Each of those states is measured in
 * `test/opportunity-line-approval-lock.test.ts`.
 */
const opportunityLineItemFreeze: Hook = {
  name: 'opportunity_line_item_freeze',
  object: 'crm_opportunity_line_item',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  priority: 90,
  description: 'Refuse a user adding, changing, moving or removing a line item of a closed opportunity, or of one an approval locks.',
  refusals: {
    RECORD_LOCKED: {
      message: '{{subject}} is locked while an approval is in progress, so its line items cannot be added, changed or removed until that approval is complete.',
      status: 409,
      params: ['subject', 'name'],
      reasons: {
        closed_won: { message: '{{subject}} is closed (Closed Won), so its line items can no longer be added, changed or removed.' },
        closed_lost: { message: '{{subject}} is closed (Closed Lost), so its line items can no longer be added, changed or removed.' },
      },
    },
  },
  handler: async (ctx: HookContext) => {
    // The refusal envelope (#1075). Mirrored from `src/sales/objects/_refusal.ts`
    // because a lowered body has no module scope and `extractHookBody` THROWS on
    // an import; `test/refusal-envelope.test.ts` pins every copy against it.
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
    const { event, input, previous } = ctx;
    // `product_title` (#2086) is a name, not a figure, and hooks are its only
    // writers: the engine holds a caller's readonly value back from this hook.
    // A delete removes the line, so it is a change, unless the engine's own
    // cascade issued it (the deal being deleted): the cascade runs as the
    // deleting user, and the platform's declared marker is the one thing that
    // tells it from a hand delete (objectstack#23221). ⛔ Read nothing else to
    // tell them apart (#1165). The deal is the pre-image's `crm_opportunity`.
    const changed = event === 'beforeDelete'
      ? ctx.referentialCascadeDelete !== true
      : Object.keys(input).some((k) => !['id', 'updated_at', 'updated_by', 'line_number', 'product_title'].includes(k) && input[k] !== previous?.[k]);
    if (!changed || !ctx.user?.id) return;
    for (const id of new Set([input.crm_opportunity, previous?.crm_opportunity])) {
      const deal = typeof id === 'string' && id
        ? await (ctx.api as HookApi | undefined)?.object('crm_opportunity').findOne({
          where: { id },
          fields: ['name', 'stage', 'status_change_approval_status', 'requested_status'],
        })
        : null;
      // `crm_opportunity.nameField` is `name` — never the record id (#1243).
      const name = typeof deal?.name === 'string' ? deal.name.trim() : '';
      const subject = name ? `Opportunity ${name}` : 'Opportunity';
      if (deal?.stage === 'closed_won' || deal?.stage === 'closed_lost') {
        // Two sentences, one per reader (#2338 item 15), as the deal's own
        // freeze does (item 12): the diagnostic keeps the stage's API value,
        // and the `userMessage` the console shows names it by its label. The
        // labels are written out because a lowered body cannot read the
        // object's metadata; `test/refusal-labels.test.ts` reads them off
        // `crm_opportunity`.
        const STAGE_LABELS: Record<string, string> = { closed_won: 'Closed Won', closed_lost: 'Closed Lost' };
        throw Object.assign(refuse(
          `${subject} is closed (${deal.stage}), so its line items can no longer be added, changed or removed.`,
          'RECORD_LOCKED',
          409,
          `${subject} is closed (${STAGE_LABELS[deal.stage]}), so its line items can no longer be added, changed or removed.`,
        ), { reason: deal.stage, params: { subject, name } });
      }
      const locked = deal?.status_change_approval_status === 'pending' && typeof deal.requested_status === 'string' && deal.requested_status !== '';
      if (locked) {
        throw Object.assign(refuse(`${subject} is locked while an approval is in progress, so its line items cannot be added, changed or removed until that approval is complete.`, 'RECORD_LOCKED', 409), { params: { subject, name } });
      }
    }
  },
};

const opportunityAmountRollup: Hook = {
  name: 'opportunity_amount_rollup',
  object: 'crm_opportunity_line_item',
  events: ['afterInsert', 'afterUpdate', 'afterDelete'],
  priority: 300,
  onError: 'abort',
  description: 'Recompute parent opportunity.amount from the sum of its line items.',
  handler: async (ctx: HookContext) => {
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    if (ctx.referentialCascadeDelete === true) return;
    const { input, previous } = ctx;
    const num = (v: unknown): number => (typeof v === 'number' ? v : 0);

    // Every parent opportunity touched by this change (old + new handles the
    // re-parenting case on update).
    const oppIds = new Set<string>();
    for (const v of [input?.crm_opportunity, previous?.crm_opportunity]) {
      if (typeof v === 'string' && v) oppIds.add(v);
    }
    if (oppIds.size === 0) return;

    for (const oppId of oppIds) {
      // Skip closed deals. A system line write (a seed, a flow's system write)
      // rolls up in a system context (no ctx.user), which BYPASSES the
      // opportunity freeze guard — so without this check,
      // editing a line item would silently rewrite a closed-won deal's recorded
      // amount. A closed deal's value is settled; leave it.
      const opp = await api.object('crm_opportunity').findOne({
        where: { id: oppId }, fields: ['id', 'stage'],
      });
      const stage = opp && typeof opp.stage === 'string' ? opp.stage : undefined;
      if (stage === 'closed_won' || stage === 'closed_lost') continue;

      const lines = await api.object('crm_opportunity_line_item').find({
        where: { crm_opportunity: oppId },
        fields: ['quantity', 'unit_price', 'discount'],
        top: 5000,
      });
      // No lines left → leave the existing amount as-is (see design note).
      if (!lines || lines.length === 0) continue;

      let sum = 0;
      for (const l of lines) sum += Math.round(num(l.quantity) * num(l.unit_price) * (1 - num(l.discount) / 100) * 100) / 100; // each line to the cent, as its stored Total (hotcrm#2952)
      sum = Math.round(sum * 100) / 100;
      if (sum > 0) {
        await api.object('crm_opportunity').update(
          { id: oppId, amount: sum },
          { where: { id: oppId } },
        );
      }
    }
  },
};

export default [opportunityLineItemPriceFill, opportunityLineItemPriceFillUpdate, opportunityLineItemNumbering, opportunityLineItemNumberingUpdate, opportunityLineItemProductTitle, opportunityAmountRollup, opportunityLineItemFreeze];

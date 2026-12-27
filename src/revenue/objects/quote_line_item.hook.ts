// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { BatchHookContext, Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../../sales/objects/_hook-api';
import {
  createLineItemNumbering, createLineItemNumberingOnUpdate, createLineItemPriceFill, createLineItemPriceFillOnUpdate, createLineItemProductTitle,
} from './_line-item-price-fill';

/**
 * Quote total rollup.
 *
 * Keeps a quote's `subtotal` in sync with the sum of its line items when one is
 * added, updated or deleted (the console surfaces these as the quote's "Line Items"
 * related list), and refuses a person's line on a quote that settled meanwhile.
 *
 * A line ADDED to a Draft quote is only checked here (hotcrm#3172), unless the
 * quote's roll-up is still empty. Its amount reaches
 * `subtotal` in the write the platform makes of its own roll-up of the lines
 * (`quote_workflow`, `quote.hook.ts`). Summing here as well read every line
 * again and updated the quote a second time, for each line of a new quote. The
 * check stays here: a refusal in a hook of the line rolls the line back, one in
 * a hook of the roll-up's write does not.
 *
 * Why this exists: `quote_generation` seeds the quote totals from the source
 * opportunity's amount at create time, but nothing kept them in step once a
 * rep edited the line items — the quote total and its itemization could drift.
 *
 *   subtotal = Σ line (quantity × unit_price × (1 − line_discount/100))
 * is all this hook writes. `discount_amount` / `total_price` are derived from
 * it IN THE SAME WRITE by `quote_workflow` (`quote.hook.ts`), the header's one
 * formula — which is also what keeps them in step when a person edits the
 * quote's own discount, tax or shipping (#2083).
 *
 * Design decisions mirror opportunity_line_item.hook:
 * - recompute from raw `quantity/unit_price/discount`, the factors of the
 *   line's stored `total_price` (`LINE_AMOUNT_EXPRESSION`, hotcrm#2952), not
 *   from that column: a line written before #2952 holds no `total_price` until
 *   `os migrate stored-expressions` fills it, and summing it would drop such a
 *   line from the quote. Same product, so on a quote with lines `subtotal`
 *   equals `line_items_total`, the platform roll-up beside it
 *   (`test/line-amount-rollup.test.ts`);
 * - leave totals untouched when there are NO lines (never zero a quote whose
 *   totals came from the opportunity);
 * - handles re-parenting (old + new quote).
 *
 * Two hooks since hotcrm#3175: `quote_total_rollup` runs once for all new lines
 * of a save, `quote_total_rollup_update` for each line changed or removed. Why
 * new lines are taken together is in `_line-item-price-fill.ts`.
 *
 * ## It rides the line's write, and takes a second look at the quote (#2503)
 *
 * It was `async: true` + `onError: 'log'`, "a derived convenience, never
 * blocks the line write", and it skipped an accepted or expired quote. Measured
 * on 18.5.0 before this branch (`objectstack dev`, REST, a rep on a Presented
 * quote at 19,000): five line inserts and the accept sent in the same tick
 * answered 201, 409 ×4 and 200 in two runs of four. The one line got past
 * the line freeze while the quote still read Presented, the
 * accept landed before this hook ran, and the hook then read Accepted and
 * skipped it through its own guard. The quote settled at 19,000 with lines
 * summing to 20,000, its contract was drafted at 19,000, and nothing was
 * logged. No lock and no error were involved, so making it blocking alone
 * would not have helped: the skip was the hole.
 *
 * Now the hook is blocking with `onError: 'abort'`, the #2493 precedent for
 * `opportunity_amount_rollup`. On 18.5.0 an abort in a blocking after* hook
 * rolls back the row and every `ctx.api` write the chain made, inside the
 * write door's unit of work (default datasource, transactional driver). And it
 * looks at the quote again AFTER the row is in: when a person's line write
 * finds its quote settled (Accepted, Rejected or Expired), it refuses with the
 * line freeze's own sentence, so the line is rolled back and the settled totals
 * keep equalling the lines. The line freeze below (`quote_line_item_freeze`) stays the
 * one place that decides what a settled quote's lines may do; this is the same refusal
 * read at the later moment, which is the moment the race was lost. Its words
 * are held to the freeze's by `test/quote-line-rollup-race.test.ts`.
 *
 * Boundaries, recorded:
 * - A system write (a seed, an import, a backfill) carries no user, as the
 *   freeze's boundary does, and is still left alone on an Accepted or Expired
 *   quote: the seeds put lines on accepted quotes.
 * - An update is judged by what it changes, with the freeze's own key list, so
 *   the `line_number` back-fill and a `product_title` rename still pass.
 * - A cascade child delete (`ctx.referentialCascadeDelete`) is skipped: the
 *   quote it would recompute is the row being deleted.
 * - The write is the caller's, not system context: `ctx.api` carries the person,
 *   so `quote_workflow` judges the subtotal write too. That second check reads
 *   the quote's prior row inside the rollup's own update. A line added to a
 *   Draft quote makes no such write (#3172): this hook's look at the quote is
 *   then the one check after the row is in. A Draft's usual path leads to
 *   In Review or Expired, not to an acceptance.
 */
/**
 * Line-item price fill — one implementation shared with the opportunity line
 * item; see `_line-item-price-fill.ts` for the behaviour and the sandbox caveat.
 */
const quoteLineItemPriceFill: Hook = createLineItemPriceFill(
  'crm_quote_line_item',
  'quote_line_item_price_fill',
);
const quoteLineItemPriceFillUpdate: Hook = createLineItemPriceFillOnUpdate(
  'crm_quote_line_item',
  'quote_line_item_price_fill_update',
);

/** `line_number` assigner — see `_line-item-price-fill.ts` (#1828). */
const quoteLineItemNumbering: Hook = createLineItemNumbering(
  'crm_quote_line_item',
  'quote_line_item_line_number',
);
const quoteLineItemNumberingUpdate: Hook = createLineItemNumberingOnUpdate(
  'crm_quote_line_item',
  'quote_line_item_line_number_update',
);

/** `product_title` on an update (the price fill writes a new line's), the line's `nameField`; see `_line-item-price-fill.ts` (#2086). */
const quoteLineItemProductTitle: Hook = createLineItemProductTitle(
  'crm_quote_line_item',
  'quote_line_item_product_title',
);

/**
 * A settled quote's LINES are frozen with it (#2060 item 1, B-09): new ones by
 * this hook, once a save, the rest by the next one.
 *
 * Measured on 17.7.0 before this branch: a rep added a line to an accepted
 * quote (200), `quote_total_rollup` rightly left the settled totals alone,
 * and the quote's lines stopped summing to them. The doc promises the
 * opposite (`content/docs/(product)/sales/quotes.mdx`, "the quote is frozen").
 *
 * The boundary of the quote's own freeze (`quote_workflow`), not a second one:
 * USER writes only (a seed or import carries no user and is let through, as
 * there), and an update is judged by what it CHANGES, as a quote is — `id`
 * addresses the row, `updated_at` / `updated_by` are the engine's stamps (measured on every
 * user update), and `line_number` is the read-only platform ordinal, which
 * the 4.0.0 one-time back-fill touches with `{ line_number: null }` on every
 * unnumbered line, settled quotes included. Both parents are judged, so a
 * line moves neither onto a settled quote nor off one.
 *
 * A user's DELETE of one line is refused too (#2088, ruling C of #2078),
 * and only a hand delete. Deleting the quote, or the account it cascades
 * from, deletes its lines AS THE DELETING USER (measured: each line's
 * `beforeDelete` sees that user), so refusing every line delete would make
 * every settled quote with lines undeletable, against #720. The engine's
 * cascade child delete carries the platform's declared marker
 * `referentialCascadeDelete` (objectstack#23221, 18.0.0-next.2), at any
 * depth, and a hand delete never does: that delete is let through. ⛔ Read
 * nothing else to tell them apart (#1165). Measured on 18.0.0-next.3 before
 * this leg: a rep's REST `DELETE` of an accepted quote's line answered 200.
 */
const quoteLineItemFreeze: Hook = {
  name: 'quote_line_item_freeze',
  object: 'crm_quote_line_item',
  events: ['beforeInsert'],
  batch: true,
  priority: 200,
  description: 'Refuse a user adding a line to a settled quote.',
  // Three reasons, one a status, so that the message names it.
  refusals: {
    RECORD_LOCKED: {
      message: 'Quote {{quote}} is Accepted, so its line items can no longer be added, changed or removed.',
      status: 409,
      params: ['quote'],
      reasons: {
        line_accepted: { message: 'Quote {{quote}} is Accepted, so its line items can no longer be added, changed or removed.' },
        line_rejected: { message: 'Quote {{quote}} is Rejected, so its line items can no longer be added, changed or removed. Revise it back to Draft to change them.' },
        line_expired: { message: 'Quote {{quote}} is Expired, so its line items can no longer be added, changed or removed.' },
      },
    },
  },
  handler: async (ctx: BatchHookContext<'crm_quote_line_item', 'beforeInsert'>) => {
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
    // The settled statuses by the labels the user sees (#2338 item 16);
    // `test/refusal-labels.test.ts` reads every copy off `crm_quote`.
    const STATUS_LABELS: Record<string, string> = { accepted: 'Accepted', rejected: 'Rejected', expired: 'Expired' };
    const api = ctx.api as HookApi | undefined;
    if (!api || !ctx.user?.id) return;
    const quoteIds = [...new Set(ctx.records.map((record) => (record.input as Record<string, unknown>).crm_quote))]
      .filter((id): id is string => typeof id === 'string' && id !== '');
    if (quoteIds.length === 0) return;
    const quotes = await api.object('crm_quote').find({
      where: { id: { $in: quoteIds } }, fields: ['id', 'name', 'status'], top: quoteIds.length,
    });
    for (const id of quoteIds) {
      const q = quotes.find((quote) => quote.id === id);
      if (q?.status === 'accepted' || q?.status === 'rejected' || q?.status === 'expired') {
        // Two sentences, one per reader (#2338 item 16), as the quote's own
        // freeze and the closed deal's line freeze (item 15) do. A
        // rejected quote's lines are revised once it is back at Draft. The
        // quote is named as its title names it, by its name (#2369 row 10).
        const what = `Quote ${String(q.name)} is`;
        const rest = 'so its line items can no longer be added, changed or removed.';
        const revise = q.status === 'rejected' ? ' Revise it back to Draft to change them.' : '';
        throw Object.assign(refuse(
          `${what} ${q.status}, ${rest}${revise}`,
          'RECORD_LOCKED',
          409,
          `${what} ${STATUS_LABELS[q.status]}, ${rest}${revise}`,
        ), { reason: q.status === 'rejected' ? 'line_rejected' : q.status === 'expired' ? 'line_expired' : 'line_accepted', params: { quote: String(q.name) } });
      }
    }
  },
};

/** The freeze of a line changed, moved or removed: the note is above. */
const quoteLineItemFreezeUpdate: Hook = {
  name: 'quote_line_item_freeze_update',
  object: 'crm_quote_line_item',
  events: ['beforeUpdate', 'beforeDelete'],
  priority: 200,
  description: 'Refuse a user changing, moving or removing a line of a settled quote.',
  // Three reasons, one a status, so that the message names it.
  refusals: {
    RECORD_LOCKED: {
      message: 'Quote {{quote}} is Accepted, so its line items can no longer be added, changed or removed.',
      status: 409,
      params: ['quote'],
      reasons: {
        line_accepted: { message: 'Quote {{quote}} is Accepted, so its line items can no longer be added, changed or removed.' },
        line_rejected: { message: 'Quote {{quote}} is Rejected, so its line items can no longer be added, changed or removed. Revise it back to Draft to change them.' },
        line_expired: { message: 'Quote {{quote}} is Expired, so its line items can no longer be added, changed or removed.' },
      },
    },
  },
  handler: async (ctx: HookContext) => {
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
    // The settled statuses by the labels the user sees (#2338 item 16);
    // `test/refusal-labels.test.ts` reads every copy off `crm_quote`.
    const STATUS_LABELS: Record<string, string> = { accepted: 'Accepted', rejected: 'Rejected', expired: 'Expired' };
    const { event, input, previous } = ctx;
    // `product_title` (#2086) is a name, not a figure, and hooks are its only
    // writers: the engine holds a caller's readonly value back from this hook.
    // A delete removes the line, so it is a change unless the cascade issued
    // it; its quote is the pre-image's `crm_quote`.
    const changed = event === 'beforeDelete'
      ? ctx.referentialCascadeDelete !== true
      : Object.keys(input).some((k) => !['id', 'updated_at', 'updated_by', 'line_number', 'product_title'].includes(k) && input[k] !== previous?.[k]);
    for (const id of new Set([input.crm_quote, previous?.crm_quote])) {
      const q = changed && ctx.user?.id && typeof id === 'string' && id
        ? await (ctx.api as HookApi | undefined)?.object('crm_quote').findOne({ where: { id }, fields: ['name', 'status'] })
        : null;
      if (q?.status === 'accepted' || q?.status === 'rejected' || q?.status === 'expired') {
        // Two sentences, one per reader (#2338 item 16), as the quote's own
        // freeze and the closed deal's line freeze (item 15) do. A
        // rejected quote's lines are revised once it is back at Draft. The
        // quote is named as its title names it, by its name (#2369 row 10).
        const what = `Quote ${String(q.name)} is`;
        const rest = 'so its line items can no longer be added, changed or removed.';
        const revise = q.status === 'rejected' ? ' Revise it back to Draft to change them.' : '';
        throw Object.assign(refuse(
          `${what} ${q.status}, ${rest}${revise}`,
          'RECORD_LOCKED',
          409,
          `${what} ${STATUS_LABELS[q.status]}, ${rest}${revise}`,
        ), { reason: q.status === 'rejected' ? 'line_rejected' : q.status === 'expired' ? 'line_expired' : 'line_accepted', params: { quote: String(q.name) } });
      }
    }
  },
};

const quoteTotalRollup: Hook = {
  name: 'quote_total_rollup',
  object: 'crm_quote_line_item',
  events: ['afterInsert'],
  // Once for all new lines of a save, which may belong to several quotes (hotcrm#3175).
  batch: true,
  priority: 300,
  // Blocking, and `abort` (the default) on purpose (#2503): see the header.
  onError: 'abort',
  description: 'Refuse a person\'s new lines on a quote settled meanwhile; recompute the quote subtotal where the platform\'s roll-up does not bring it, off a Draft.',
  // The line freeze's sentences, as `quote_line_item_freeze` declares them.
  refusals: {
    RECORD_LOCKED: {
      message: 'Quote {{quote}} is Accepted, so its line items can no longer be added, changed or removed.',
      status: 409,
      params: ['quote'],
      reasons: {
        rejected: { message: 'Quote {{quote}} is Rejected, so its line items can no longer be added, changed or removed. Revise it back to Draft to change them.' },
        expired: { message: 'Quote {{quote}} is Expired, so its line items can no longer be added, changed or removed.' },
      },
    },
  },
  handler: async (ctx: BatchHookContext<'crm_quote_line_item', 'afterInsert'>) => {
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
    // The settled statuses by the labels the user sees, as the line
    // freeze above writes them; `test/refusal-labels.test.ts` reads every copy
    // off `crm_quote`.
    const STATUS_LABELS: Record<string, string> = { accepted: 'Accepted', rejected: 'Rejected', expired: 'Expired' };
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const num = (v: unknown): number => (typeof v === 'number' ? v : 0);
    const quoteIds = [...new Set(ctx.records.map((record) => (record.input as Record<string, unknown>).crm_quote))]
      .filter((id): id is string => typeof id === 'string' && id !== '');
    if (quoteIds.length === 0) return;

    const quotes = await api.object('crm_quote').find({
      where: { id: { $in: quoteIds } }, fields: ['id', 'name', 'status', 'line_items_total'], top: quoteIds.length,
    });
    for (const quoteId of quoteIds) {
      const quote = quotes.find((q) => q.id === quoteId);
      if (!quote) continue;
      const status = typeof quote.status === 'string' ? quote.status : undefined;
      if (status === 'accepted' || status === 'rejected' || status === 'expired') {
        // A person's line on a quote that settled after the freeze let it in
        // (#2503): the freeze's sentence, read now. The abort rolls the lines back.
        if (ctx.user?.id) {
          const what = `Quote ${String(quote.name)} is`;
          const rest = 'so its line items can no longer be added, changed or removed.';
          const revise = status === 'rejected' ? ' Revise it back to Draft to change them.' : '';
          throw Object.assign(refuse(
            `${what} ${status}, ${rest}${revise}`,
            'RECORD_LOCKED',
            409,
            `${what} ${STATUS_LABELS[status]}, ${rest}${revise}`,
          ), { reason: status === 'accepted' ? undefined : status, params: { quote: String(quote.name) } });
        }
        // A system write leaves settled totals alone; a Rejected quote is
        // revised back to Draft, so its subtotal still follows its lines.
        if (status !== 'rejected') continue;
      }

      // A line added to a Draft quote reaches the header with the platform's
      // own roll-up (hotcrm#3172): see the header.
      if (status === 'draft' && typeof quote.line_items_total === 'number') continue;

      const lines = await api.object('crm_quote_line_item').find({
        where: { crm_quote: quoteId },
        fields: ['quantity', 'unit_price', 'discount'],
        top: 5000,
      });
      // No lines left → leave the flow-seeded totals as-is (see design note).
      if (!lines || lines.length === 0) continue;

      let subtotal = 0;
      for (const l of lines) subtotal += Math.round(num(l.quantity) * num(l.unit_price) * (1 - num(l.discount) / 100) * 100) / 100; // each line to the cent, as its stored Total (hotcrm#2952)
      subtotal = Math.round(subtotal * 100) / 100;

      await api.object('crm_quote').update({ id: quoteId, subtotal }, { where: { id: quoteId } });
    }
  },
};

/** The same for a line changed or removed, one line at a time. */
const quoteTotalRollupUpdate: Hook = {
  name: 'quote_total_rollup_update',
  object: 'crm_quote_line_item',
  events: ['afterUpdate', 'afterDelete'],
  priority: 300,
  // Blocking, and `abort` (the default) on purpose (#2503): see the header.
  onError: 'abort',
  description: 'Recompute the parent quote subtotal when a line changes or goes; refuse a person\'s change on a quote settled meanwhile.',
  // The line freeze's sentences, as `quote_line_item_freeze` declares them.
  refusals: {
    RECORD_LOCKED: {
      message: 'Quote {{quote}} is Accepted, so its line items can no longer be added, changed or removed.',
      status: 409,
      params: ['quote'],
      reasons: {
        rejected: { message: 'Quote {{quote}} is Rejected, so its line items can no longer be added, changed or removed. Revise it back to Draft to change them.' },
        expired: { message: 'Quote {{quote}} is Expired, so its line items can no longer be added, changed or removed.' },
      },
    },
  },
  handler: async (ctx: HookContext) => {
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
    // The settled statuses by the labels the user sees, as the line
    // freeze above writes them; `test/refusal-labels.test.ts` reads every copy
    // off `crm_quote`.
    const STATUS_LABELS: Record<string, string> = { accepted: 'Accepted', rejected: 'Rejected', expired: 'Expired' };
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    // The quote is going too: nothing to recompute (#2493's skip).
    if (ctx.referentialCascadeDelete === true) return;
    const { event, input, previous } = ctx;
    const num = (v: unknown): number => (typeof v === 'number' ? v : 0);
    // What the line freeze calls a change: an update by the keys it changes,
    // less the row address, the engine's stamps and the two hook-written names.
    const changed = event !== 'afterUpdate'
      || Object.keys(input ?? {}).some((k) => !['id', 'updated_at', 'updated_by', 'line_number', 'product_title'].includes(k) && input[k] !== previous?.[k]);

    const quoteIds = new Set<string>();
    for (const v of [input?.crm_quote, previous?.crm_quote]) {
      if (typeof v === 'string' && v) quoteIds.add(v);
    }
    if (quoteIds.size === 0) return;

    for (const quoteId of quoteIds) {
      const quote = await api.object('crm_quote').findOne({
        where: { id: quoteId },
        fields: ['id', 'name', 'status'],
      });
      if (!quote) continue;
      const status = typeof quote.status === 'string' ? quote.status : undefined;
      if (status === 'accepted' || status === 'rejected' || status === 'expired') {
        // A person's line on a quote that settled after the freeze let it in
        // (#2503): the freeze's sentence, read now. The abort rolls the line back.
        if (ctx.user?.id && changed) {
          const what = `Quote ${String(quote.name)} is`;
          const rest = 'so its line items can no longer be added, changed or removed.';
          const revise = status === 'rejected' ? ' Revise it back to Draft to change them.' : '';
          throw Object.assign(refuse(
            `${what} ${status}, ${rest}${revise}`,
            'RECORD_LOCKED',
            409,
            `${what} ${STATUS_LABELS[status]}, ${rest}${revise}`,
          ), { reason: status === 'accepted' ? undefined : status, params: { quote: String(quote.name) } });
        }
        // A system write leaves settled totals alone; a Rejected quote is
        // revised back to Draft, so its subtotal still follows its lines.
        if (status !== 'rejected') continue;
      }

      const lines = await api.object('crm_quote_line_item').find({
        where: { crm_quote: quoteId },
        fields: ['quantity', 'unit_price', 'discount'],
        top: 5000,
      });
      // No lines left → leave the flow-seeded totals as-is (see design note).
      if (!lines || lines.length === 0) continue;

      let subtotal = 0;
      for (const l of lines) subtotal += Math.round(num(l.quantity) * num(l.unit_price) * (1 - num(l.discount) / 100) * 100) / 100; // each line to the cent, as its stored Total (hotcrm#2952)
      subtotal = Math.round(subtotal * 100) / 100;

      await api.object('crm_quote').update({ id: quoteId, subtotal }, { where: { id: quoteId } });
    }
  },
};

export default [
  quoteLineItemPriceFill, quoteLineItemPriceFillUpdate, quoteLineItemNumbering, quoteLineItemNumberingUpdate, quoteLineItemProductTitle,
  quoteLineItemFreeze, quoteLineItemFreezeUpdate, quoteTotalRollup, quoteTotalRollupUpdate,
];

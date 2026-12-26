// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api';

/**
 * Sales order hooks (REQ-0010, hotcrm#2555): the order and its lines.
 *
 * - `sales_order_workflow` — the lines of an order past Draft cannot change,
 *   nor can its header amount (Subtotal, Discount %, Tax, Shipping; #2826):
 *   Confirmed goes back to Draft first, Completed and Cancelled are final. On
 *   an order with lines a person's Subtotal must be the lines' sum. The
 *   header's `discount_amount` / `total_price` follow their inputs, the quote
 *   header's one formula (`quote_workflow`, #2083). A person never deletes a
 *   Confirmed or Completed order, administrators included (#2862).
 * - `sales_order_line_fill` — a line that names a product takes its name and
 *   list price, and a blank Sales Price defaults to it on create. A line with
 *   no product must say what it sells and what it costs.
 * - `sales_order_line_number` — `line_number`, as on the quote line (#1828).
 * - `sales_order_total_rollup` — the order's `subtotal` is the sum of its
 *   lines, written inside the line's write, and the lock is read again after
 *   the row is in (the quote's #2503 race).
 * - `sales_order_account_approval` — no new order while the account is
 *   Pending or Rejected in account approval (hotcrm#2981).
 * - `sales_order_approval_status` — an order with no contract is confirmed
 *   through its approval, and a person's new order is a Draft (hotcrm#3090).
 *
 * The shapes are the quote's (`src/revenue/objects/quote.hook.ts`,
 * `quote_line_item.hook.ts`, `_line-item-price-fill.ts`), restated here
 * because an app-package file may not import from a module directory
 * (AGENTS.md *Project Architecture* rule 2), and a lowered body has no module
 * scope anyway: every helper a handler uses is declared inside it.
 */

const salesOrderWorkflow: Hook = {
  name: 'sales_order_workflow',
  // One lock, the order's and its lines', in one place (the `quote_workflow`
  // shape, #2060). `test/package-ownership.test.ts` reads every name.
  object: ['crm_sales_order', 'crm_sales_order_line'],
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  // Before the line fill (100, 105, 110), so the caller's own payload is what
  // the lock judges.
  priority: 90,
  description: "Lock an order's lines and header amount once it leaves Draft, keep a Confirmed or Completed order from being deleted by hand; derive the header totals.",
  refusals: {
    RECORD_LOCKED: {
      message: 'Order {{order}} is Confirmed, so its lines can no longer be added, changed or removed. Click Back to Draft to change them.',
      status: 409,
      params: ['order'],
      reasons: {
        completed: { message: 'Order {{order}} is Completed, so its lines can no longer be added, changed or removed.' },
        cancelled: { message: 'Order {{order}} is Cancelled, so its lines can no longer be added, changed or removed.' },
        // While it waits for its approval (hotcrm#3090).
        in_approval: { message: 'Order {{order}} is In Approval, so its lines can no longer be added, changed or removed. Recall its approval to change them.' },
        // The header amount (#2826): Subtotal, Discount %, Tax, Shipping.
        amount_confirmed: { message: 'Order {{order}} is Confirmed, so its amount can no longer be changed. Click Back to Draft first.' },
        amount_completed: { message: 'Order {{order}} is Completed, so its amount can no longer be changed.' },
        amount_cancelled: { message: 'Order {{order}} is Cancelled, so its amount can no longer be changed.' },
        amount_in_approval: { message: 'Order {{order}} is In Approval, so its amount can no longer be changed. Recall its approval first.' },
        // A person's delete of the order itself (#2862).
        delete_confirmed: { message: 'Order {{order}} is Confirmed, so it cannot be deleted. Click Back to Draft or Cancel Order first.' },
        delete_completed: { message: 'Order {{order}} is Completed, so it cannot be deleted: a completed order stays on record.' },
        delete_in_approval: { message: 'Order {{order}} is In Approval, so it cannot be deleted. Recall its approval first.' },
      },
    },
    VALIDATION_FAILED: {
      message: "Order {{order}} has lines, so its Subtotal is the sum of its lines and cannot be typed. Change the lines instead.",
      status: 400,
      params: ['order'],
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
    // The locked statuses by the labels the user sees (`crm_sales_order.status`).
    const STATUS_LABELS: Record<string, string> = { in_approval: 'In Approval', confirmed: 'Confirmed', completed: 'Completed', cancelled: 'Cancelled' };
    const { event, input, previous } = ctx;

    // ─── The lines of an order past Draft are locked ────────────────────
    //
    // USER writes only: a seed or an import carries no user and is let
    // through, as the quote's freeze is. An update is judged by what it
    // CHANGES, less the row address, the engine's stamps and the read-only
    // ordinal. A hand delete of one line is refused too; the engine's cascade
    // delete (the order or its account going) carries
    // `referentialCascadeDelete` and is let through. Both orders are judged,
    // so a line moves neither onto a locked order nor off one.
    if (ctx.object === 'crm_sales_order_line') {
      const changed = event === 'beforeDelete'
        ? ctx.referentialCascadeDelete !== true
        : Object.keys(input).some((k) => !['id', 'updated_at', 'updated_by', 'line_number'].includes(k) && input[k] !== previous?.[k]);
      for (const id of new Set([input.crm_sales_order, previous?.crm_sales_order])) {
        const order = changed && ctx.user?.id && typeof id === 'string' && id
          ? await (ctx.api as HookApi | undefined)?.object('crm_sales_order').findOne({ where: { id }, fields: ['name', 'status'] })
          : null;
        const status = typeof order?.status === 'string' ? order.status : '';
        if (STATUS_LABELS[status]) {
          const what = `Order ${String(order?.name)} is`;
          const rest = 'so its lines can no longer be added, changed or removed.';
          const back = status === 'confirmed' ? ' Click Back to Draft to change them.' : (status === 'in_approval' ? ' Recall its approval to change them.' : '');
          throw Object.assign(refuse(
            `${what} ${status}, ${rest}${back}`,
            'RECORD_LOCKED',
            409,
            `${what} ${STATUS_LABELS[status]}, ${rest}${back}`,
          ), { reason: status === 'confirmed' ? undefined : status, params: { order: String(order?.name) } });
        }
      }
      return;
    }

    // ─── A Confirmed or Completed order is not deleted by hand (#2862) ──
    //
    // Maintainer ruling on hotcrm#2862 (option A): no person deletes a
    // Confirmed or Completed order, administrators included. The lines and
    // amount are locked past Draft (#2826), and a delete would take the
    // order's amount off the account's Unpaid and Uninvoiced and a framework
    // contract's quota with no status change. A Confirmed order goes back to
    // Draft or is cancelled first; a Completed one stays on record. Draft and
    // Cancelled orders are deleted as before. The #2761 form
    // (`expense_report_rules`): a write with no person on it is not judged,
    // and neither is the engine's cascade from the account (#2078), which
    // carries `referentialCascadeDelete`.
    if (event === 'beforeDelete') {
      const person = Boolean(ctx.user?.id) && !ctx.session?.isSystem;
      const was = typeof previous?.status === 'string' ? previous.status : '';
      if (person && ctx.referentialCascadeDelete !== true && (was === 'confirmed' || was === 'completed' || was === 'in_approval')) {
        const name = String(previous?.name ?? '');
        const REST: Record<string, string> = {
          confirmed: 'so it cannot be deleted. Click Back to Draft or Cancel Order first.',
          completed: 'so it cannot be deleted: a completed order stays on record.',
          // Its approval holds it (hotcrm#3090).
          in_approval: 'so it cannot be deleted. Recall its approval first.',
        };
        const rest = REST[was];
        throw Object.assign(refuse(
          `Order ${name} is ${was}, ${rest}`,
          'RECORD_LOCKED',
          409,
          `Order ${name} is ${STATUS_LABELS[was]}, ${rest}`,
        ), { reason: `delete_${was}`, params: { order: name } });
      }
      return;
    }

    // ─── The header amount of an order past Draft is locked (#2826) ─────
    //
    // The order is the one source of its amount (#2803): the order contract,
    // the payment plan and the framework quota all read its Total Price, so
    // once it is Confirmed its inputs lock together with its lines. The same
    // exemption as the line lock: USER writes only, so a seed, an import and
    // `sales_order_total_rollup` under a system write pass. An update is
    // judged by what it CHANGES against the stored row, so a form that sends
    // the unchanged figures back passes, and by the status the order WAS in:
    // a write that moves a Confirmed order back to Draft and changes its
    // amount in one go is refused, the amount changes in the next write.
    //
    // ⚠️ A hook, not `readonlyWhen`: on 18.6.0 a TRUE `readonlyWhen` strips
    // every caller's write, `isSystem` included, and strips it in silence,
    // so a system write (a seed, an import) could no longer set a confirmed
    // order's figures.
    if (event === 'beforeUpdate' && previous && ctx.user?.id) {
      const same = (a: unknown, b: unknown): boolean => (a == null && b == null) || a === b;
      const edited = ['subtotal', 'discount', 'tax', 'shipping_handling'].filter((k) => k in input && !same(input[k], previous[k]));
      const was = typeof previous.status === 'string' ? previous.status : '';
      const name = String(previous.name ?? input.name ?? '');
      if (edited.length > 0 && STATUS_LABELS[was]) {
        const what = `Order ${name} is`;
        const rest = 'so its amount can no longer be changed.';
        const back = was === 'confirmed' ? ' Click Back to Draft first.' : (was === 'in_approval' ? ' Recall its approval first.' : '');
        const REASONS: Record<string, string> = {
          in_approval: 'amount_in_approval', confirmed: 'amount_confirmed', completed: 'amount_completed', cancelled: 'amount_cancelled',
        };
        throw Object.assign(refuse(
          `${what} ${was}, ${rest}${back}`,
          'RECORD_LOCKED',
          409,
          `${what} ${STATUS_LABELS[was]}, ${rest}${back}`,
        ), { reason: REASONS[was], params: { order: name } });
      }

      // On an order with lines, Subtotal IS the lines' sum: a person's
      // Subtotal that differs from it is refused (not overridden, so the
      // person is told why the number they typed did not stick). The
      // rollup's own write carries the sum and passes; an order with no
      // lines keeps the Subtotal typed on it. The sum is the rollup's.
      const orderId = previous.id ?? input.id;
      if (edited.includes('subtotal') && typeof orderId === 'string' && orderId) {
        const api = ctx.api as HookApi | undefined;
        const lines = api
          ? await api.object('crm_sales_order_line').find({
            where: { crm_sales_order: orderId }, fields: ['quantity', 'unit_price', 'discount'], top: 5000,
          })
          : [];
        if ((lines ?? []).length > 0) {
          const num = (v: unknown): number => (typeof v === 'number' ? v : 0);
          let sum = 0;
          for (const l of lines ?? []) sum += Math.round(num(l.quantity) * num(l.unit_price) * (1 - num(l.discount) / 100) * 100) / 100; // each line to the cent, as its stored Total (hotcrm#2952)
          sum = Math.round(sum * 100) / 100;
          if (typeof input.subtotal !== 'number' || Math.abs(input.subtotal - sum) >= 0.005) {
            throw Object.assign(refuse(
              `Order ${name} has lines, so its Subtotal is the sum of its lines and cannot be typed. Change the lines instead.`,
              'VALIDATION_FAILED',
              400,
            ), { params: { order: name } });
          }
        }
      }
    }

    // ─── The header totals follow their inputs ──────────────────────────
    //
    //   discount_amount = subtotal × discount%
    //   total_price     = subtotal − discount_amount + tax + shipping_handling
    //
    // On a create carrying a subtotal, and on an update that carries a pricing
    // input: a person's edit while the order is Draft, a system write, or
    // `sales_order_total_rollup`'s subtotal. The header's figures always
    // agree with each other. Both outputs are `readonly`, and
    // the engine keeps a read-only key a before-hook wrote (#2110). Not on the
    // predicate path, which hands every row one payload (D3, `forecast.hook.ts`).
    if (event === 'beforeInsert' || (event === 'beforeUpdate' && previous && ctx.dispatch?.mode !== 'per-row'
      && ['subtotal', 'discount', 'tax', 'shipping_handling'].some((k) => k in input))) {
      const now = (k: string): number => {
        const v = k in input ? input[k] : previous?.[k];
        return typeof v === 'number' ? v : 0;
      };
      const subtotal = 'subtotal' in input ? input.subtotal : previous?.subtotal;
      if (typeof subtotal === 'number') {
        const discountAmount = Math.round(subtotal * (now('discount') / 100) * 100) / 100;
        input.discount_amount = discountAmount;
        input.total_price = Math.round((subtotal - discountAmount + now('tax') + now('shipping_handling')) * 100) / 100;
      }
    }
  },
};

/**
 * A line that names a product takes the product's name and list price.
 *
 * Only a write that names a product reprices it, so a line keeps what it was
 * ordered at when the catalogue changes later. The product's name becomes the
 * title unless the same write typed one. A blank Sales Price defaults to the
 * list price on create, and a negotiated one is never overwritten.
 *
 * The product is read in a `try`: with the quote-and-product module disabled
 * `crm_product` answers 404, the picker is empty and the line is typed by
 * hand (the card's accepted limit). Then a line that still has no price is
 * refused with a sentence saying what to type, before the NOT NULL column
 * would refuse it with the database's words.
 */
const salesOrderLineFill: Hook = {
  name: 'sales_order_line_fill',
  object: 'crm_sales_order_line',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 100,
  description: "Fill a line's title and list price from its product; a line with no price says what to type.",
  refusals: {
    VALIDATION_FAILED: {
      message: 'Enter a Sales Price for this line, or choose a product to take its list price.',
      status: 400,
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
    const { event, input } = ctx;
    const api = ctx.api as HookApi | undefined;
    const productId = typeof input.crm_product === 'string' && input.crm_product ? input.crm_product : '';
    if (api && productId) {
      let product: Record<string, unknown> | null = null;
      try {
        product = await api.object('crm_product').findOne({ where: { id: productId }, fields: ['id', 'name', 'list_price'] });
      } catch {
        product = null;
      }
      const typedTitle = typeof input.product_title === 'string' && input.product_title.trim() !== '';
      const name = product && typeof product.name === 'string' ? product.name.trim() : '';
      if (name && !typedTitle) input.product_title = name;
      if (product && typeof product.list_price === 'number') {
        input.list_price = product.list_price;
        if (event === 'beforeInsert' && input.unit_price == null) input.unit_price = product.list_price;
      }
    }
    if (event === 'beforeInsert' && input.unit_price == null) {
      throw refuse('Enter a Sales Price for this line, or choose a product to take its list price.', 'VALIDATION_FAILED', 400);
    }
  },
};

/**
 * `line_number` — `max under the order + 1` on insert, and on an update of a
 * row that still has none. An existing ordinal is never renumbered. The
 * quote line's assigner (`createLineItemNumbering`, #1828), restated for the
 * order: `runAs: 'system'` elevates the sibling read and nothing else.
 */
const salesOrderLineNumber: Hook = {
  name: 'sales_order_line_number',
  object: 'crm_sales_order_line',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 110,
  runAs: 'system',
  description: 'Assign line_number = (max under the order) + 1.',
  handler: async (ctx: HookContext) => {
    const { event, input } = ctx;
    const prev = ctx.previous;
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    if (!ctx.user?.id && typeof input.line_number === 'number') return;
    // D3: a predicate update has ONE payload for every row (forecast.hook.ts).
    if (event === 'beforeUpdate' && (ctx.dispatch?.mode === 'per-row' || typeof prev?.line_number === 'number')) return;
    const orderId = input.crm_sales_order ?? prev?.crm_sales_order;
    if (typeof orderId !== 'string' || !orderId) return;
    const siblings = await api.object('crm_sales_order_line').find({
      where: { crm_sales_order: orderId }, fields: ['line_number'], top: 5000,
    });
    let max = 0;
    for (const s of siblings) {
      if (typeof s.line_number === 'number' && s.line_number > max) max = s.line_number;
    }
    // A batch insert runs every row's beforeInsert before storing any row.
    const offset = event === 'beforeInsert' && ctx.dispatch?.mode === 'per-row' ? ctx.dispatch.index : 0;
    input.line_number = max + 1 + offset;
  },
};

/**
 * The order's `subtotal` is the sum of its lines:
 *
 *   subtotal = Σ line (quantity × unit_price × (1 − line_discount/100))
 *
 * from the raw columns, not the `subtotal` formula, so it does not depend on
 * formula hydration in the sandbox. `sales_order_workflow` derives the rest of
 * the header in the same write.
 *
 * Blocking with `onError: 'abort'` (the #2503 precedent): an abort rolls back
 * the line and every write the chain made. After the row is in, it reads the
 * order again, and a person's line on an order that left Draft meanwhile is
 * refused with the lock's own sentence, so the line rolls back and a person
 * cannot move a confirmed order's lines away from its total. A system edit to
 * a settled order's lines leaves its Subtotal as it was (below), so that
 * Subtotal can differ from the sum of the lines by a cent; the gap closes at
 * the next line change after the order is back in Draft.
 *
 * A system write on a Confirmed, Completed or Cancelled order leaves its
 * totals alone, as the quote rollup does on a settled quote (hotcrm#2960,
 * maintainer ruling 2026-12-10): an upgrade's re-save of every line
 * (`os migrate stored-expressions`) does not move a settled order's Subtotal
 * by the cent its lines' rounding would. The seed writes those orders' header
 * figures itself. An order back in Draft follows its lines again on the next
 * line write. A Draft order left with no lines reads 0: the lines are what it
 * sums. An order that never had a line keeps the subtotal typed on it, since
 * no line write reaches it. A cascade delete is skipped: the order is the row
 * being deleted.
 */
const salesOrderTotalRollup: Hook = {
  name: 'sales_order_total_rollup',
  object: 'crm_sales_order_line',
  events: ['afterInsert', 'afterUpdate', 'afterDelete'],
  priority: 300,
  onError: 'abort',
  description: "Recompute the order subtotal from its lines, in the line write; refuse a person's line on an order locked meanwhile.",
  refusals: {
    RECORD_LOCKED: {
      message: 'Order {{order}} is Confirmed, so its lines can no longer be added, changed or removed. Click Back to Draft to change them.',
      status: 409,
      params: ['order'],
      reasons: {
        completed: { message: 'Order {{order}} is Completed, so its lines can no longer be added, changed or removed.' },
        cancelled: { message: 'Order {{order}} is Cancelled, so its lines can no longer be added, changed or removed.' },
        // While it waits for its approval (hotcrm#3090).
        in_approval: { message: 'Order {{order}} is In Approval, so its lines can no longer be added, changed or removed. Recall its approval to change them.' },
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
    const STATUS_LABELS: Record<string, string> = { in_approval: 'In Approval', confirmed: 'Confirmed', completed: 'Completed', cancelled: 'Cancelled' };
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    if (ctx.referentialCascadeDelete === true) return;
    const { event, input, previous } = ctx;
    const num = (v: unknown): number => (typeof v === 'number' ? v : 0);
    const changed = event !== 'afterUpdate'
      || Object.keys(input ?? {}).some((k) => !['id', 'updated_at', 'updated_by', 'line_number', 'product_title', 'list_price'].includes(k) && input[k] !== previous?.[k]);
    if (!changed) return;

    const orderIds = new Set<string>();
    for (const v of [input?.crm_sales_order, previous?.crm_sales_order]) {
      if (typeof v === 'string' && v) orderIds.add(v);
    }

    for (const orderId of orderIds) {
      const order = await api.object('crm_sales_order').findOne({
        where: { id: orderId },
        fields: ['id', 'name', 'status', 'subtotal'],
      });
      if (!order) continue;
      const status = typeof order.status === 'string' ? order.status : '';
      if (STATUS_LABELS[status] && ctx.user?.id) {
        const what = `Order ${String(order.name)} is`;
        const rest = 'so its lines can no longer be added, changed or removed.';
        const back = status === 'confirmed' ? ' Click Back to Draft to change them.' : (status === 'in_approval' ? ' Recall its approval to change them.' : '');
        throw Object.assign(refuse(
          `${what} ${status}, ${rest}${back}`,
          'RECORD_LOCKED',
          409,
          `${what} ${STATUS_LABELS[status]}, ${rest}${back}`,
        ), { reason: status === 'confirmed' ? undefined : status, params: { order: String(order.name) } });
      }
      // A system write leaves a settled order's totals alone (hotcrm#2960).
      if (STATUS_LABELS[status]) continue;

      const lines = await api.object('crm_sales_order_line').find({
        where: { crm_sales_order: orderId },
        fields: ['quantity', 'unit_price', 'discount'],
        top: 5000,
      });
      let subtotal = 0;
      for (const l of lines ?? []) subtotal += Math.round(num(l.quantity) * num(l.unit_price) * (1 - num(l.discount) / 100) * 100) / 100; // each line to the cent, as its stored Total (hotcrm#2952)
      subtotal = Math.round(subtotal * 100) / 100;
      if (order.subtotal === subtotal) continue;

      await api.object('crm_sales_order').update({ id: orderId, subtotal }, { where: { id: orderId } });
    }
  },
};

/**
 * Which contract a person may link an order to (hotcrm#2917, rules settled by
 * the maintainer on 2026-12-02): only an Activated framework agreement
 * (`contract_form: 'framework'`) of the order's own account.
 *
 * - An order contract is drafted and linked by Draft Contract alone, and an
 *   Other contract takes no orders. A contract not yet Activated may still
 *   change its amount and term, so a quota against it means nothing; an
 *   Activated one moves only to Expired or Terminated, never back to Draft
 *   (the contract's state machine), so what an order is linked to stays real.
 * - Judged ONLY when a person changes the order's Contract: a create naming
 *   one, or an update setting another one. A save that leaves it as it was is
 *   not judged, so an order whose contract has since expired, or one linked
 *   before this rule, still edits (existing links are not frozen, AGENTS.md
 *   rule 7). Clearing Contract is always allowed.
 * - A write with no person on it is not judged: the seed, a system-identity
 *   import, and every flow that runs as the system — Draft Contract's elevated
 *   half (`sales_order_draft_contract_write`) linking the order to the Draft
 *   order contract it has just drafted, which this rule would otherwise block.
 *   The person signal is the delete guard's above (#2761 form).
 * - An order date outside the contract's term only warns
 *   (`contract_term_order_date` on the object), as does the quota.
 *
 * The account half of the rule is `contract_same_account` on the object
 * (#2728), an invariant that also holds when the order's account changes and
 * names Contract as the field to correct; this hook judges the form and the
 * status, so a contract of another account is refused there, in its words.
 *
 * The picker offers the same contracts (`crm_contract.lookupFilters`); a
 * picker narrows the choice only, and this is the save's own check, for the
 * API, an import and a form left open while the contract changed.
 *
 * The contract is read with the person's own access: one they cannot read is
 * refused like an ineligible one, as the picker would not have offered it.
 */
const salesOrderContractLink: Hook = {
  name: 'sales_order_contract_link',
  object: 'crm_sales_order',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 95,
  description: 'Let a person link an order only to an Activated framework agreement of its own account.',
  refusals: {
    VALIDATION_FAILED: {
      message: 'Contract {{contract}} cannot be linked to this order. Only an Activated framework agreement of the same account can be selected: choose another, or clear Contract.',
      status: 400,
      params: ['contract'],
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
    const { event, input, previous } = ctx;
    const person = Boolean(ctx.user?.id) && !ctx.session?.isSystem;
    if (!person || !('crm_contract' in input)) return;
    const next = typeof input.crm_contract === 'string' ? input.crm_contract : '';
    // Clearing is always allowed; an unchanged value is not judged.
    if (!next) return;
    if (event === 'beforeUpdate' && previous && previous.crm_contract === next) return;

    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const contract = await api.object('crm_contract').findOne({
      where: { id: next }, fields: ['id', 'contract_number', 'name', 'contract_form', 'status'],
    });
    if (contract && contract.contract_form === 'framework' && contract.status === 'activated') return;

    const label = contract && typeof contract.contract_number === 'string' && contract.contract_number
      ? contract.contract_number
      : String(contract?.name ?? next);
    throw Object.assign(refuse(
      `Contract ${label} cannot be linked to this order. Only an Activated framework agreement of the same account can be selected: choose another, or clear Contract.`,
      'VALIDATION_FAILED',
      400,
    ), { params: { contract: label } });
  },
};

/**
 * The account-approval gate on a NEW order (hotcrm#2981, REQ-0003 acceptance
 * 6, the maintainer-approved spec on hotcrm#2978).
 *
 * While the order's account is **Pending** or **Rejected** in account
 * approval, a new order is refused. The spec blocks the steps that create an
 * obligation or money (accepting a quote, an order, a contract, a delivery
 * project) and not the follow-up steps (leads, opportunities, quotes,
 * activities, presales and internal projects, invoices, payments). It
 * intentionally loosens REQ-0003 step 5's original 「审批通过后客户正式生效，可关联商机、项目」.
 * The same gate, one copy per object because a lowered body cannot import,
 * sits on the quote's acceptance (`quote_account_approval`,
 * `src/revenue/objects/quote.hook.ts`), the contract
 * (`contract_account_approval`, `./contract.hook.ts`) and the delivery
 * project (`project_account_approval`, `src/psa/objects/project.hook.ts`);
 * `test/account-approval-deal-gate.test.ts` drives every door on the booted app.
 *
 *  - **`beforeInsert` only: a transition gate, not an invariant** (AGENTS.md
 *    metadata semantics rule 7, the 2026-09-16 settlement-only ruling's
 *    construct, `opportunity_account_capability`). An existing order of a
 *    pending account keeps being edited, confirmed and collected.
 *  - **Empty and Approved pass.** An account created before the column, or by
 *    Convert Lead (#2285), carries no `approval_status` and was never sent for
 *    approval; only the two verdicts the approval wrote refuse. There is no
 *    switch: an install that gives the column an `approved` default turns the
 *    approval, and so this gate, off.
 *  - **System writes are NOT exempt.** A control that engages only for a
 *    signed-in writer is not a control: an import or a flow run as the system
 *    would open the order anyway.
 *  - **`runAs: 'system'`, and the refusal names no account.** The account's
 *    approval is the account's fact, not a privilege of whoever names it, so
 *    it is read elevated, pinned to the record's organization (rule 10); a
 *    caller who could not read the account would otherwise have been let
 *    through on a filtered `null`. What elevation reads does not leak back:
 *    the sentence says "this account" and states only the verdict, as
 *    `opportunity_account_capability` does (#2014 option B).
 *  - An account that cannot be found lets the write through (the engine's
 *    reference check owns that); a read that THROWS is not caught, because a
 *    broken read is not evidence that the account is approved.
 *
 * ⚠️ BOUNDARY, recorded rather than hidden: an update that re-points an
 * existing order onto a pending account is not refused, the settlement-only
 * gate's boundary for the same reason (the spec blocks creation only).
 *
 * Priority 80 runs it ahead of `sales_order_workflow` (90): a refused write
 * does not first pay for the totals.
 */
const salesOrderAccountApproval: Hook = {
  name: 'sales_order_account_approval',
  object: 'crm_sales_order',
  events: ['beforeInsert'],
  priority: 80,
  runAs: 'system',
  description: 'Refuse a NEW order while its account is Pending or Rejected in account approval.',
  refusals: {
    VALIDATION_FAILED: {
      message: 'This account has not passed account approval yet, so an order cannot be created for it. Ask the approver to decide it in the approval inbox, then try again.',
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
    // ⛔ "this account", never a number, a name or an id — see the note above.
    if (account?.approval_status === 'pending') {
      throw refuse(
        'This account has not passed account approval yet, so an order cannot be created for it. Ask the approver to decide it in the approval inbox, then try again.',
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

/**
 * An order with no contract is confirmed through its approval (hotcrm#3090,
 * Contracts 9 of #3084; the contract-approval plan the maintainer agreed on
 * 2026-12-24).
 *
 * **Which orders.** An order that names no contract — neither an order
 * contract nor a framework agreement — once this write is applied. An order
 * under a contract is confirmed as before; how IT is approved is hotcrm#3091
 * (the seam: `needsApproval` below is the one place that decides it).
 *
 * **A person's moves**, through the API as on the buttons:
 *
 *   - Draft → In Approval: the submission (Confirm Order on an order that
 *     needs approval). It stamps Submitted By, which the approval reads
 *     (`../flows/sales-order-approval.flow.ts`). An order under a contract
 *     is not submitted (403 `contract`).
 *   - Draft → Confirmed: only an order that needs no approval, or one whose
 *     Total Price is not higher than its Approved Amount (approved before,
 *     sent back to Draft and changed). Otherwise 403 `approval`.
 *   - Out of In Approval: never by hand (403 `in_approval`). The approval
 *     writes Confirmed when it is approved and Draft on a rejection or a
 *     recall, as the platform, and those writes carry no person.
 *
 * **A new order is a Draft.** A person's create in any other status is
 * refused (403 `insert`), administrators included (the card: 「手工创建只能是
 * 草稿，API 也不能直接建成已确认」). A write with no person on it — the seed, a
 * system-identity import, a flow — is not judged.
 *
 * Runs after `sales_order_workflow` (90), so the Total Price it compares is
 * the one this write leaves: the workflow derives it in the same write.
 */
const salesOrderApprovalStatus: Hook = {
  name: 'sales_order_approval_status',
  object: 'crm_sales_order',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 92,
  description: 'Confirm an order with no contract only through its approval, stamp who submitted it, and make every new order a Draft.',
  refusals: {
    FORBIDDEN: {
      message: 'Order {{order}} has no contract, so it is confirmed through approval: click Confirm Order to submit it.',
      status: 403,
      params: ['order'],
      reasons: {
        insert: { message: 'A new order starts as a Draft. Confirm it when it is ready.' },
        in_approval: { message: 'Order {{order}} is In Approval: its approval confirms it or sends it back to Draft. To change it now, recall its approval.' },
        contract: { message: 'Order {{order}} is under a contract, so it is not submitted for approval: click Confirm Order.' },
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
    function blank(v: unknown): boolean {
      return v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
    }
    const input = (ctx.input ?? {}) as Record<string, unknown>;
    const prev = (ctx.previous ?? {}) as Record<string, unknown>;
    const userId = ctx.user?.id ? String(ctx.user.id) : '';
    const person = userId !== '' && !ctx.session?.isSystem;
    if (!person) return;
    const asked = 'status' in input && !blank(input.status) ? String(input.status) : '';
    const name = String(('name' in input ? input.name : prev.name) ?? '');

    if (ctx.event === 'beforeInsert') {
      if (asked !== '' && asked !== 'draft') {
        throw Object.assign(refuse(
          'A new order starts as a Draft. Confirm it when it is ready.',
          'FORBIDDEN',
          403,
        ), { reason: 'insert', params: { order: name } });
      }
      return;
    }

    const was = typeof prev.status === 'string' && prev.status !== '' ? prev.status : 'draft';
    if (asked === '' || asked === was) return;

    // ── The seam for hotcrm#3091: which orders are approved on Confirm.
    // Today: the order names no contract once this write is applied.
    const contract = 'crm_contract' in input ? input.crm_contract : prev.crm_contract;
    const needsApproval = blank(contract);

    if (was === 'in_approval') {
      throw Object.assign(refuse(
        `Order ${name} is In Approval: its approval confirms it or sends it back to Draft. To change it now, recall its approval.`,
        'FORBIDDEN',
        403,
      ), { reason: 'in_approval', params: { order: name } });
    }

    if (was === 'draft' && asked === 'in_approval') {
      if (!needsApproval) {
        throw Object.assign(refuse(
          `Order ${name} is under a contract, so it is not submitted for approval: click Confirm Order.`,
          'FORBIDDEN',
          403,
        ), { reason: 'contract', params: { order: name } });
      }
      input.submitted_by = userId;
      return;
    }

    if (was === 'draft' && asked === 'confirmed' && needsApproval) {
      // Approved before, sent back to Draft and changed: not higher than
      // what was approved confirms directly.
      const total = 'total_price' in input ? input.total_price : prev.total_price;
      const approved = prev.approved_amount;
      const covered = !blank(approved) && Number(blank(total) ? 0 : total) <= Number(approved);
      if (!covered) {
        throw Object.assign(refuse(
          `Order ${name} has no contract, so it is confirmed through approval: click Confirm Order to submit it.`,
          'FORBIDDEN',
          403,
        ), { params: { order: name } });
      }
    }
  },
};

export default [salesOrderWorkflow, salesOrderLineFill, salesOrderLineNumber, salesOrderTotalRollup, salesOrderContractLink, salesOrderAccountApproval, salesOrderApprovalStatus];

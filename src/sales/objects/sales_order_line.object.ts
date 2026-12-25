// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { F, P } from '@objectstack/spec';
import { LINE_AMOUNT_EXPRESSION } from './_line-amount';

/**
 * Sales Order Line (REQ-0010, hotcrm#2555).
 *
 * One line of an order, with the ten fields of the quote line
 * (`src/revenue/objects/quote_line_item.object.ts`), so a later step copies an
 * accepted quote's lines onto an order one to one (B2).
 *
 * Two differences from the quote line, both because the order lives in the app
 * package and the product catalogue does not:
 *
 * - **The product is optional, and the title is typed when there is none.**
 *   With the quote-and-product module disabled the product picker is empty
 *   (an accepted limit of the card, like the task's case lookup), so a line is
 *   named and priced by hand. With a product, `sales_order_line_fill` writes
 *   its name and list price unless the same write typed a title.
 * - **A line takes the product's own list price, not a price book's** (the
 *   card's second accepted limit): price books belong to the quote module.
 */
export const SalesOrderLine = ObjectSchema.create({
  name: 'crm_sales_order_line',
  label: 'Order Line',
  pluralLabel: 'Order Lines',
  icon: 'package',
  color: 'green',
  description: 'A single line on an order',

  // Record access derives from the order (ADR-0055), as a quote line's does
  // from its quote: reads are filtered to lines whose order the caller can
  // read, and a write needs edit on the order.
  sharingModel: 'controlled_by_parent',

  // No New on the lines of an order past Draft: `sales_order_workflow` refuses
  // that write, so the button would only lead to the refusal. A related list's
  // create toolbar evaluates this against the HOST record, the order. A row's
  // Edit and Delete (#3162) read the line itself, so they judge the same lock
  // through `order_status`. Pinned in `test/sales-order.test.ts`.
  userActions: {
    create: {
      visibleWhen: P`!has(record.status) || record.status == "draft"`,
    },
    edit: {
      visibleWhen: P`!(has(record.order_status) && (record.order_status == "confirmed" || record.order_status == "completed" || record.order_status == "cancelled"))`,
    },
    delete: {
      visibleWhen: P`!(has(record.order_status) && (record.order_status == "confirmed" || record.order_status == "completed" || record.order_status == "cancelled"))`,
    },
  },
  nameField: 'product_title',
  searchableFields: ['product_title', 'description'],
  // The phone card of a line follows this list (objectstack#37891, from
  // 19.0.0-next.3): the first money field is the bottom-right amount, the next
  // three are the subtitle, each number under its field label. So the line
  // total leads, then quantity × sales price and the discount that turn one
  // into the other (hotcrm#2828). It is also the record header's strip (the
  // first four are hoisted out of the body, leaving `list_price` in
  // `pricing` and the product in `basic`). The wide Order Lines table is
  // `relatedListColumns` below, which this list does not touch.
  highlightFields: ['total_price', 'quantity', 'unit_price', 'discount'],

  // The quote line's two-group split (#1453).
  fieldGroups: [
    { key: 'basic',   label: 'Line', icon: 'package' },
    { key: 'pricing', label: 'Pricing', icon: 'dollar-sign' },
  ],

  fields: {
    // The order's lines go with it (the quote line's #727 reasoning).
    crm_sales_order: Field.masterDetail('crm_sales_order', {
      label: 'Order',
      group: 'basic',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'cascade',
      // The lines panel on an order. The title, not the product, leads: a
      // line typed by hand has no product.
      relatedListColumns: ['line_number', 'product_title', 'quantity', 'unit_price', 'discount', 'total_price'],
    }),

    // Optional (see the header). `restrict`, as the quote line's required
    // lookup resolves to: a product that was ordered is not deleted under its
    // order history.
    crm_product: Field.lookup('crm_product', {
      label: 'Product',
      group: 'basic',
      deleteBehavior: 'restrict',
    }),

    // The line's title: the product's name, written by `sales_order_line_fill`
    // when the write names a product and types no title, and typed otherwise.
    product_title: Field.text({
      label: 'Product Title',
      group: 'basic',
      maxLength: 300,
      description: "What this line sells. Filled from the product when one is chosen; type it when there is none.",
    }),

    description: Field.text({
      label: 'Description',
      group: 'basic',
      maxLength: 500,
    }),

    // A count of units, so a whole number (#2370 row 8).
    quantity: Field.number({
      label: 'Quantity',
      group: 'pricing',
      required: true,
      storage: { notNull: true },
      scale: 0,
      min: 0,
      defaultValue: 1,
      trackHistory: true,
    }),

    // Written from the product by `sales_order_line_fill`; never typed.
    list_price: Field.currency({
      label: 'List Price',
      group: 'pricing',
      readonly: true,
      description: "The product's list price when it was put on this line.",
    }),

    // A NOT NULL column the server fills from the product when left blank, ⛔
    // not `required` (#2060 item 7b: a required field makes the form demand
    // what the server would fill). With no product it must be typed, and
    // `sales_order_line_fill` says so.
    unit_price: Field.currency({
      label: 'Sales Price',
      group: 'pricing',
      storage: { notNull: true },
      trackHistory: true,
    }),

    discount: Field.percent({
      label: 'Discount %',
      group: 'pricing',
      scale: 2,
      min: 0,
      max: 100,
      defaultValue: 0,
      trackHistory: true,
    }),

    // The line's amount, STORED (hotcrm#2952): the engine computes
    // `LINE_AMOUNT_EXPRESSION` on every insert and update, the same expression
    // the quote and opportunity lines store. A line carries no tax (#2069), so
    // this is the whole line; the `subtotal` formula that repeated the same
    // expression is gone, so no second copy can disagree with it. The order
    // declares no roll-up over it: objectstack#39800's ruling names the quote
    // and the opportunity only, and `sales_order_total_rollup` keeps the
    // order's own Subtotal.
    total_price: Field.currency({
      label: 'Total',
      group: 'pricing',
      readonly: true,
      description: 'Quantity × sales price, less the line discount. Computed when the line is saved.',
      expression: LINE_AMOUNT_EXPRESSION,
    }),

    line_number: Field.number({
      label: 'Line #',
      group: 'basic',
      scale: 0,
      readonly: true,
    }),

    // Read by `userActions` alone: a row's Edit and Delete judge the line, and
    // the lock follows its order. Stored nowhere. Null for a reader who cannot
    // read the order, which leaves both on the menu for the server to judge.
    order_status: Field.formula({
      label: 'Order Status',
      group: 'basic',
      hidden: true,
      returnType: 'text',
      expression: F`record.crm_sales_order.status`,
    }),
  },

  indexes: [
    { fields: ['crm_sales_order'] },
    { fields: ['crm_product'] },
  ],

  // Predicates below are TOTAL (AGENTS.md).
  validations: [
    {
      name: 'unit_price_positive',
      type: 'script',
      severity: 'error',
      message: 'Sales price cannot be negative',
      condition: P`has(record.unit_price) && record.unit_price != null && record.unit_price < 0`,
    },
    {
      name: 'product_or_title',
      type: 'script',
      severity: 'error',
      message: 'Choose a product or type a Product Title',
      condition: P`(!has(record.crm_product) || isBlank(record.crm_product)) && (!has(record.product_title) || isBlank(record.product_title))`,
    },
  ],
});

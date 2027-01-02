// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { P, cel } from '@objectstack/spec';
import { sellerCompanyField, sellerIsCompany } from './_seller-company';

/**
 * Sales Order (REQ-0010, hotcrm#2555).
 *
 * What the customer bought this time: the spine of a deal, where the contract
 * is optional (`docs/architecture/sales-order-plan.md`). The header mirrors the
 * quote's (`src/revenue/objects/quote.object.ts`) so a later step can copy an
 * accepted quote onto it field for field (B2), plus what only an order has: an
 * optional framework contract, the customer's PO number, an external reference
 * for an ERP import, and how far it has shipped.
 *
 * It lives in the app package, beside the contract, for the reason the
 * contract moved here (`module-split-plan.md` item 11): the quote module will
 * write to it and Order to Cash will cite it, and modules do not depend on each
 * other. Fields those modules add (the source quote, invoiced and received)
 * arrive as their extensions and leave with them.
 *
 * ⛔ No currency field: multi-currency is deferred (REQ-0012). Amounts are in
 * the tenant currency, as on the quote.
 *
 * The behaviour lives in `sales_order.hook.ts`: the header totals follow the
 * lines, and the lines and the header amount of an order past Draft cannot
 * change (#2826).
 */
/**
 * The three amounts the framework-contract quota rule compares (hotcrm#2807),
 * in CEL, each a double and 0 when unset.
 *
 *   - `NOW`: this order's total after the write.
 *   - `BEFORE`: this order's total before the write, when it was already
 *     linked to the same contract; 0 on a create or a newly linked order.
 *     Whether the write raises the order's share is judged against it.
 *   - `BEFORE_COUNTED`: the part of `BEFORE` the contract's Order Amount
 *     already holds — `BEFORE` when the order was confirmed or completed,
 *     else 0 (hotcrm#2806).
 *   - `ORDERED`: the contract's Order Amount (confirmed and completed orders)
 *     as stored before this write (the roll-up is recomputed after it), so
 *     the amount with this order is `ORDERED - BEFORE_COUNTED + NOW`.
 *
 * `record.crm_contract.id` names the contract through the reference: a
 * predicate that reads through a reference may not also read it as a value.
 */
const QUOTA_NOW = 'has(record.total_price) && record.total_price != null ? double(record.total_price) : 0.0';
const QUOTA_LINKED_BEFORE = 'previous != null && has(previous.crm_contract) && previous.crm_contract == record.crm_contract.id';
const QUOTA_BEFORE =
  `${QUOTA_LINKED_BEFORE} && has(previous.total_price) && previous.total_price != null ? double(previous.total_price) : 0.0`;
const QUOTA_COUNTED_NOW = 'has(record.status) && (record.status == "confirmed" || record.status == "completed")';
const QUOTA_COUNTED_BEFORE = 'previous != null && has(previous.status) && (previous.status == "confirmed" || previous.status == "completed")';
const QUOTA_BEFORE_COUNTED =
  `${QUOTA_LINKED_BEFORE} && ${QUOTA_COUNTED_BEFORE} && has(previous.total_price) && previous.total_price != null`
  + ' ? double(previous.total_price) : 0.0';
const QUOTA_ORDERED =
  'has(record.crm_contract.order_amount) && record.crm_contract.order_amount != null'
  + ' ? double(record.crm_contract.order_amount) : 0.0';
const QUOTA_CEILING =
  'has(record.crm_contract.contract_value) && record.crm_contract.contract_value != null'
  + ' ? double(record.crm_contract.contract_value) : 0.0';
/**
 * The order takes a framework contract over its value: the contract is a
 * framework contract, this write adds to what the order counts against it (a
 * newly linked order, a higher total, or an order confirmed under it), and the
 * contract's ordered amount with this order then totals more than the
 * contract value. A write that leaves the order's share as it was, or lowers
 * it, is never judged, so an order already over is not frozen (AGENTS.md
 * rule 7) and lowering it is always allowed.
 *
 * The contract's Order Amount counts confirmed and completed orders only
 * (hotcrm#2806, the maintainer's ruling of 2026-11-27), so the projection is
 * `ORDERED - BEFORE_COUNTED + NOW`: this order's total is added whatever its
 * status, so a Draft that would take the contract over still warns, and what
 * it already counted (only when it was confirmed or completed under the same
 * contract) is taken out first. A Cancelled order adds nothing and is never
 * judged.
 *
 * A framework agreement whose Contract Value is 0 has no ceiling (hotcrm#3089):
 * the total is not agreed yet and is added later through Change, so no order
 * under it is over and none warns.
 */
const QUOTA_EXCEEDED = {
  // Composed from the strings above: `P` quotes an interpolated string as a CEL
  // string literal, so a predicate built from parts is spelled as the
  // expression object it compiles to (the shape `_option-labels.ts` builds).
  dialect: 'cel' as const,
  source: `has(record.crm_contract.contract_form) && record.crm_contract.contract_form == "framework"
  && !(has(record.status) && record.status == "cancelled")
  && ((${QUOTA_NOW}) > (${QUOTA_BEFORE}) || ((${QUOTA_COUNTED_NOW}) && !(${QUOTA_COUNTED_BEFORE}) && (${QUOTA_LINKED_BEFORE})))
  && (${QUOTA_CEILING}) > 0.0
  && (${QUOTA_ORDERED}) - (${QUOTA_BEFORE_COUNTED}) + (${QUOTA_NOW}) > (${QUOTA_CEILING})`,
};

export const SalesOrder = ObjectSchema.create({
  name: 'crm_sales_order',
  label: 'Order',
  pluralLabel: 'Orders',
  icon: 'shopping-cart',
  color: 'green',
  // The record header draws one button (#2720 item 3): the step the order's
  // status moves on by. Each is offered on its own status only, so the header
  // shows one of them at a time; every other action is in ⋯. Confirm Order
  // is one of two actions by whether the order needs approval (hotcrm#3090).
  actionLayout: { record: { pinned: ['confirm_sales_order', 'submit_sales_order_approval', 'complete_sales_order'] } },
  description: 'What a customer ordered, its lines and totals, and how far it has shipped',

  // ADR-0090 D1/D7: OWD is an authored decision. Master-detail child of
  // crm_account, like the quote and the contract: whoever reaches the account
  // reaches its orders, and the lines derive one level further.
  sharingModel: 'controlled_by_parent',
  // Whose order it is, in a group of companies (hotcrm#3067): the company of
  // the document the order is made from, never of the customer the group
  // shares. The quote module puts the Source Quote before both
  // (`src/revenue/extensions/sales-order-quote.extension.ts`).
  owningCompany: { inheritFrom: ['crm_contract', 'crm_opportunity'] },
  // Change Owner is offered (#2697), against the `controlled_by_parent` default
  // of off: an order has a real owner, the rep who runs it.
  userActions: { transfer: true },
  // The record title is the name, as on the quote (#2369 row 10); the number
  // leads the highlight strip and is searchable.
  nameField: 'name',
  searchableFields: ['name', 'order_number', 'customer_po_number'],
  // Approval Reason (hotcrm#3091) sits after the status, so an approver
  // reads why the order is waiting; it is empty on an order never submitted.
  highlightFields: ['order_number', 'crm_account', 'status', 'approval_reason', 'total_price', 'order_date', 'fulfillment_status'],

  fieldGroups: [
    { key: 'basic',    label: 'Order Information', icon: 'info' },
    { key: 'pricing',  label: 'Pricing',           icon: 'dollar-sign' },
    { key: 'delivery', label: 'Delivery',          icon: 'truck' },
    { key: 'address',  label: 'Addresses',         icon: 'map-pin', collapse: 'collapsed' },
    { key: 'system',   label: 'System',            icon: 'database', collapse: 'collapsed' },
  ],

  // The record page's tabs, in order (hotcrm#2742); the note is in
  // `account.object.ts`. The order's payment plans, invoices and payments
  // (o2c) and its projects (psa) are placed by those modules.
  relatedLists: [
    { list: 'crm_sales_order_line', columns: ['line_number', 'product_title', 'quantity', 'unit_price', 'discount', 'total_price'] },
    'crm_contract',
    'sys_attachment',
    'sys_approval_request',
    'sys_activity',
  ],

  fields: {
    // Platform ownership anchor — canonical note in `account.object.ts` (#548).
    owner_id: Field.lookup('sys_user', {
      label: 'Order Owner',
      group: 'basic',
      system: true,
      readonly: false,
      trackHistory: true,
    }),

    order_number: Field.autonumber({
      label: 'Order Number',
      group: 'basic',
      format: 'SO-{0000}',
    }),

    name: Field.text({
      label: 'Order Name',
      group: 'basic',
      required: true,
      storage: { notNull: true },
      searchable: true,
      maxLength: 255,
    }),

    // The master the OWD derives from. The panel on the account page lists
    // these columns (#944 mechanism).
    crm_account: Field.masterDetail('crm_account', {
      label: 'Account',
      group: 'basic',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'cascade',
    }),

    crm_contact: Field.lookup('crm_contact', {
      label: 'Contact',
      group: 'basic',
      dependsOn: ['crm_account'],
    }),

    crm_opportunity: Field.lookup('crm_opportunity', {
      label: 'Opportunity',
      group: 'basic',
      dependsOn: ['crm_account'],
    }),

    status: Field.select({
      label: 'Status',
      group: 'basic',
      // `kind`: the record path draws Completed as the order's successful end
      // and Cancelled as its unsuccessful one (#2366 row 10).
      options: [
        { label: 'Draft', value: 'draft', color: '#999999', default: true, kind: 'open' },
        // Waiting for its approval (hotcrm#3090): an order with no contract
        // is confirmed by `sales_order_approval`, not by a person.
        { label: 'In Approval', value: 'in_approval', color: '#F59E0B', kind: 'open' },
        { label: 'Confirmed', value: 'confirmed', color: '#4169E1', kind: 'open' },
        { label: 'Completed', value: 'completed', color: '#00AA00', kind: 'won' },
        { label: 'Cancelled', value: 'cancelled', color: '#666666', kind: 'lost' },
      ],
      required: true,
      storage: { notNull: true },
      trackHistory: true,
      // A person moves the order only through its actions (hotcrm#2716):
      // Confirm, Complete, Cancel Order and Back to Draft
      // (`../actions/sales_order.actions.ts`); an order with no contract is
      // confirmed by its approval (`sales_order_approval_status`, hotcrm#3090). `uiReadonly` keeps Status off
      // every console editing surface — the form, the record path, the
      // highlight chip, grid inline edit and the Order Board drag — while the
      // actions, the API and an import still write it, judged by
      // `sales_order_status_progression` (objectstack#36806). A console
      // create leaves it out of its payload, so the server fills it:
      // `defaultValue` is the spec's ask for a required `uiReadonly` field
      // (without one a console create fails), and it names the Draft option.
      defaultValue: 'draft',
      uiReadonly: true,
    }),

    // Who submitted the order for approval (hotcrm#3090), stamped on the
    // save that submits it. Level 1 is their direct manager when they hold
    // the Sales Manager position themselves, and nobody approves their own
    // order. Kept after the decision.
    submitted_by: Field.lookup('sys_user', {
      label: 'Submitted By',
      group: 'basic',
      readonly: true,
    }),

    // The Total Price the order's last approval approved (hotcrm#3090),
    // written by `sales_order_approval` when it confirms the order. An order
    // sent back to Draft and changed confirms directly while its Total Price
    // is not higher than this; higher, it is approved again.
    approved_amount: Field.currency({
      label: 'Approved Amount',
      group: 'pricing',
      readonly: true,
      description: 'The Total Price the order\'s last approval approved. Back in Draft, the order is confirmed again without approval while its Total Price is not higher.',
    }),

    // Why the order went to approval (hotcrm#3091), stamped on the save that
    // submits it, so the approver reads it on the order. One or more: an
    // order under a framework agreement can be both deeply discounted and
    // over 500,000. `discount_unknown` is the card's 「没有标准价，无法判断折扣」.
    approval_reason: Field.select({
      label: 'Approval Reason',
      group: 'basic',
      multiple: true,
      readonly: true,
      options: [
        { label: 'No contract', value: 'no_contract' },
        { label: 'Discount over 30%', value: 'discount_over' },
        { label: 'No standard price, the discount cannot be judged', value: 'discount_unknown' },
        { label: 'Over 500,000', value: 'large_amount' },
        { label: 'Over the framework agreement\'s quota', value: 'over_quota' },
        { label: 'Framework agreement with no agreed total', value: 'no_ceiling' },
      ],
      description: 'Why the order needs approval. Written when it is submitted.',
    }),

    // Why the order was cancelled (hotcrm#3278), asked by Cancel Order and
    // required on the move to Cancelled (`cancel_reason_required` below). An
    // order cancelled before it has none and needs none. `uiReadonly`: the
    // button, the API and an import write it, nobody types it on the form.
    // `sales_order_workflow` takes it from the save that cancels alone, and
    // keeps it afterwards.
    cancel_reason: Field.textarea({
      label: 'Cancellation Reason',
      group: 'basic',
      maxLength: 2000,
      trackHistory: true,
      uiReadonly: true,
      visibleWhen: P`has(record.status) && record.status == "cancelled"`,
      description: 'Why the order is cancelled. It stays on the order.',
    }),

    // The amount the order's approval decides on (hotcrm#3091), stamped on
    // the save that submits it: the Total Price, or, for an order that takes
    // its framework agreement over its quota, what the agreement's orders
    // total with this one. Over 500,000 adds the Sales Director
    // (`sales_order_approval`).
    approval_amount: Field.currency({
      label: 'Approval Amount',
      group: 'pricing',
      readonly: true,
      description: 'The amount the approval decides on: the Total Price, or, over a framework agreement\'s quota, the agreement\'s orders in total with this one. Written when the order is submitted.',
    }),

    order_date: Field.date({
      label: 'Order Date',
      group: 'basic',
      // With the year, as the quote's dates (#2370 row 9).
      format: 'short',
      required: true,
      storage: { notNull: true },
      // A runtime default the form reads as the server's to fill (#2060 item 7).
      defaultValue: cel`today()`,
    }),

    // An order placed under a framework contract. Optional: most orders have
    // none (the plan's premise). `set_null` keeps the order when its contract
    // is deleted. The panel on the contract page lists these columns.
    //
    // The picker offers only an Activated framework agreement (`framework`)
    // of the order's account (hotcrm#2917): `dependsOn` scopes it to the
    // account, `lookupFilters` to the form and the status. An order contract
    // is linked by Draft Contract alone. The picker narrows the choice only;
    // the save's check is `sales_order_contract_link` (`sales_order.hook.ts`).
    crm_contract: Field.lookup('crm_contract', {
      label: 'Contract',
      group: 'basic',
      dependsOn: ['crm_account'],
      lookupFilters: [
        { field: 'contract_form', operator: 'eq', value: 'framework' },
        { field: 'status', operator: 'eq', value: 'activated' },
      ],
      // No "Create new" in the picker: a contract created there is a Draft,
      // which the order may not take.
      allowCreate: false,
    }),

    // The company that sells (hotcrm#3066), which the order's invoice requests
    // and invoices take. Shown in a group of companies only
    // (`_seller-company.ts`). Locked for people past Draft with the order's
    // amount and lines, in `sales_order_workflow`, not `readonlyWhen`: the note
    // on Subtotal below.
    seller_company: sellerCompanyField('basic'),

    customer_po_number: Field.text({
      label: 'Customer PO Number',
      group: 'basic',
      maxLength: 120,
      description: "The number on the customer's own purchase order, as they will quote it.",
    }),

    description: Field.markdown({
      label: 'Description',
      group: 'basic',
    }),

    // ─── Pricing: the quote header's figures and one formula ────────────
    // `discount_amount` / `total_price` are derived and `readonly` (#2110 on
    // the quote); their one writer is `sales_order_workflow`, in the write that
    // changes an input. `subtotal` is the lines' sum (`sales_order_total_rollup`);
    // on an order with no lines it is the rep's own number, so it is not
    // `readonly`. A person's Subtotal on an order WITH lines that differs from
    // their sum is refused by `sales_order_workflow` (#2826), and Subtotal,
    // Discount %, Tax and Shipping lock once the order leaves Draft, there too.
    // Not `readonlyWhen`: on 18.6.0 that strips system writes as well, and
    // whether an order has lines is not a field of the order.
    subtotal: Field.currency({
      label: 'Subtotal',
      group: 'pricing',
      description: 'The sum of the order\'s lines. Typed only on an order with no lines. Locked once the order is confirmed, as are the discount, tax and shipping.',
    }),

    discount: Field.percent({
      label: 'Discount %',
      group: 'pricing',
      scale: 2,
      min: 0,
      max: 100,
    }),

    discount_amount: Field.currency({
      label: 'Discount Amount',
      group: 'pricing',
      readonly: true,
    }),

    tax: Field.currency({
      label: 'Tax',
      group: 'pricing',
    }),

    shipping_handling: Field.currency({
      label: 'Shipping & Handling',
      group: 'pricing',
    }),

    total_price: Field.currency({
      label: 'Total Price',
      group: 'pricing',
      readonly: true,
    }),

    payment_terms: Field.select({
      label: 'Payment Terms',
      group: 'pricing',
      // The list shared with Quote and Contract (#490) —
      // `src/sales/picklists/payment_terms.picklist.ts`.
      picklist: 'payment_terms',
    }),

    // ─── Delivery: typed or imported, read by people ────────────────────
    // Nothing in HotCRM acts on these two (the card: "for reading only"):
    // there is no stock, no delivery note and no per-line shipped quantity.
    fulfillment_status: Field.select({
      label: 'Fulfillment Status',
      group: 'delivery',
      options: [
        { label: 'Not Shipped', value: 'not_shipped', color: '#999999', default: true },
        { label: 'Partially Shipped', value: 'partially_shipped', color: '#FFA500' },
        { label: 'Shipped', value: 'shipped', color: '#00AA00' },
      ],
    }),

    shipped_date: Field.date({
      label: 'Shipped Date',
      group: 'delivery',
      format: 'short',
    }),

    billing_address: Field.address({
      label: 'Billing Address',
      group: 'address',
    }),

    shipping_address: Field.address({
      label: 'Shipping Address',
      group: 'address',
    }),

    // The order's key in another system (an ERP, a shop), the match key a
    // later import updates on — the pattern of `crm_invoice.erp_ref`. Nullable
    // and unique inside a company (hotcrm#3067): most orders have none, and no
    // two of one company share one. Two companies may, so the platform never
    // finds an order by it alone: an import's reference cell names the order by
    // its number.
    external_ref: Field.text({
      label: 'External Reference',
      group: 'system',
      maxLength: 120,
      unique: 'company',
      description: "The order's number in another system. An import naming the same reference updates this order of the same company.",
    }),
  },

  indexes: [
    { fields: ['crm_account'] },
    { fields: ['crm_contract'] },
    { fields: ['crm_opportunity'] },
    { fields: ['owner_id'] },
    { fields: ['status'] },
    { fields: ['order_date'] },
  ],

  enable: {
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update', 'delete'],
    // The customer's PO and delivery paperwork attach here; see the canonical
    // capability note in `src/sales/objects/index.ts`.
    files: true,
  },

  // Predicates below are TOTAL: every `record.x` read is `has()`-guarded
  // (AGENTS.md; test/object-validation-predicates.test.ts).
  validations: [
    sellerIsCompany,
    {
      name: 'shipped_after_order',
      type: 'script',
      severity: 'error',
      message: 'Shipped Date cannot be before Order Date',
      condition: P`has(record.shipped_date) && record.shipped_date != null && has(record.order_date) && record.order_date != null && record.shipped_date < record.order_date`,
    },
    {
      // An order carries only a contract of its own account (#2728). The
      // contract's `dependsOn: ['crm_account']` filters the form's picker and
      // the import's lookup, but an API write was accepted with another
      // account's contract, and the Order to Cash rows on that order then
      // could not be saved against it (the row stamp refuses `apart`).
      //
      // The rule reads the contract's account one hop through the reference,
      // which a `validations[]` condition does since 18.x (objectql
      // `resolveTraversalScope`). A reference read through must hold an id,
      // so the read sits in `then` behind a `when` that the contract is set:
      // an order without a contract is not checked. An invariant (AGENTS.md
      // rule 7): an order already saved with another account's contract is
      // refused on its next edit until its contract or account is corrected.
      //
      // The contract's account is read behind its own `has()` (#3107): when
      // the quote, opportunity or contact an order came from is deleted, the
      // platform empties the order's link and judges its rules with no
      // related record, so an unguarded read refused the delete. A write that
      // sets or keeps a contract resolves it first, so the guard lets no
      // other account's contract through.
      //
      // The message is fixed text: 18.6.0 interpolates no record values into
      // a rule's message, so it names the fields, not the two accounts.
      name: 'contract_same_account',
      type: 'conditional',
      severity: 'error',
      message: "The contract must belong to this order's Account.",
      when: P`has(record.crm_contract) && record.crm_contract != null`,
      then: {
        // `cross_field` so the refusal is attached to Contract, the field to
        // correct, rather than to the record as a whole.
        name: 'contract_same_account_check',
        type: 'cross_field',
        fields: ['crm_contract', 'crm_account'],
        severity: 'error',
        message:
          "This contract belongs to another account. An order can only carry a contract of its own Account: choose one of this account's contracts, or clear Contract.",
        condition: P`has(record.crm_account) && record.crm_account != null && has(record.crm_contract.crm_account) && record.crm_contract.crm_account != record.crm_account`,
      },
    },
    {
      // A framework contract's quota (hotcrm#2807, maintainer ruling
      // 2026-11-26: 「超额默认警告，管理员可以改成拦截」). An order linked to a
      // framework contract, or a linked order whose total goes up, that takes
      // the contract's Order Amount over its Contract Value WARNS: the save
      // goes through and the console shows the message as a warning (the
      // write answer's `warnings`). The amounts are `QUOTA_EXCEEDED` above.
      //
      // ⚠️ A line's save that raises the order's total reaches this rule
      // through `sales_order_total_rollup`'s own write to the order, which has
      // no person waiting on its answer, so that warning is not shown; the
      // contract's Remaining Quota below zero is the sign that stays.
      //
      // Since hotcrm#3091 the warning is the heads-up and the approval is the
      // consequence: Confirm Order on such an order submits it for approval
      // (`sales_order_approval_status`), two levels by the cumulative amount.
      // #2807's paused block switch is no longer built separately.
      //
      // The ruling's second half, an administrator's switch to BLOCK, is not
      // here: on 18.6.0 an installation cannot switch a packaged validation
      // rule on or off (a managed object is sealed, ADR-0131 D6), and an
      // app-made setting would re-invent the platform's (AGENTS.md Scope). It
      // waits on the maintainer's decision recorded on hotcrm#2807.
      //
      // `conditional` because the check reads through the contract, and a
      // read through an empty reference cannot be evaluated: `when` skips an
      // order with no contract.
      name: 'framework_quota_exceeded',
      type: 'conditional',
      severity: 'warning',
      message: "This order takes its framework agreement over the Contract Value.",
      when: P`has(record.crm_contract) && record.crm_contract != null`,
      then: {
        name: 'framework_quota_exceeded_check',
        type: 'cross_field',
        fields: ['crm_contract', 'total_price'],
        severity: 'warning',
        message:
          "Counting this order, the orders under the framework agreement total more than its Contract Value. The order is saved; Confirm Order then submits it for approval. Remaining Quota counts confirmed and completed orders only: it goes below zero when this order is confirmed, or already has if it is.",
        condition: QUOTA_EXCEEDED,
      },
    },
    {
      // An order dated outside its contract's term WARNS and saves (hotcrm#2917
      // rule 5): an order taken in a renewal gap is linked once the new
      // contract is Activated, and is often dated before its Start Date.
      // Judged when the write links the contract or changes the Order Date,
      // so an order already outside is not nagged on every edit. `conditional`
      // for the quota rule's reason: a read through an empty reference cannot
      // be evaluated.
      name: 'contract_term_order_date',
      type: 'conditional',
      severity: 'warning',
      message: "This order's Order Date is outside its contract's term.",
      when: P`has(record.crm_contract) && record.crm_contract != null`,
      then: {
        name: 'contract_term_order_date_check',
        type: 'cross_field',
        fields: ['order_date', 'crm_contract'],
        severity: 'warning',
        message:
          "The Order Date is outside the contract's Start Date to End Date. The order is saved: check the date, or that this is the right contract.",
        condition: P`has(record.order_date) && record.order_date != null
          && (previous == null || !has(previous.crm_contract) || previous.crm_contract != record.crm_contract.id
            || !has(previous.order_date) || previous.order_date != record.order_date)
          && ((has(record.crm_contract.start_date) && record.crm_contract.start_date != null && record.order_date < record.crm_contract.start_date)
            || (has(record.crm_contract.end_date) && record.crm_contract.end_date != null && record.order_date > record.crm_contract.end_date))`,
      },
    },
    {
      // The order's path. `error`, like the contract's (#2192): Completed and
      // Cancelled are final, and Confirmed goes back to Draft to change its
      // lines (`sales_order_workflow`). A create carries no transition, so an
      // import lands in any state.
      name: 'sales_order_status_progression',
      type: 'state_machine',
      severity: 'error',
      message:
        'This status change is not allowed. An order moves Draft → Confirmed → Completed, through In Approval when it needs approval; In Approval and Confirmed can go back to Draft, and Draft or Confirmed can be Cancelled. Completed and Cancelled are final.',
      field: 'status',
      // Protocol 19 asks for an entry contract (`state-machine-no-initial-states`). In Approval is not
      // one: an order is never created with an approval behind it (hotcrm#3090). The other states stay,
      // for a system write (the seed, a system-identity import); a PERSON's create is a Draft
      // (`sales_order_approval_status`, `sales_order.hook.ts`).
      initialStates: ['draft', 'confirmed', 'completed', 'cancelled'],
      transitions: {
        // Draft → In Approval is the submission; In Approval → Confirmed and
        // → Draft are the approval's own writes (`sales_order_approval`).
        draft: ['in_approval', 'confirmed', 'cancelled'],
        in_approval: ['confirmed', 'draft'],
        confirmed: ['draft', 'completed', 'cancelled'],
        completed: [],
        cancelled: [],
      },
    },
    {
      // Cancelling needs a reason (hotcrm#3278), whoever writes it: the
      // button, the API, an import, a flow. A transition gate (AGENTS.md
      // rule 7): only the move to Cancelled is judged, so an order cancelled
      // before the rule keeps every later edit. A create makes no move; a
      // person's new order is a Draft (`sales_order_approval_status`), and a
      // system load of history may hold an order cancelled long ago.
      // `trim`, because `isBlank` takes blank spaces for a value.
      name: 'cancel_reason_required',
      type: 'cross_field',
      severity: 'error',
      events: ['update'],
      fields: ['cancel_reason'],
      message: 'Enter a Cancellation Reason to cancel this order.',
      condition: P`has(record.status) && record.status == "cancelled"
        && previous != null && (!has(previous.status) || previous.status != "cancelled")
        && !(has(record.cancel_reason) && record.cancel_reason != null && !isBlank(trim(record.cancel_reason)))`,
    },
  ],
});

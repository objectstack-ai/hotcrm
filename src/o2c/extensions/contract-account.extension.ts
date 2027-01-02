// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { Field, type ObjectExtension } from '@objectstack/spec/data';
import { expression, type EvaluatedExpression } from '@objectstack/spec';

/**
 * The contract's and the account's Order to Cash figures (REQ-0007, plan
 * *Contract and account fields*, #2416; the 2026-11-26 ruling, hotcrm#2806):
 * what sales sees on the two pages without opening the module's lists. Added
 * from the module through `objectExtensions` (ADR-0130 D5), so they come and
 * go with it: a tenant that disables the package is served none of them
 * (measured on 18.4.0, objectstack#30304).
 *
 * *Invoiced* and *Received* are one hop over the module's own rows: the
 * account's over its master-detail children, the contract's (and the
 * order's, `./sales-order.extension.ts`) over the rows that name it through
 * their optional lookup. *Invoiced* counts issued invoices only, those with a
 * red reversal in progress included (hotcrm#3059). Invoices and
 * payments run in parallel (the 2026-11-26 ruling): neither is set against
 * the other, and each is summed on its own.
 *
 * *Unpaid* and *Uninvoiced* replace the Receivable Balance (the 2026-11-26
 * ruling, superseding the 2026-11-15 ruling B that summed the invoices' open
 * amounts). On the order and the contract each is the row's own amount (on
 * a contract with orders, what was ordered under it: `CONTRACT_BASE`) less
 * what was received, or invoiced, STORED: the engine computes the expression
 * on every write of the row, the summary recompute that moves Received or
 * Invoiced included, so the account can total it (a `formula` stores nothing
 * and cannot be totalled). Both may go below 0 (the maintainer, 2026-12-22
 * and 2026-12-23, hotcrm#3050 / #3053): below 0, the deal was invoiced, or
 * paid, above its amount, and the figure says by how much. The account sums
 * each deal's own figure (`accountOutstanding` below), a negative one
 * included, so an over-invoiced or overpaid deal offsets what another deal
 * still owes.
 *
 * Below 0 is shown by a second figure beside each, *Over-invoiced* and
 * *Over-received* (`overage` below): the amount above, shown only while there
 * is one. Colour alone cannot carry it: a field's own `conditionalFormatting`
 * is declared in the spec and read by no renderer at the pinned 19.0.0 (the
 * spec's liveness ledger records it `planned`; the console reads the rule off
 * list views, kanban cards and reports only), so a red negative is the
 * platform's to draw when its cell renderers read the rule, and is not
 * authored here ahead of that reader.
 *
 * Placement (plan decision 6, ruled C on 2026-11-15, superseding A): each
 * figure names a section the core object already declares, `value` (Contract
 * Value) on the contract and `financials` on the account. An extension cannot
 * contribute `fieldGroups` of its own (`ObjectExtensionSchema`, 18.4.0), but a
 * field may name an existing group key, and the console renders it inside that
 * section (measured on 18.4.0). `crm_contract` and `crm_account` are unchanged.
 *
 * Who reads them is the app package's permission sets (the 2026-11-05 ruling):
 * every member reads, nobody edits — they are computed.
 */
export const receivables = (relationshipField: string, group: string) => ({
  invoiced_amount: Field.summary({
    label: 'Invoiced',
    description: 'The issued invoices, summed, those with a red reversal in progress included. A cancelled or a red-reversed invoice is not counted.',
    group,
    scale: 2,
    readonly: true,
    currencyConfig: { currencyMode: 'dynamic' },
    summaryOperations: {
      object: 'crm_invoice',
      field: 'amount',
      function: 'sum',
      relationshipField,
      // Red Reversal In Progress still counts as invoiced (hotcrm#3059,
      // maintainer 2026-12-23); Red Reversed, like Cancelled, does not, so
      // registering a red reversal restores Uninvoiced.
      filter: { status: { $in: ['issued', 'red_reversal_in_progress'] } },
    },
  }),
  received_amount: Field.summary({
    label: 'Received',
    description: 'The payments received, summed.',
    group,
    scale: 2,
    readonly: true,
    currencyConfig: { currencyMode: 'dynamic' },
    summaryOperations: {
      object: 'crm_payment',
      field: 'amount',
      function: 'sum',
      relationshipField,
    },
  }),
});

/**
 * Unpaid and Uninvoiced on a row that has an amount of its own (the order's
 * Total Price, the contract's Contract Value): that amount less Received, and
 * less Invoiced, below 0 when more was received or invoiced than the amount.
 * Stored computed fields (a non-`formula` field with an `expression`), read
 * from the row's own columns only, so nothing across records goes stale:
 * Received and Invoiced are this row's summaries, and the recompute that
 * moves them writes this row. Each comes with its overage (`overage`).
 */
export const outstanding = (
  group: string,
  amount: { unpaid: EvaluatedExpression; uninvoiced: EvaluatedExpression },
  base = 'The amount',
  note = '',
) => ({
  unpaid_amount: Field.currency({
    label: 'Unpaid',
    description: `${base} less what was received. Below 0, more was received than the amount: Over-received shows by how much.${note}`,
    group,
    readonly: true,
    expression: amount.unpaid,
  }),
  uninvoiced_amount: Field.currency({
    label: 'Uninvoiced',
    description: `${base} less what was invoiced (issued invoices). Below 0, more was invoiced than the amount: Over-invoiced shows by how much.${note}`,
    group,
    readonly: true,
    expression: amount.uninvoiced,
  }),
  ...overage(group),
});

/**
 * The hint beside a negative Unpaid or Uninvoiced (hotcrm#3053, 「多收 X 元」 /
 * 「多开 X 元」): how much more was received, or invoiced, than the amount — the
 * figure's negative, read as a positive amount — and nothing while the figure
 * is 0 or above, so the page shows it only on an overage. A formula over the
 * row's own stored figure: computed on read, it follows the figure with no
 * write of its own, and stores nothing anyone totals (the account has its own,
 * over its own summed figure).
 */
const overOf = (figure: 'unpaid_amount' | 'uninvoiced_amount'): string =>
  `has(record.${figure}) && record.${figure} != null && double(record.${figure}) < 0.0`;

export const overage = (group: string) => ({
  over_received_amount: Field.formula({
    label: 'Over-received',
    group,
    returnType: 'currency',
    scale: 2,
    // Built from parts, so spelled as the expression object `F` / `P` compile to.
    expression: { dialect: 'cel' as const, source: `${overOf('unpaid_amount')} ? 0.0 - double(record.unpaid_amount) : null` },
    visibleWhen: { dialect: 'cel' as const, source: overOf('unpaid_amount') },
    description: 'More was received than the amount, by this much: Unpaid is below 0. Empty otherwise.',
  }),
  over_invoiced_amount: Field.formula({
    label: 'Over-invoiced',
    group,
    returnType: 'currency',
    scale: 2,
    expression: { dialect: 'cel' as const, source: `${overOf('uninvoiced_amount')} ? 0.0 - double(record.uninvoiced_amount) : null` },
    visibleWhen: { dialect: 'cel' as const, source: overOf('uninvoiced_amount') },
    description: 'More was invoiced than the amount, by this much: Uninvoiced is below 0. Empty otherwise.',
  }),
});

/**
 * The invoice quota on the order, the contract and, since hotcrm#3060, the
 * account (hotcrm#3055; the
 * maintainer 2026-12-22, 「可申请额 = 未开票 − 申请中」):
 *
 *   - **Requested** — the invoice requests In Approval, To Invoice or Partly
 *     Invoiced that name the row, each by the part not yet registered as
 *     invoices (`unregistered_amount` on the request). A summary, so a request
 *     that is Rejected, Withdrawn, Cancelled or Invoiced (Invoicing Complete)
 *     drops out of it with the status write: that is the release. The
 *     contract's counts the requests on its orders too, as its Invoiced counts
 *     their invoices (`_row-stamp.ts` gives a request its order's contract).
 *   - **Available to Request** — Uninvoiced less Requested, never below 0: what
 *     a new request may still ask for. A request that names an order is judged
 *     against the order's, one that names only a contract against the
 *     contract's (`invoice_request_quota`, `../objects/invoice_request.hook.ts`).
 *     A formula over the row's own stored figures, computed on read, so it
 *     follows both with no write of its own and is totalled nowhere.
 */
const HOLDING = { status: { $in: ['in_approval', 'to_invoice', 'partly_invoiced'] } };
export const quota = (relationshipField: string, group: string) => ({
  requested_amount: Field.summary({
    label: 'Requested',
    description: 'The invoice requests In Approval, To Invoice or Partly Invoiced, each by the part not yet registered as invoices, summed.',
    group,
    scale: 2,
    readonly: true,
    currencyConfig: { currencyMode: 'dynamic' },
    summaryOperations: {
      object: 'crm_invoice_request',
      field: 'unregistered_amount',
      function: 'sum',
      relationshipField,
      filter: HOLDING,
    },
  }),
  available_to_request: Field.formula({
    label: 'Available to Request',
    group,
    returnType: 'currency',
    scale: 2,
    expression: {
      dialect: 'cel' as const,
      source: `max(0.0, ${amountOf('uninvoiced_amount')} - ${amountOf('requested_amount')})`,
    },
    description: 'Uninvoiced less Requested, never below 0: what a new invoice request may still ask for.',
  }),
});

/** The collection plan, summed, over the steps that name the row through `relationshipField`. */
export const planned = (relationshipField: string, group: string) => ({
  planned_amount: Field.summary({
    label: 'Planned',
    description: 'The collection plan, summed: what the steps expect to collect.',
    group,
    scale: 2,
    readonly: true,
    currencyConfig: { currencyMode: 'dynamic' },
    summaryOperations: {
      object: 'crm_billing_milestone',
      field: 'planned_amount',
      function: 'sum',
      relationshipField,
    },
  }),
});

/** A number field of the row, or 0.0 when it holds none. */
const amountOf = (field: string): string =>
  `(has(record.${field}) && record.${field} != null ? double(record.${field}) : 0.0)`;

/**
 * `amount − figure` over the row's own columns, below 0 when the figure is
 * above the amount (hotcrm#3053: no `max(0, …)` floor any more); `amount` is a
 * field name or a CEL number expression. `zeroWhen`, a CEL condition, reads 0
 * instead, whatever the figure (a cancelled order, hotcrm#2829).
 */
export const leftOver = (amount: string, figure: string, zeroWhen?: string): EvaluatedExpression => {
  const left = `${/^[a-z_]+$/.test(amount) ? amountOf(amount) : amount} - ${amountOf(figure)}`;
  return expression(zeroWhen ? `(${zeroWhen}) ? 0.0 : (${left})` : left);
};

/**
 * The contract's base for Unpaid and Uninvoiced (the maintainer's ruling of
 * 2026-11-27 on hotcrm#2806): a contract that has confirmed or completed
 * orders owes what was ordered under it, its Order Amount (`order_amount`,
 * the sales package's roll-up of those orders' totals, hotcrm#2804/#2807),
 * not its Contract Value, which on a framework contract is a ceiling. A
 * contract with none keeps its Contract Value; Draft and Cancelled orders
 * count nowhere. `order_count` empty (a row stored before the upgrade) reads
 * as none, as on the account.
 */
const CONTRACT_BASE =
  `((has(record.order_count) && record.order_count != null && double(record.order_count) > 0.0) ? ${amountOf('order_amount')} : ${amountOf('contract_value')})`;

/**
 * What a deal's amount may not be lowered below, on the invoice side
 * (hotcrm#3053, the maintainer 2026-12-23: 「已开票 + 申请中」): the row's
 * summed figures, each of them this module's own summary field — the issued
 * invoices and the invoice requests in flight (Requested, hotcrm#3055). Read
 * by the order's re-confirm rule (`./sales-order.extension.ts`) and the
 * framework agreement's value rule below, whose messages name both amounts
 * (in `../translations/` too).
 */
export const INVOICED_FLOOR = ['invoiced_amount', 'requested_amount'] as const;

/** A CEL number: the sum of `INVOICED_FLOOR` on the record. */
export const invoicedFloor = (): string => INVOICED_FLOOR.map(amountOf).join(' + ');

/** The sum of the row's own number fields. */
const sumOf = (...fields: string[]): EvaluatedExpression => expression(fields.map(amountOf).join(' + '));

/**
 * Which deals the account sums (the 2026-11-26 ruling: "the account sums each
 * order's or contract's own figure"). Each deal is counted once, by the row
 * that carries it:
 *
 *   - its **order**, when the order is Confirmed or Completed — a Draft order
 *     is not yet owed and a Cancelled one never will be. The order is the
 *     spine (REQ-0010): an order contract's amount is its order's, and a
 *     framework contract's amount is a ceiling, not what is owed, so a deal
 *     with an order is counted on the order and never on its contract too;
 *   - its **contract**, only when no confirmed or completed order names the
 *     contract (a contract signed before orders, hotcrm#2560, or one whose
 *     orders are all Draft or Cancelled) and it is Activated or Expired —
 *     signed, not withdrawn.
 *
 * The account cannot total two objects in one summary, so each figure is two
 * hidden summaries, one per object, and the shown field is their sum, stored
 * like the order's and the contract's. The summary recompute writes each
 * hidden one onto the account, and that write computes the sum.
 */
const COUNTED_ORDER = { status: { $in: ['confirmed', 'completed'] } };
// `order_count` empty reads as none: a contract stored before the upgrade
// holds no count until `os migrate summary-nulls` fills it (the changeset).
//
// A contract with orders is summed too (hotcrm#3138), for what was received
// or invoiced on it naming no order: such a row sits on none of the orders,
// so the orders' own figures never subtract it. The contract's leg
// (`account_unpaid` / `account_uninvoiced` below) is its own figure while it
// has no order, and 0 less those rows once it has one; so each payment and
// each invoice is subtracted once, on the order it names or else on the
// contract. A contract with orders counts whatever its status, as its orders
// do: the contract page subtracts the same rows from its Order Amount.
const COUNTED_CONTRACT = {
  $or: [
    { status: { $in: ['activated', 'expired'] }, order_count: 0 },
    { status: { $in: ['activated', 'expired'] }, order_count: null },
    { order_count: { $gt: 0 } },
  ],
};

/** The contract has confirmed or completed orders (`order_count` empty reads as none). */
const HAS_ORDERS = '(has(record.order_count) && record.order_count != null && double(record.order_count) > 0.0)';

/**
 * The contract's rows that name no order (hotcrm#3138): its payments, and its
 * issued invoices (Invoiced's filter), that name the contract alone. Hidden
 * summaries, read by the contract's account legs below.
 */
const offOrder = (label: string, object: 'crm_invoice' | 'crm_payment', filter: Record<string, unknown>) =>
  Field.summary({
    label,
    group: 'value',
    hidden: true,
    scale: 2,
    readonly: true,
    currencyConfig: { currencyMode: 'dynamic' },
    summaryOperations: { object, field: 'amount', function: 'sum', relationshipField: 'crm_contract', filter },
  });

export const contractAccountLegs = {
  received_off_order: offOrder('Received Naming No Order', 'crm_payment', { crm_sales_order: null }),
  invoiced_off_order: offOrder('Invoiced Naming No Order', 'crm_invoice', {
    status: { $in: ['issued', 'red_reversal_in_progress'] }, crm_sales_order: null,
  }),
  // What the contract adds to its account's Unpaid and Uninvoiced: with no
  // order, its own figure (Contract Value less Received, or Invoiced); with
  // orders, which the account counts on the orders, 0 less what it received,
  // or invoiced, naming no order. Stored, so the account can total it, and
  // read from the row's own columns only (not from `unpaid_amount`, another
  // stored expression of the same row).
  account_unpaid: Field.currency({
    label: 'Unpaid for the Account',
    description: 'What the contract adds to its account\'s Unpaid: with no order, its own Unpaid; with orders, 0 less what it received naming no order.',
    group: 'value',
    hidden: true,
    readonly: true,
    expression: expression(`${HAS_ORDERS} ? 0.0 - ${amountOf('received_off_order')} : (${amountOf('contract_value')} - ${amountOf('received_amount')})`),
  }),
  account_uninvoiced: Field.currency({
    label: 'Uninvoiced for the Account',
    description: 'What the contract adds to its account\'s Uninvoiced: with no order, its own Uninvoiced; with orders, 0 less its issued invoices that name no order.',
    group: 'value',
    hidden: true,
    readonly: true,
    expression: expression(`${HAS_ORDERS} ? 0.0 - ${amountOf('invoiced_off_order')} : (${amountOf('contract_value')} - ${amountOf('invoiced_amount')})`),
  }),
};

const accountLeg = (label: string, object: 'crm_sales_order' | 'crm_contract', field: string, filter: Record<string, unknown>) =>
  Field.summary({
    label,
    group: 'financials',
    hidden: true,
    scale: 2,
    readonly: true,
    currencyConfig: { currencyMode: 'dynamic' },
    summaryOperations: { object, field, function: 'sum', relationshipField: 'crm_account', filter },
  });

export const accountOutstanding = {
  unpaid_on_orders: accountLeg('Unpaid on Orders', 'crm_sales_order', 'unpaid_amount', COUNTED_ORDER),
  unpaid_on_contracts: accountLeg('Unpaid on Contracts', 'crm_contract', 'account_unpaid', COUNTED_CONTRACT),
  uninvoiced_on_orders: accountLeg('Uninvoiced on Orders', 'crm_sales_order', 'uninvoiced_amount', COUNTED_ORDER),
  uninvoiced_on_contracts: accountLeg('Uninvoiced on Contracts', 'crm_contract', 'account_uninvoiced', COUNTED_CONTRACT),
  unpaid_amount: Field.currency({
    label: 'Unpaid',
    description: "What the account's confirmed and completed orders, and its signed contracts with no order, still have to receive: each one's amount less what it received, summed, less what a contract with orders received naming no order. A deal paid above its amount counts below 0 and offsets the others; below 0 in all, Over-received shows by how much.",
    group: 'financials',
    readonly: true,
    expression: sumOf('unpaid_on_orders', 'unpaid_on_contracts'),
  }),
  uninvoiced_amount: Field.currency({
    label: 'Uninvoiced',
    description: "What the account's confirmed and completed orders, and its signed contracts with no order, still have to invoice: each one's amount less its issued invoices, summed, less the issued invoices of a contract with orders that name no order. A deal invoiced above its amount counts below 0 and offsets the others; below 0 in all, Over-invoiced shows by how much.",
    group: 'financials',
    readonly: true,
    expression: sumOf('uninvoiced_on_orders', 'uninvoiced_on_contracts'),
  }),
  ...overage('financials'),
};

/**
 * A framework agreement's value may not be lowered below what was already
 * invoiced, or received, under it (hotcrm#3053; the order's own re-confirm
 * rule, hotcrm#2827, is the same floor on the order, `./sales-order.extension.ts`).
 * An order contract follows its order, and its order's rule covers it;
 * Other is not judged (the design names the framework agreement alone).
 *
 * A transition gate (AGENTS.md rule 7): judged only on a write that moves the
 * value — Change on an activated contract (`contract_form_and_change` in the
 * sales package moves `change_new_value` onto it before rules are judged), or
 * a draft's own edit — and only to a value below the figure. A contract
 * already above its value keeps it, and any other edit of it saves.
 * `change_new_value` is read as well as the value, so the rule holds whichever
 * of the two the write carries when it is judged.
 *
 * The figures are this module's summaries on the contract, so the rule lives
 * here (a hook of this module on the contract is refused by ADR-0130 R4); a
 * tenant without the module has neither the figures nor the rule. The message
 * names the amounts (rule-message holes, `@objectstack/spec` 19.0.0); `number:2`,
 * not `currency`, whose tenant default currency a write may not carry.
 */
const CONTRACT_NEW_VALUE =
  `(has(record.change_new_value) && record.change_new_value != null ? double(record.change_new_value) : ${amountOf('contract_value')})`;

const valueBelow = (floor: string) => ({
  dialect: 'cel' as const,
  source: `previous != null && has(record.contract_form) && record.contract_form == "framework"
    && ${CONTRACT_NEW_VALUE} != (has(previous.contract_value) && previous.contract_value != null ? double(previous.contract_value) : 0.0)
    && ${CONTRACT_NEW_VALUE} < (${floor})`,
});

export const CONTRACT_VALUE_FLOOR_RULES = [
  {
    name: 'contract_value_below_received',
    type: 'cross_field' as const,
    severity: 'error' as const,
    events: ['update' as const],
    fields: ['contract_value', 'received_amount'],
    message:
      "A framework agreement's Contract Value cannot go below what was already received under it ({{ record.received_amount | number:2 }}). Deal with the overpayment first, or choose a value of at least that.",
    condition: valueBelow(amountOf('received_amount')),
  },
  {
    name: 'contract_value_below_invoiced',
    type: 'cross_field' as const,
    severity: 'error' as const,
    events: ['update' as const],
    fields: ['contract_value', 'invoiced_amount', 'requested_amount'],
    message:
      "A framework agreement's Contract Value cannot go below what was already invoiced under it ({{ record.invoiced_amount | number:2 }}) plus what its invoice requests in flight hold ({{ record.requested_amount | number:2 }}). Cancel or correct the invoices or the requests first, or choose a value of at least the two together.",
    condition: valueBelow(invoicedFloor()),
  },
] satisfies ObjectExtension['validations'];

export const ContractAccountExtensions = [
  {
    extend: 'crm_contract',
    place: [
      { list: 'crm_billing_milestone', columns: ['name', 'planned_date', 'planned_amount', 'received_amount', 'open_amount'] },
      { list: 'crm_invoice', columns: ['invoice_number', 'issue_date', 'due_date', 'amount', 'status'] },
      { list: 'crm_payment', columns: ['payment_number', 'payment_date', 'amount', 'method', 'crm_billing_milestone'] },
      { list: 'crm_invoice_request', columns: ['request_number', 'crm_sales_order', 'total_amount', 'total_tax', 'status', 'requested_by'] },
    ],
    validations: CONTRACT_VALUE_FLOOR_RULES,
    fields: {
      ...planned('crm_contract', 'value'),
      ...receivables('crm_contract', 'value'),
      // Invoiced and Received already count what was recorded on the
      // contract's orders: `_row-stamp.ts` gives every invoice and payment
      // that names an order the order's contract (form, import and API alike),
      // and `sales_order_contract_fill` passes a contract set on the order
      // later to its rows. Each row is one row, so nothing counts twice.
      ...outstanding('value', {
        unpaid: leftOver(CONTRACT_BASE, 'received_amount'),
        uninvoiced: leftOver(CONTRACT_BASE, 'invoiced_amount'),
      }, 'The Order Amount when the contract has orders, else the Contract Value,'),
      ...quota('crm_contract', 'value'),
      // How many confirmed or completed orders name the contract, the set its
      // Order Amount counts (hotcrm#2806): a contract with one owes what was
      // ordered and is counted on the account through its orders
      // (`accountOutstanding`), never itself. A contract whose orders are all
      // Draft or Cancelled keeps its Contract Value and counts on the account
      // itself, once it is signed.
      order_count: Field.summary({
        label: 'Orders',
        group: 'value',
        hidden: true,
        readonly: true,
        summaryOperations: {
          object: 'crm_sales_order', function: 'count', relationshipField: 'crm_contract',
          filter: { status: { $in: ['confirmed', 'completed'] } },
        },
      }),
      ...contractAccountLegs,
    },
  },
  {
    extend: 'crm_account',
    fields: {
      ...receivables('crm_account', 'financials'),
      ...accountOutstanding,
      // The account's invoice quota (hotcrm#3060, the parent's 「子单 9」:
      // the account page shows Requested and Available to Request beside
      // Invoiced, Uninvoiced and Unpaid). Requested sums every request of the
      // account that holds, each once: a request names one account. Available
      // to Request is the account's Uninvoiced less that, never below 0. It is
      // a reading for the account as a whole: a request is still judged
      // against its order's or contract's own figure
      // (`invoice_request_quota`).
      ...quota('crm_account', 'financials'),
    },
    // The account's payment plans, invoices and payments keep their tabs among
    // the account's own records, before its child accounts (hotcrm#2742; the
    // account's tab list is `relatedLists` in `account.object.ts`). Anchored on
    // the app's own tab, so they stay there with or without the quote module.
    place: [
      { list: 'crm_billing_milestone', before: 'crm_account', columns: ['name', 'crm_sales_order', 'crm_contract', 'planned_date', 'planned_amount', 'received_amount', 'open_amount'] },
      { list: 'crm_invoice', after: 'crm_billing_milestone', columns: ['invoice_number', 'crm_sales_order', 'crm_contract', 'due_date', 'amount', 'status'] },
      { list: 'crm_payment', after: 'crm_invoice', columns: ['payment_number', 'crm_sales_order', 'crm_contract', 'payment_date', 'amount', 'method'] },
      // The account's billing info (hotcrm#3052), after its payments.
      { list: 'crm_billing_info', after: 'crm_payment', columns: ['invoice_title', 'tax_id', 'default_invoice_type', 'default_invoice_medium', 'is_default', 'disabled'] },
      // The account's invoice requests (hotcrm#3054), after its billing info.
      { list: 'crm_invoice_request', after: 'crm_billing_info', columns: ['request_number', 'crm_sales_order', 'crm_contract', 'total_amount', 'status', 'requested_by'] },
    ],
  },
];

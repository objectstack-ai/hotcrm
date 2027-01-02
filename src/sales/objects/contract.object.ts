// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { P, F } from '@objectstack/spec';
import { sellerCompanyField, sellerIsCompany, sellerPrintFields } from './_seller-company';

/**
 * How far ahead, in days, the daily `contract_renewal` sweep looks for
 * contracts entering their notice window, and therefore the largest
 * `renewal_notice_days` it can honour.
 *
 * One number with two consumers: this field's `max`, and the sweep's
 * `end_date` pre-filter (`src/sales/flows/contract-renewal.flow.ts`). A notice
 * window longer than the pre-filter is accepted and then silently truncated:
 * the reminder fires at the pre-filter edge instead (#2534). So the field
 * refuses what the sweep cannot honour, and both read this constant.
 * `test/contract-renewal-lookahead.test.ts` reads both back out of the shipped
 * metadata and fails if they drift apart.
 *
 * A field bound checks the value being written, so a contract stored above it
 * before the bound existed keeps saving other edits, and the sweep still
 * reminds it at this many days out.
 */
export const RENEWAL_LOOKAHEAD_DAYS = 120;

/**
 * Contract Object
 * Represents legal contracts with customers
 */
export const Contract = ObjectSchema.create({
  name: 'crm_contract',
  label: 'Contract',
  pluralLabel: 'Contracts',
  icon: 'file-pen-line',
  color: 'purple',
  // The record header draws one button (#2720 item 3), the contract's next
  // step by status (hotcrm#3198): Submit for Approval on a Draft, and Print
  // Contract, the copy that goes out for signature, from Pending Signature on.
  // In Approval pins neither: the approval draws Recall. Each is offered on its
  // own statuses only, so the header shows one at a time; on Draft and In
  // Approval the same print is `print_contract_in_menu`, in ⋯ with every
  // other action (Back to Draft, Change, Terminate).
  actionLayout: { record: { pinned: ['submit_contract_approval', 'print_contract'] } },
  description: 'Legal contracts and agreements',

  // ADR-0090 D1/D7: OWD is an authored decision. Master-detail child of
  // crm_account — a contract IS account data: reachable by whoever can reach
  // the account, editable by whoever can edit it (#549, ruling 2026-08-31).
  sharingModel: 'controlled_by_parent',
  // The company of the order the contract was drafted from, else of the deal
  // (hotcrm#3067), never of the customer the group shares. An order names a
  // contract too; the company is read once, at create, so the two never wait
  // for each other.
  owningCompany: { inheritFrom: ['crm_sales_order', 'crm_opportunity'] },
  // Change Owner is offered (#2697), against the `controlled_by_parent` default
  // of off: a contract has a real owner, the rep who manages it.
  //
  // No Delete on an Activated or Expired contract (hotcrm#3226), in the
  // record's ⋯ menu or a list row's: `contract_delete_guard`
  // (`./contract.hook.ts`) refuses that delete for everyone, administrators
  // included, and the button only led to the refusal after the confirm
  // dialog. The guard stays the rule; the predicate hides exactly its two
  // unconditional statuses. Its per-person cases (a submitted Draft, another
  // status for anyone but an administrator) stay with the guard, since the
  // delete grant is the profile's. Pinned in `test/contract-delete-guard.test.ts`.
  userActions: {
    transfer: true,
    delete: {
      visibleWhen: P`!(has(record.status) && (record.status == "activated" || record.status == "expired"))`,
    },
  },
  // The record title is the contract's name (hotcrm#2746), as on the quote and
  // the order: approvals, notifications, lookup chips and the account's
  // Contracts tab show it, so two contracts of one customer read apart. Until
  // then the title was the autonumber `contract_number` (the retired
  // `titleFormat` '{contract_number} - {crm_account.name}' minus its dot-walk),
  // and every one of those places showed a bare CTR- number.
  nameField: 'name',
  // Explicit search targets (ADR-0061): the picker and global search match
  // the number as well as the name. A name may repeat; the number never does.
  searchableFields: ['name', 'contract_number'],
  // `contract_number` leads the strip, so it stands beside the name wherever
  // the name alone is the title: the record header, and the lookup picker,
  // which shows the strip's first field under each candidate's name and as
  // the column after it (measured on 18.6.0; the quote does the same).
  //
  // `approval_amount` is the strip's first number, so it is the figure the
  // Approval Center shows beside each contract approval (the first numeric
  // entry wins, objectstack#36698; hotcrm#3044 measured what a wrong first
  // number does): the amount the approval routes on. The source order's
  // amount and discount follow it (hotcrm#3091), for a framework agreement
  // drafted from an order, and are empty on every other contract.
  highlightFields: ['contract_number', 'crm_account', 'status', 'approval_amount', 'source_order_amount', 'source_order_discount', 'start_date', 'end_date', 'version'],

  fieldGroups: [
    { key: 'basic',     label: 'Contract Information', icon: 'info' },
    { key: 'parties',   label: 'Parties',              icon: 'users' },
    { key: 'terms',     label: 'Terms & Dates',        icon: 'calendar' },
    { key: 'value',     label: 'Contract Value',       icon: 'dollar-sign' },
    // What the orders under the contract add up to (hotcrm#2807): the Order
    // Amount, an order contract's Differs sign and a framework contract's
    // Remaining Quota. A group of its own, not `value`: these are running
    // figures, not what the contract was signed for. No group's place decides
    // what is printed: the printed contract names its value fields
    // (`contract_print_page`, hotcrm#3115).
    { key: 'orders',    label: 'Order Totals',         icon: 'shopping-cart' },
    { key: 'status',    label: 'Status',               icon: 'check-circle' },
    { key: 'renewal',   label: 'Renewal',              icon: 'refresh-ccw', collapse: 'collapsed' },
    // The last Change on an activated contract (hotcrm#2804): its reason and
    // its signed amendment. Every earlier one is in the field history.
    { key: 'change',    label: 'Last Change',          icon: 'file-diff', collapse: 'collapsed' },
  ],

  relatedLists: [
    { list: 'crm_contract_change', columns: ['change_number', 'kind', 'status', 'version', 'old_value', 'approval_amount', 'old_end_date', 'new_end_date', 'applied_at'] },
    { list: 'crm_sales_order', columns: ['order_number', 'name', 'status', 'order_date', 'total_price'] },
    '*',
  ],

  fields: {
    // Platform ownership anchor — canonical note in `account.object.ts` (#548).
    owner_id: Field.lookup('sys_user', {
      label: 'Contract Owner',
      group: 'parties',
      system: true,
      readonly: false,
      trackHistory: true,
    }),

    // AutoNumber field
    contract_number: Field.autonumber({
      label: 'Contract Number',
      group: 'basic',
      format: 'CTR-{0000}',
    }),

    // The contract's name, what people call it ("Annual Service 2027",
    // "Phase 2 Implementation"): the record title (`nameField`, above).
    // Drafted contracts take their source's name (`../flows/_contract-draft.ts`).
    //
    // `required` WITHOUT `storage: { notNull: true }`, unlike the other
    // required fields here, and on purpose (AGENTS.md Metadata semantics rule
    // 11). `required` is the write contract: a new contract, and any write
    // that clears the name, is refused (ADR-0113). The column constraint is
    // what an installed database cannot take: contracts saved before this
    // field have no name, and on 18.6.0 adding a NOT NULL column to the
    // existing table fails the contract's whole schema sync (measured on
    // SQLite, hotcrm#2746: "Cannot add a NOT NULL column with default value
    // NULL"), leaving contracts unwritable. Nullable, the column is added, an
    // old contract still saves an edit that does not touch its name, and
    // `scripts/backfill-contract-names.ts` names the old rows.
    name: Field.text({
      label: 'Contract Name',
      group: 'basic',
      required: true,
      searchable: true,
      maxLength: 255,
    }),
    
    // The contract's FORM (hotcrm#2804, maintainer ruling 2026-11-26): what
    // the contract is FOR, which decides where its value comes from. Distinct
    // from `contract_type` below, which says what is agreed (subscription,
    // service, NDA …) and stays as it is.
    //
    //   - `order`: drafted from one order by Draft Contract
    //     (`../flows/sales-order-draft-contract.flow.ts`), which names that
    //     order in `crm_sales_order`. Its value IS the order's amount: while
    //     the contract is a draft it follows the order, and it is never typed.
    //   - `framework`: created by hand, may carry many orders, its value typed
    //     by hand. The default for a contract a person creates.
    //   - `other`: carries no amount (an NDA, say); the value is not required.
    //
    // A person chooses between Framework Agreement (`framework`) and Other while the contract is a
    // draft. Order is not offered (the option shows only on a contract that
    // already is one), and `contract_form_and_change` (`./contract.hook.ts`)
    // refuses a person who writes it, or who moves an order contract to
    // another form. `readonlyWhen` makes the field read-only on the form once
    // either holds. A contract saved before this field existed takes its
    // form by the backfill rule the next time it is written (the hook), and
    // `scripts/backfill-contract-form.ts` writes each one once.
    //
    // `required` WITHOUT `storage: { notNull: true }`, as `name` above and for
    // the same reason (AGENTS.md Metadata semantics rule 11): contracts saved
    // before this field have none, and a NOT NULL column cannot be added to
    // the installed table.
    contract_form: Field.select({
      label: 'Contract Form',
      group: 'basic',
      required: true,
      options: [
        {
          label: 'Order Contract', value: 'order',
          visibleWhen: P`has(record.contract_form) && record.contract_form == "order"`,
        },
        // Shown as "Framework Agreement" (hotcrm#3085, after hotcrm#2916's
        // "Multi-Order Contract"): the value stays `framework`, so stored rows
        // and API callers are unchanged. Its description ("several orders under
        // one agreement; the value is the ceiling") rides in the field's `description` below, not
        // on the option: on 19.0.0-next.3 the form's picker does not render
        // an option's `description`, and a locale pack cannot translate one
        // (`options` there maps a value to its label only).
        { label: 'Framework Agreement', value: 'framework', default: true },
        { label: 'Other', value: 'other' },
      ],
      readonlyWhen: P`(has(record.contract_form) && record.contract_form == "order") || (has(record.status) && record.status != "draft")`,
      description: 'Order Contract: drafted from an order, its value is the order amount. Framework Agreement: several orders can go under one agreement, for long-term cooperation, delivery in batches or ordering in phases; its value, typed by hand, is the ceiling, and an order that takes the orders over it is saved with a warning; a value of 0 means no ceiling, and once a total is agreed it is set through Change. Other: no amount, such as an NDA.',
    }),

    // The order an order contract was drafted from (hotcrm#2804). Written by
    // Draft Contract's elevated insert and, for a contract that predates the
    // field, by the backfill rule in `contract.hook.ts`; `readonly`, so no
    // person sets it. An order still names its contract in its own
    // `crm_contract`; this is the other direction, for the contract alone.
    crm_sales_order: Field.lookup('crm_sales_order', {
      label: 'Source Order',
      group: 'basic',
      readonly: true,
      description: 'The order this contract was drafted from.',
    }),

    // Relationships — the master the OWD derives from. Authored as
    // master-detail so the master is not decided by declaration order against
    // the required `crm_contact` lookup below (objectstack#14747).
    //
    // The account is one of the parties to the signed contract: read-only
    // once the contract is activated or expired (hotcrm#3220), like the terms
    // below. Unlike the signing fields (see `signed_copy`) nothing writes the
    // account on the save that activates the contract, so its lock is
    // `readonlyWhen`, the server's tier.
    //
    // ⚠ `readonlyWhen` drops EVERY caller's write, the system's included: a
    // future account merge (or any automation that re-points contracts to
    // another account) will silently leave an Activated or Expired contract
    // on the old account. Such a write needs its own route past this lock.
    crm_account: Field.masterDetail('crm_account', {
      label: 'Account',
      group: 'parties',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'cascade',
      readonlyWhen: P`has(record.status) && (record.status == "activated" || record.status == "expired")`,
      // The account's Contracts tab: the name and the number side by side.
      // Since spec 19.1 these columns are written on the parent, where it places this list (hotcrm#3035).
    }),
    
    crm_contact: Field.lookup('crm_contact', {
      label: 'Primary Contact',
      group: 'parties',
      required: true,
      storage: { notNull: true },
      // @objectstack 12: string[] `referenceFilters` is dead (not read by the
      // picker); `dependsOn` is the live cascading-lookup form — scopes contacts
      // to the contract's `crm_account` (ADR-0049).
      dependsOn: ['crm_account'],
    }),

    crm_opportunity: Field.lookup('crm_opportunity', {
      label: 'Related Opportunity',
      group: 'parties',
      // Scope opportunities to the contract's account (was dead referenceFilters).
      dependsOn: ['crm_account'],
    }),

    // The company that sells (hotcrm#3066), and what the document prints about
    // it. Shown in a group of companies only; `_seller-company.ts` says when it
    // is filled and what is kept at the signature, which is Activated here. One
    // of the terms the approval decides, so it is chosen while the contract is
    // a Draft; `contract_approval_status` refuses a person's change of it while
    // the contract waits for its signature, as of the other terms.
    seller_company: sellerCompanyField('parties', P`has(previous.status) && previous.status != "draft"`, true),
    ...sellerPrintFields('parties'),
    

    // Status
    status: Field.select({
      label: 'Status',
      group: 'status',
      // Lifecycle `kind` (#2375): Activated is the contract's successful end,
      // and Expired and Terminated are its unsuccessful ones, so the record
      // path draws each from this declaration instead of guessing from the
      // value's spelling.
      options: [
        { label: 'Draft', value: 'draft', color: '#999999', kind: 'open', default: true },
        // In Approval (hotcrm#3086): the contract's approval
        // (`../flows/contract-approval.flow.ts`) is deciding it, and holds it
        // locked. Until #3086 the same stored value was "Internal Review", a
        // status a person set by hand with no approval behind it; a contract
        // still there at the upgrade goes back to Draft
        // (`scripts/backfill-contract-in-approval.ts`).
        { label: 'In Approval', value: 'in_approval', color: '#FFA500', kind: 'open' },
        // Approved, and waiting for the customer's signature (hotcrm#3086).
        // The terms are locked; uploading the signed copy activates it.
        { label: 'Pending Signature', value: 'pending_signature', color: '#3B82F6', kind: 'open' },
        { label: 'Activated', value: 'activated', color: '#00AA00', kind: 'won' },
        { label: 'Expired', value: 'expired', color: '#FF0000', kind: 'lost' },
        { label: 'Terminated', value: 'terminated', color: '#666666', kind: 'lost' },
      ],
      required: true,
      storage: { notNull: true },
      trackHistory: true,
      // Nobody types the status (hotcrm#3086): the buttons (Submit for
      // Approval, Back to Draft, Terminate), the approval's outcome and the
      // signed copy move it, and an administrator's Set Status, with a
      // reason, is the one hand entry (`../actions/contract.actions.ts`).
      // A console lock only: the API still writes it, judged by
      // `contract_approval_status` (`./contract.hook.ts`). A console create
      // leaves Status out of its payload, so the server fills it:
      // `defaultValue` is the spec's ask for a required `uiReadonly` field
      // (without one a console create fails), as on the order (#2716).
      defaultValue: 'draft',
      uiReadonly: true,
    }),

    // Who sent the contract for approval, stamped on the save that submits
    // it (`contract_approval_status`). Level 1 reads it: a sales manager's
    // submission goes to their own manager.
    submitted_by: Field.lookup('sys_user', {
      label: 'Submitted By',
      group: 'status',
      readonly: true,
    }),

    // The amount the approval decides on (hotcrm#3086), stamped on the save
    // that submits the contract: an order contract's order amount, any other
    // contract's value. The approval routes on it (over
    // CONTRACT_DIRECTOR_APPROVAL_AMOUNT adds the Sales Director) and the
    // Approval Center shows it beside each request: it is the first number in
    // `highlightFields` (hotcrm#3044), and the request's snapshot carries it
    // because it rides on the submitting write itself.
    approval_amount: Field.currency({
      label: 'Approval Amount',
      group: 'status',
      readonly: true,
      description: 'The amount the approval decides on: the order amount for an order contract, the contract value otherwise. Written when the contract is submitted.',
    }),

    // A framework agreement drafted from an order (hotcrm#3091) is approved
    // together with that order: the order needs no approval of its own, so
    // the approver reads its Total Price and its deepest discount here,
    // stamped on the save that submits the agreement
    // (`contract_approval_status`). The discount is each line's deal price
    // (its own and the order's Discount %) against the product's standard
    // price; empty when a line has none. The order confirms on the
    // approved agreement while both still hold (`sales_order_approval_status`).
    source_order_amount: Field.currency({
      label: 'Source Order Amount',
      group: 'status',
      readonly: true,
      description: 'The Total Price of the order this framework agreement was drafted from, when the agreement was submitted.',
    }),
    source_order_discount: Field.percent({
      label: 'Source Order Discount %',
      group: 'status',
      scale: 2,
      max: 100,
      readonly: true,
      description: 'The deepest discount on the source order against the standard price, when the agreement was submitted. Empty when a line has no standard price.',
    }),

    // Why an administrator set the status by hand (hotcrm#3086): Set Status
    // asks for it, and every use is in this field's and the status's
    // history, who and when.
    status_change_reason: Field.textarea({
      label: 'Status Change Reason',
      group: 'status',
      maxLength: 2000,
      trackHistory: true,
      uiReadonly: true,
      description: 'Why an administrator last set the status by hand. Written by Set Status.',
    }),
    
    // Why and when the contract was terminated (hotcrm#3279). Terminate asks
    // for the reason; on an Activated contract it arrives with the approved
    // change order, and an administrator's Set Status to Terminated copies its
    // own reason here. `contract_approval_status` requires it on the move, not
    // on the state: a contract terminated before this field has neither and
    // keeps saving.
    termination_reason: Field.textarea({
      label: 'Termination Reason',
      group: 'status',
      maxLength: 2000,
      trackHistory: true,
      uiReadonly: true,
      description: 'Why the contract was terminated. Written by Terminate.',
    }),

    terminated_on: Field.date({
      label: 'Terminated On',
      group: 'status',
      format: 'short',
      readonly: true,
      description: 'The day the contract became Terminated.',
    }),

    // Contract Terms
    contract_term_months: Field.number({
      label: 'Contract Term (Months)',
      group: 'terms',
      required: true,
      storage: { notNull: true },
      min: 1,
      // Locked once approved (hotcrm#3086), like the other terms below, and
      // still once activated (hotcrm#3220): the terms lock on activation.
      readonlyWhen: P`has(record.status) && (record.status == "activated" || record.status == "expired" || record.status == "pending_signature")`,
    }),
    
    // Dated with the year, never "Yesterday" (#2317): the term's two dates are
    // printed on the contract document (`contract_print_page`), and the
    // console's default style reads a date within a week as a relative word
    // (measured on 18.3.0: a printed contract started "Yesterday"). `short`
    // reads "Sep 14, '26", as the quote's dates do (#2370 row 9,
    // docs/developers/number-formats.md).
    //
    // The term's dates, the value and the payment terms keep their history
    // (hotcrm#2804): the record's History shows each change before and after,
    // who made it and when. On an activated contract the end date, the value
    // and the payment terms change only through an applied change order
    // (Change, `../actions/contract.actions.ts`, makes one; hotcrm#3093):
    // `readonlyWhen` holds them read-only on the form and drops a direct
    // write from any caller, and `contract_form_and_change` refuses a
    // person's direct write by name and writes the values an applied change
    // order carries.
    //
    // The terms lock on activation (the maintainer's rule of 2026-12-31,
    // hotcrm#3220): the start date, the term's months, the billing frequency,
    // the contract type and the special terms stay read-only once the
    // contract is activated, as they already were while it waited for
    // signature, and a person's direct write is refused by name, pointing to
    // Change. No change order carries them yet: they are set by the signed
    // contract.
    //
    // An Expired contract keeps the same locks (hotcrm#3220, an interim
    // choice of the coordinator's pending the maintainer's approval): it
    // stays on record as signed, and a renewal is a new contract. Terminated
    // does not, because a Draft can be terminated too.
    start_date: Field.date({
      label: 'Start Date',
      group: 'terms',
      format: 'short',
      required: true,
      storage: { notNull: true },
      trackHistory: true,
      readonlyWhen: P`has(record.status) && (record.status == "activated" || record.status == "expired" || record.status == "pending_signature")`,
    }),
    
    end_date: Field.date({
      label: 'End Date',
      group: 'terms',
      format: 'short',
      required: true,
      storage: { notNull: true },
      trackHistory: true,
      readonlyWhen: P`has(record.status) && (record.status == "activated" || record.status == "expired" || record.status == "pending_signature")`,
    }),
    
    // Financial
    //
    // An order contract's value is its order's amount (hotcrm#2804): never
    // typed, so read-only on the form whatever the status, and written by
    // `contract_form_and_change` from `order_amount` while the contract is a
    // draft, and by a change order's Take Order Amount once it is activated.
    //
    // An Other contract carries no amount, and nobody has to type one: the
    // value defaults to 0, the backfill rule's "no amount". It stays
    // `required` + NOT NULL rather than `requiredWhen` (Other exempt): the
    // platform refuses `requiredWhen` beside `storage.notNull` (ADR-0113),
    // and the installed column is NOT NULL.
    contract_value: Field.currency({ 
      label: 'Contract Value',
      group: 'value',
      min: 0,
      required: true,
      defaultValue: 0,
      storage: { notNull: true },
      trackHistory: true,
      readonlyWhen: P`(has(record.contract_form) && record.contract_form == "order") || (has(record.status) && (record.status == "activated" || record.status == "expired" || record.status == "pending_signature"))`,
      // hotcrm#3089: on a framework agreement 0 is no ceiling, not a ceiling of 0.
      description: 'On a Framework Agreement, the ceiling for the orders under it; 0 means no ceiling. Once a total is agreed, set it through Change.',
    }),

    // What was ordered under this contract (hotcrm#2804, #2807; the
    // maintainer's ruling of 2026-11-27 on hotcrm#2806): the `total_price`
    // (tax-inclusive) of its CONFIRMED and COMPLETED orders. A Draft is not
    // yet ordered and a Cancelled order never will be, so neither counts in a
    // framework contract's Order Amount, its Remaining Quota, the quota
    // warning's running total, or the contract's Unpaid and Uninvoiced (Order
    // to Cash). The same status set the account counts its orders by.
    //
    // Hidden: the record page does not apply `visibleWhen` in its detail
    // sections (measured on 18.6.0, below), so two "Order Amount" fields told
    // apart by form would both show on every contract. The one shown is
    // `order_amount_shown`, which reads this figure on a framework contract
    // and `linked_order_amount` on an order contract.
    order_amount: Field.summary({
      label: 'Order Amount',
      group: 'orders',
      scale: 2,
      readonly: true,
      hidden: true,
      visibleWhen: P`has(record.contract_form) && (record.contract_form == "order" || record.contract_form == "framework")`,
      description: 'The total of the confirmed and completed orders under this contract, tax included.',
      currencyConfig: { currencyMode: 'dynamic' },
      summaryOperations: {
        object: 'crm_sales_order',
        field: 'total_price',
        function: 'sum',
        relationshipField: 'crm_contract',
        filter: { status: { $in: ['confirmed', 'completed'] } },
      },
    }),

    // An order contract's order amount, whatever its order's status but
    // Cancelled (hotcrm#2804, kept as ruled): an order contract is drafted
    // from its order, usually a Draft, and its value follows that order while
    // the contract is a draft. The platform rewrites this roll-up whenever an
    // order under the contract changes, and that rewrite is what the draft
    // follow, Differs from the Order Amount and a change order's Take Order
    // Amount read (`contract_form_and_change`). Hidden; shown through
    // `order_amount_shown`.
    linked_order_amount: Field.summary({
      label: 'Linked Order Amount',
      group: 'orders',
      scale: 2,
      readonly: true,
      hidden: true,
      description: 'The total of the orders under this contract that are not cancelled, tax included.',
      currencyConfig: { currencyMode: 'dynamic' },
      summaryOperations: {
        object: 'crm_sales_order',
        field: 'total_price',
        function: 'sum',
        relationshipField: 'crm_contract',
        filter: { status: { $in: ['draft', 'confirmed', 'completed'] } },
      },
    }),

    // The Order Amount the record page shows: on an order contract its
    // order's amount (`linked_order_amount`, what #2804 showed), on a
    // framework contract what was ordered (`order_amount`, confirmed and
    // completed orders), on Other nothing. One field rather than two with
    // complementary `visibleWhen`, which the record page would both show.
    order_amount_shown: Field.formula({
      label: 'Order Amount',
      group: 'orders',
      returnType: 'currency',
      scale: 2,
      visibleWhen: P`has(record.contract_form) && (record.contract_form == "order" || record.contract_form == "framework")`,
      // One flat chain, each amount `dyn`, so every branch has one type.
      expression: F`has(record.contract_form) && record.contract_form == "order"
        && has(record.linked_order_amount) && record.linked_order_amount != null
        ? dyn(double(record.linked_order_amount))
        : has(record.contract_form) && record.contract_form == "framework"
          && has(record.order_amount) && record.order_amount != null
          ? dyn(double(record.order_amount))
          : dyn(null)`,
      description: "An order contract: its order's amount. A framework agreement: the confirmed and completed orders under it. Tax included.",
    }),

    // The sign the ruling asks for (hotcrm#2804): an order contract whose
    // value no longer equals its order's amount — the order changed after the
    // contract was activated, or the contract predates the rule (item 7: such
    // contracts are listed, not corrected). A sign, never a block (AGENTS.md
    // rule 8). Empty, not "No", when the two agree or on another form, so the
    // record page folds it away.
    order_amount_differs: Field.formula({
      label: 'Differs from the Order Amount',
      group: 'orders',
      returnType: 'boolean',
      // An order contract's sign only, like the Order Amount's and the
      // Remaining Quota's `visibleWhen` (hotcrm#2807). ⚠️ Measured on 18.6.0:
      // the console's synthesized record page does not apply a field's
      // `visibleWhen` in its detail sections, so the three still show, empty,
      // on a contract of another form; the condition is the metadata's to
      // state, and the renderer gap is reported upstream, not worked around.
      visibleWhen: P`has(record.contract_form) && record.contract_form == "order"`,
      // Judged only once the order amount is known: a contract that predates
      // the field holds NULL there until the roll-up is materialised. Read
      // from `linked_order_amount`, the order's amount whatever its status
      // but Cancelled (hotcrm#2806), as #2804 ruled.
      expression: F`has(record.contract_form) && record.contract_form == "order"
        && has(record.linked_order_amount) && record.linked_order_amount != null
        && double(record.linked_order_amount)
          != (has(record.contract_value) && record.contract_value != null ? double(record.contract_value) : 0.0)
        ? true : null`,
      description: "The contract value no longer equals the order's amount. Change, with Take Order Amount, makes a change order that takes the order's amount once it is approved and applied.",
    }),

    // A framework contract's quota left (hotcrm#2807): its value, the
    // ceiling, less the Order Amount above (confirmed and completed orders,
    // hotcrm#2806). The current value: a quota
    // raised or lowered by Change counts from the next read. Below zero
    // when the orders have gone over the ceiling, which is the sign that
    // stays on the record; the order's save that takes the contract over
    // warns (`crm_sales_order.framework_quota_exceeded`).
    //
    // A contract whose orders have not been counted yet (NULL roll-up, a
    // contract that predates the field until `migrate summary-nulls`) shows
    // nothing rather than its whole value as left.
    //
    // A Contract Value of 0 is no ceiling (hotcrm#3089): nothing is left to
    // count down from, so Remaining Quota is empty rather than the negative
    // Order Amount, and the order's quota rule does not warn. Empty, not the
    // word 「不限」 / Unlimited the card asks for: on 19.0.0 a `currency`
    // formula holds a number or nothing, a formula's `returnType` offers no
    // select whose option label a locale pack translates, and a field has no
    // translatable text for an empty value. The help text in the four packs
    // says what empty means here.
    remaining_quota: Field.formula({
      label: 'Remaining Quota',
      group: 'orders',
      returnType: 'currency',
      scale: 2,
      visibleWhen: P`has(record.contract_form) && record.contract_form == "framework"`,
      expression: F`has(record.contract_form) && record.contract_form == "framework"
        && has(record.order_amount) && record.order_amount != null
        && has(record.contract_value) && record.contract_value != null && double(record.contract_value) > 0.0
        ? double(record.contract_value) - double(record.order_amount)
        : null`,
      description: 'The contract value less the Order Amount. Below zero when the orders have gone over the contract value. Empty when the contract value is 0, which means no ceiling.',
    }),
    
    // No option default (hotcrm#2947 ruling 2): a drafted contract names no
    // billing frequency, so it does not claim a cadence nobody chose. The
    // person completing the contract picks one, before it is activated
    // (`activated_needs_billing_frequency` below, hotcrm#2966); the billing
    // hand-off carries whatever is there, which a contract activated before
    // that rule may hold empty.
    billing_frequency: Field.select({
      label: 'Billing Frequency',
      group: 'value',
      options: [
        { label: 'Monthly', value: 'monthly' },
        { label: 'Quarterly', value: 'quarterly' },
        { label: 'Annually', value: 'annually' },
        { label: 'One-time', value: 'one_time' },
      ],
      readonlyWhen: P`has(record.status) && (record.status == "activated" || record.status == "expired" || record.status == "pending_signature")`,
    }),
    
    payment_terms: Field.select({
      label: 'Payment Terms',
      group: 'value',
      // The list shared with Quote: an accepted quote's terms (incl.
      // due_on_receipt) must survive the copy onto the contract. That copy is
      // `quote_accepted_contract_draft` (src/sales/flows/_contract-draft.ts, for
      // that flow and the order's Draft Contract, hotcrm#2558). The
      // list's `net_30` option default applies only when the quote itself
      // carried no term, which is the intended fall-through, not a gap.
      picklist: 'payment_terms',
      // Changed only through an applied change order once activated
      // (hotcrm#2804, #3093; see the dates above).
      trackHistory: true,
      readonlyWhen: P`has(record.status) && (record.status == "activated" || record.status == "expired" || record.status == "pending_signature")`,
    }),
    
    // Renewal
    auto_renewal: Field.boolean({
      label: 'Auto Renewal',
      group: 'renewal',
      defaultValue: false,
    }),
    
    renewal_notice_days: Field.number({
      label: 'Renewal Notice (Days)',
      group: 'renewal',
      min: 0,
      // The sweep's look-ahead: a longer window would fire late (#2534).
      max: RENEWAL_LOOKAHEAD_DAYS,
      defaultValue: 30,
    }),
    
    // Legal
    contract_type: Field.select({
      label: 'Contract Type',
      group: 'basic',
      options: [
        { label: 'Subscription', value: 'subscription' },
        { label: 'Service Agreement', value: 'service' },
        { label: 'License', value: 'license' },
        { label: 'Partnership', value: 'partnership' },
        { label: 'NDA', value: 'nda' },
        { label: 'MSA', value: 'msa' },
      ],
      readonlyWhen: P`has(record.status) && (record.status == "activated" || record.status == "expired" || record.status == "pending_signature")`,
    }),
    
    // The facts of the signing: read-only on the form once the contract is
    // activated or expired (hotcrm#3220), like the signed copy below and for its reason.
    signed_date: Field.date({
      label: 'Signed Date',
      group: 'status',
      uiReadonlyWhen: P`has(record.status) && (record.status == "activated" || record.status == "expired")`,
    }),
    
    signed_by: Field.text({
      label: 'Signed By',
      group: 'status',
      maxLength: 255,
      uiReadonlyWhen: P`has(record.status) && (record.status == "activated" || record.status == "expired")`,
    }),

    // The countersigned copy the customer sends back (REQ-0008 phase 3,
    // #2317): Print Contract (`print_contract`) files the document that goes
    // out; this is what comes back, uploaded by a person who may edit the
    // contract — the sales rep of its account too, since hotcrm#3087
    // (`sales-rep.profile.ts`; until then a rep could not edit a contract,
    // hotcrm#2947). Writing it fills
    // `signed_date` when that is empty (`contract_signed_copy_date`,
    // `contract.hook.ts`).
    //
    // A TRANSITION GATE, not an invariant (AGENTS.md Metadata semantics rule
    // 7): Activated requires it. The engine refuses the write that takes a
    // contract INTO `activated` without a signed copy, an insert born
    // activated without one, and a write that clears it from an activated
    // contract — each against this field, by its label. A contract that was
    // already activated without one when this rule shipped keeps saving
    // unrelated edits, and leaves `activated` for `expired` or `terminated`
    // as before: the engine exempts a row that was already outside the
    // requirement, and neither end state is inside it.
    //
    // The read is guarded (#630): `has(record.status)` first.
    //
    // On a Pending Signature contract, the save that uploads it is the one
    // that activates the contract (hotcrm#3086, `contract_approval_status`):
    // nobody sets Activated by hand.
    //
    // Once the contract is activated the copy is not replaced (hotcrm#3220,
    // the maintainer's rule that the terms lock on activation): a
    // supplementary agreement goes on a change order. A DELIBERATE departure
    // from the `readonlyWhen` the terms use (AGENTS.md Metadata semantics rule
    // 11; pinned by `test/contract-activated-locks.test.ts`): the engine
    // judges `readonlyWhen` on the record AFTER the write too, and the save
    // that uploads this file is the one whose hook moves the status to
    // Activated, so `readonlyWhen` would drop the very upload that activates
    // the contract (and a Signed Date or Signed By typed on that save). So
    // here, and on `signed_date` and `signed_by`, the form's
    // lock is `uiReadonlyWhen` (the stored record is Activated or Expired),
    // and the server's is `contract_form_and_change`, which refuses a
    // person's change when the stored contract is already Activated or
    // Expired.
    signed_copy: Field.file({
      label: 'Signed Copy',
      group: 'status',
      requiredWhen: P`has(record.status) && record.status == "activated"`,
      uiReadonlyWhen: P`has(record.status) && (record.status == "activated" || record.status == "expired")`,
      description: 'The contract as the customer signed it. Required to activate the contract; uploading it fills Signed Date when that is empty.',
    }),
    
    document_url: Field.url({
      label: 'Contract Document',
      group: 'basic',
    }),
    
    // Terms & Conditions
    special_terms: Field.markdown({
      label: 'Special Terms',
      group: 'terms',
      readonlyWhen: P`has(record.status) && (record.status == "activated" || record.status == "expired" || record.status == "pending_signature")`,
    }),
    
    description: Field.markdown({
      label: 'Description',
      group: 'basic',
    }),

    /**
     * Which automation drafted this contract, as a stable key (#2535).
     *
     * `quote_acceptance` is stamped by every drafted contract — the flow
     * `quote_accepted_contract_draft` and the order's Draft Contract, both
     * built by `src/sales/flows/_contract-draft.ts` (hotcrm#2558) — and
     * `contract_drafted_notice`
     * (`src/sales/flows/contract-drafted-notice.flow.ts`) fires on it. The
     * provenance sentence in `description` is TEXT, written in the
     * organization's language, so it cannot be the mark: a notice that matched
     * its English opening fell silent in every other language.
     *
     * It names the automation, never the quote: a drafted contract is a
     * starting point and is deliberately not tied to its quote (#1129 ruling
     * B; the lookup #1253 described was not staged). A contract a person
     * creates carries none. `readonly` + `hidden` — the drafting flow writes as
     * `system`, which the readonly strip exempts, and the key stays out of
     * forms and pickers (the pairing `crm_account.name_normalized` uses).
     */
    automation_key: Field.text({
      label: 'Automation Key',
      group: 'status',
      description: 'Which automation drafted this contract. Written by that automation; never edit.',
      readonly: true,
      hidden: true,
      maxLength: 100,
    }),
    
    // ─── Change (hotcrm#2804, #3093) ───────────────────────────────────────
    // An activated contract changes its value, end date and payment terms
    // only through a change order (`crm_contract_change`, hotcrm#2809):
    // Change (`../actions/contract.actions.ts`) makes one, and once it is
    // approved and its supplementary agreement is uploaded, its apply writes
    // these fields AS THE SYSTEM. The status stays Activated, so renewal and
    // expiry go on as before; the order is not changed and the payment plan
    // is not re-planned.
    //
    // The reason and the agreement are what the last applied change order
    // recorded: the last one here, every one in the field history with who
    // and when, and on the change orders themselves. Neither is offered on a
    // console editing surface (`uiReadonly`, #2820; until 19 the internal
    // edit form left them out); a person's write that carries them is
    // refused by `contract_form_and_change` (hotcrm#3093).
    change_reason: Field.textarea({
      label: 'Change Reason',
      group: 'change',
      maxLength: 2000,
      trackHistory: true,
      description: 'Why the contract was last changed. Written when a change order is applied.',
      uiReadonly: true,
    }),

    change_amendment: Field.file({
      label: 'Signed Amendment',
      group: 'change',
      trackHistory: true,
      description: 'The supplementary agreement signed for the last change. Written when a change order is applied.',
      uiReadonly: true,
    }),

    // What an applied change order carries: the inputs the hook moves onto
    // the three locked fields and then clears, in the same write.
    // `readonlyWhen` drops a CALLER's write to a locked field, so the apply
    // cannot write them itself; a value the hook derives is not a caller's
    // write and is kept (the platform's sanctioned path for a conditionally
    // locked field). `hidden`: they hold nothing between changes.
    // `uiReadonly` as well (hotcrm#2947): a console lock only, like the reason
    // and the agreement above, so no editing surface — the Edit dialog's
    // whole-record fallback included — sends them back with an ordinary save.
    // Only the change order's apply (`contract_change_effect`, as the system)
    // writes them; a person's write is refused by `contract_form_and_change`
    // (hotcrm#3093).
    change_new_value: Field.currency({
      label: 'New Contract Value',
      group: 'change',
      min: 0,
      hidden: true,
      description: 'Leave empty to keep the contract value.',
      uiReadonly: true,
    }),

    change_new_end_date: Field.date({
      label: 'New End Date',
      group: 'change',
      format: 'short',
      hidden: true,
      description: 'Leave empty to keep the end date.',
      uiReadonly: true,
    }),

    change_new_payment_terms: Field.select({
      label: 'New Payment Terms',
      group: 'change',
      picklist: 'payment_terms',
      hidden: true,
      description: 'Leave empty to keep the payment terms.',
      uiReadonly: true,
    }),

    change_from_order: Field.boolean({
      label: 'Update from Order',
      group: 'change',
      defaultValue: false,
      hidden: true,
      description: "Take the order's current amount as the contract value.",
      uiReadonly: true,
    }),

    // ─── Versions (hotcrm#2809) ───────────────────────────────────────────
    // Each change order that takes effect (`crm_contract_change`, Applied)
    // is one version of the contract: the signed contract is version 1, and
    // the contract's Change Orders tab lists each one, before and after.
    // Counted from the change orders, never written, so a contract that
    // predates them reads version 1 with nothing to backfill.
    applied_change_count: Field.summary({
      label: 'Applied Changes',
      group: 'status',
      readonly: true,
      hidden: true,
      summaryOperations: {
        object: 'crm_contract_change', function: 'count', relationshipField: 'crm_contract',
        filter: { status: 'applied' },
      },
    }),

    version: Field.formula({
      label: 'Version',
      group: 'status',
      returnType: 'number',
      expression: F`has(record.applied_change_count) && record.applied_change_count != null ? 1 + int(record.applied_change_count) : 1`,
      description: 'The contract version: 1 as signed, plus one for each change order that took effect.',
    }),

    // Billing Address
    billing_address: Field.address({
      label: 'Billing Address',
      group: 'value',
    }),
  },
  
  // Database indexes
  indexes: [
    { fields: ['crm_account'] },
    { fields: ['status'] },
    { fields: ['start_date'] },
    { fields: ['end_date'] },
    { fields: ['owner_id'] },
  ],
  
  // Enable advanced features
  // API surface. History → Field.trackHistory (ADR-0052).
  enable: {
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update', 'delete'],
    // #602 — the executed contract itself. `document_url` remains the pointer
    // to an external DMS copy; this is where the file actually lives.
    // See the canonical capability note in `src/sales/objects/index.ts`.
    files: true,
  },
  
  // Validation Rules
  //
  // Predicates below are TOTAL: every `record.x` read is `has()`-guarded, so the
  // rule returns a verdict even when the merged record has no such key. See
  // AGENTS.md "Validation predicates must be TOTAL" and
  // test/object-validation-predicates.test.ts, which fails the build otherwise.
  validations: [
    sellerIsCompany,
    {
      // A framework agreement drafted from an order starts at that order's
      // Total Price (Draft Contract), which is rarely the whole agreement's
      // agreed total (hotcrm#3091). Submitting it with the two still equal
      // WARNS and goes through: a reminder, not a block. `conditional`
      // because the check reads the source order through the reference, and
      // a read through an empty reference cannot be evaluated.
      name: 'framework_total_equals_source_order',
      type: 'conditional',
      severity: 'warning',
      message: "The agreement total equals the linked order's amount.",
      when: P`has(record.crm_sales_order) && record.crm_sales_order != null`,
      then: {
        name: 'framework_total_equals_source_order_check',
        type: 'cross_field',
        fields: ['contract_value', 'crm_sales_order'],
        severity: 'warning',
        message: "The agreement total equals the linked order's amount. Confirm it is the total agreed for the whole framework agreement.",
        condition: P`has(record.contract_form) && record.contract_form == "framework"
          && has(record.status) && record.status == "in_approval"
          && (previous == null || !has(previous.status) || previous.status != "in_approval")
          && has(record.contract_value) && record.contract_value != null
          && has(record.crm_sales_order.total_price) && record.crm_sales_order.total_price != null
          && double(record.contract_value) == double(record.crm_sales_order.total_price)`,
      },
    },
    {
      name: 'end_after_start',
      type: 'script',
      severity: 'error',
      message: 'End Date must be after Start Date',
      condition: P`has(record.end_date) && record.end_date != null && has(record.start_date) && record.start_date != null && record.end_date <= record.start_date`,
    },
    {
      // hotcrm#2966 (the maintainer's ruling on the #2957 follow-ups): a
      // contract is activated with its Billing Frequency. It carries no
      // default (hotcrm#2947 ruling 2), and the billing hand-off
      // (`billing_handoff_contract_activated`) fires on this very write, so
      // without it the billing system would be handed `billing_frequency:
      // null`.
      //
      // A TRANSITION GATE (AGENTS.md Metadata semantics rule 7), in the
      // `previous` shape of the lead's `qualified_needs_qualification`: it
      // refuses only the update that CROSSES into Activated. A contract
      // already activated without a frequency keeps saving every other edit
      // and still expires or is terminated. A create, an import of a signed
      // contract included, is not a move into Activated and passes, as the
      // hand-off does not fire on one (it reads `previous`, fail-closed). A
      // bulk update (by predicate) is judged row by row: ObjectQL reads the
      // prior rows for a script rule and hands each its own `previous`
      // (measured on 19.0.0-next.5), so a bulk move into Activated without a
      // frequency is refused like a single one.
      name: 'activated_needs_billing_frequency',
      type: 'script',
      severity: 'error',
      message: 'A contract is activated with its Billing Frequency. Choose one before you set the status to Activated.',
      condition: P`has(record.status) && record.status == "activated" && (!has(record.billing_frequency) || isBlank(record.billing_frequency)) && previous != null && (!has(previous.status) || previous.status != "activated")`,
    },
    {
      // hotcrm#3086: the billing frequency is chosen before the contract goes
      // for approval. Approval locks the terms, the frequency among them, and
      // the signed copy's upload activates the contract, which
      // `activated_needs_billing_frequency` above refuses without one: a
      // contract approved without it could only go back to Draft. A
      // TRANSITION GATE, in the same `previous` shape: only the save that
      // submits is refused.
      name: 'in_approval_needs_billing_frequency',
      type: 'script',
      severity: 'error',
      message: 'Choose the Billing Frequency before you submit the contract for approval.',
      condition: P`has(record.status) && record.status == "in_approval" && (!has(record.billing_frequency) || isBlank(record.billing_frequency)) && previous != null && (!has(previous.status) || previous.status != "in_approval")`,
    },
    // NOTE: the `valid_contract_term` warning (months-between term check) was
    // dropped in the 9.8.0 upgrade — its CEL predicate used `monthsBetween()`,
    // which 9.8.0's aligned CEL stdlib (ADR-0032) no longer provides. It was a
    // non-blocking warning; the hard end-date>start-date rule above remains.
    {
      // #575 B4. Like `crm_quote`, this object shipped a lifecycle vocabulary
      // with no transition constraint and no status guard in `contract.hook.ts`
      // — so `draft → activated` was a legal move, activating an agreement that
      // never passed approval. Activation is the consequential edge here:
      // `contract_signed_date_stamp` stamps `signed_date`, `contract_on_activation`
      // promotes the account to `customer`, and the renewal flow starts counting from it.
      //
      // `error`, unlike the lead / opportunity / case / quote machines (#2192).
      // CON-002 (`docs/feature-inventory.md`) makes both end states final, and
      // at `warning` an expired contract re-activated, an activated one went
      // back to draft and a draft activated without approval, each saving with
      // 200 and feeding the account promotion and the billing hand-off. The
      // quote holds its end states with the `quote_workflow` freeze; this rule
      // is the contract's only hold. It judges a write that CHANGES `status`
      // and nothing else: an edit that leaves the status as stored, and a
      // create (no `initialStates`, so seeds and imports land in any state),
      // pass untouched, so no stored row is frozen by it.
      name: 'contract_status_progression',
      type: 'state_machine',
      severity: 'error',
      message:
        'This status change is not allowed. A contract moves Draft → In Approval → Pending Signature → Activated → Expired; In Approval and Pending Signature can go back to Draft, and any status before Expired can be Terminated. Expired and Terminated are final: a renewal is a new contract.',
      field: 'status',
      // Protocol 19 asks for an entry contract (`state-machine-no-initial-states`). Every state is listed: a
      // record (an import or an integration included) may still be created in any of them, as on 18.6.
      // Narrowing this to the first state is a product decision of its own, not part of the upgrade.
      //
      // `in_approval` is not an initial state (hotcrm#3086): it stands for an
      // open approval request, which only the save that submits a draft opens,
      // so a contract created In Approval would wait on nobody. Who may create
      // a contract in which state is `contract_approval_status`'s to judge.
      initialStates: ['draft', 'pending_signature', 'activated', 'expired', 'terminated'],
      transitions: {
        draft: ['in_approval', 'terminated'],
        // The approval approves (`pending_signature`) or sends it back: a
        // rejection or a recall returns it to Draft (hotcrm#3086).
        in_approval: ['draft', 'pending_signature', 'terminated'],
        // Uploading the signed copy activates it; Back to Draft reopens the
        // terms for a new approval.
        pending_signature: ['draft', 'activated', 'terminated'],
        // `→ expired` is the contract_expiration flow, whose own sweep filter
        // is `status: 'activated'` — nothing else ages out.
        activated: ['expired', 'terminated'],
        // Both ends are terminal: a renewal is a NEW contract (the
        // contract_renewal flow files a task, it does not revive the old row).
        expired: [],
        terminated: [],
      },
    },
  ],
  
  // Workflow Rules
  // ⚠️ No `workflows[]` here, and none is possible: object `workflows[]` were
  // removed from the platform. Field updates live in this object's `*.hook.ts`;
  // scheduled status flips and notifications live in `src/*/flows/*.flow.ts`.
});

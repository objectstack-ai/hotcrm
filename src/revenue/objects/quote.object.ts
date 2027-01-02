// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { P, cel } from '@objectstack/spec';
import { QUOTE_DISCOUNT_CEILING } from '../../sales/objects/_thresholds';
import { sellerCompanyField, sellerIsCompany, sellerPrintFields } from '../../sales/objects/_seller-company';

/**
 * Quote Object
 * Represents price quotes sent to customers
 */
export const Quote = ObjectSchema.create({
  name: 'crm_quote',
  label: 'Quote',
  pluralLabel: 'Quotes',
  icon: 'file-text',
  color: 'amber',
  // The record header draws one button (#2720 item 3): the step the quote's
  // status moves on by. Each is offered on its own status only, so the header
  // shows one of them at a time; every other action is in ⋯.
  actionLayout: {
    record: { pinned: ['submit_quote_for_review', 'mark_quote_presented', 'accept_quote'] },
  },
  description: 'Price quotes for customers',

  // A document has an owner of its own and does not follow the account
  // (hotcrm#3069 part C): a customer the whole group shares opens none of its
  // quotes. Its line items follow the quote. Who reaches whose: the note in
  // `src/sales/profiles/_company-scope.ts`.
  sharingModel: 'private',
  // The company a quote belongs to is the deal's (hotcrm#3067): a customer the
  // whole group shares keeps the company that entered it, so the customer
  // cannot say which company quotes. Read once, at create; with no deal, or a
  // deal of no company, it is the quote owner's company.
  owningCompany: { inheritFrom: ['crm_opportunity'] },
  // The record title is the name alone (#2369 row 10, ruling A): `quote_number`
  // is a list column and leads `highlightFields`, so the lookup picker shows
  // it under the name. Names may repeat, so an import cell that must name one
  // record names it by its record id.
  nameField: 'name',
  // Explicit search targets (ADR-0061): the real columns the lookup picker
  // and global search match, so the number finds the record as well as its name.
  searchableFields: ['name', 'quote_number'],
  // The record header's strip (#2369 rows 5 and 10): what the title, the name
  // alone, does not say, the number first. The quote panels
  // on an account, a contact and an opportunity keep their old columns through
  // the module's list placements on those three parents.
  // `approval_reason` and `approval_amount` (hotcrm#3207): the Approval Center
  // draws a request from its record's highlight fields, so the approver reads
  // why the quote was sent and the subtotal it was sent at first.
  highlightFields: ['quote_number', 'crm_account', 'crm_opportunity', 'status', 'approval_reason', 'approval_amount', 'total_price', 'expiration_date'],

  fieldGroups: [
    { key: 'basic',     label: 'Quote Information', icon: 'info' },
    // The quote's lines sit under its basic information, before Pricing and
    // the terms (#2720). A group with `relatedList` stands for the body table
    // of that child, at this position, and holds no fields (spec
    // `fieldGroups[].relatedList`, objectstack#27069). It names a body table
    // only: `crm_quote_line_item.crm_quote` is a master_detail link that
    // declares no `relatedList`, which this group makes its body table.
    // Declared rather than left to the default, which places a body table by
    // its own rule and changes it between releases. `amountField` names the
    // column the grid's total adds up: the lines' Total Price (hotcrm#3035;
    // spec 19.1 no longer guesses it, and 19.0's guess summed unit prices).
    { key: 'line_items', label: 'Quote Line Items', icon: 'list', relatedList: 'crm_quote_line_item', tableColumns: ['crm_product', 'quantity', 'unit_price', 'discount', 'total_price'], amountField: 'total_price' },
    { key: 'pricing',   label: 'Pricing',           icon: 'dollar-sign' },
    { key: 'terms',     label: 'Terms & Validity',  icon: 'calendar' },
    { key: 'address',   label: 'Addresses',         icon: 'map-pin', collapse: 'collapsed' },
    { key: 'system',    label: 'System',            icon: 'database', collapse: 'collapsed' },
  ],

  // The record page's tabs, in order (hotcrm#2742); the note is in
  // `src/sales/objects/account.object.ts`. The orders a quote became point
  // here through this module's own extension of the order. The quote lines
  // are not a tab: they are the `line_items` group's body table above.
  relatedLists: [
    { list: 'crm_sales_order', columns: ['order_number', 'name', 'status', 'order_date', 'total_price'] },
    'sys_attachment',
    'sys_approval_request',
    'sys_activity',
  ],

  fields: {
    // Platform ownership anchor — canonical note in `account.object.ts` (#548).
    owner_id: Field.lookup('sys_user', {
      label: 'Quote Owner',
      group: 'basic',
      system: true,
      readonly: false,
      trackHistory: true,
    }),

    // AutoNumber field
    quote_number: Field.autonumber({
      label: 'Quote Number',
      group: 'basic',
      format: 'QTE-{0000}',
    }),
    
    // Basic Information
    name: Field.text({
      label: 'Quote Name',
      group: 'basic',
      required: true,
      storage: { notNull: true },
      searchable: true,
      maxLength: 255,
    }),

    // A new owner of the account is offered the quotes the earlier one held,
    // unticked (hotcrm#3069 part C).
    crm_account: Field.masterDetail('crm_account', {
      label: 'Account',
      group: 'basic',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'cascade',
      transferBehavior: 'cascade',
    }),
    
    crm_contact: Field.lookup('crm_contact', {
      label: 'Contact',
      group: 'basic',
      // A TRANSITION GATE, not an invariant (#1017, narrowed by #2161; AGENTS.md
      // Metadata semantics rule 7). Optional at draft time. Required on the
      // write that takes the quote INTO `presented` or `accepted`, and on every
      // write while it is `presented`. Once the quote is accepted, the
      // requirement has done its job and the link may be cleared.
      //
      // quote_generation maps the opportunity's `primary_contact`, which is
      // itself optional — a flat `required: true` here meant contact-less
      // opportunities could never draft a quote at all. So the recipient is
      // nailed down by the time a quote is PRESENTED, not when it is drafted.
      // That sentence sat in this comment for the field's whole life with
      // nothing enforcing it: no rule stopped a contact-less quote reaching
      // `presented` or `accepted`, and the bill came due one object over.
      // `crm_contract.crm_contact` is `required` + `notNull`, so accepting such
      // a quote made `quote_on_accepted` fail to draft the contract — since
      // #714/#1013 that failure is honest and no longer swallows the close-won
      // leg, but the hook is `async` + `onError: 'log'`, so the accepting write
      // still answers 200 and the only evidence is a server log nobody reads.
      // `requiredWhen` moves the same refusal to the synchronous, someone-is-
      // watching moment: the rep is told on the write that turns the quote
      // outward, against the field, with the quote still editable.
      //
      // WHY THE ACCEPTED HALF STOPS AT THE ACCEPTING WRITE (#2161, the
      // maintainer's ruling A of 2026-10-19). The contract is drafted from
      // that one write (`quote_accepted_contract_draft` reads the contact off
      // it), so that is the write that needs a recipient. After it the quote is
      // settled and frozen, and #720 (maintainer, 2026-08-11) holds: "A frozen
      // record must not make the people it references undeletable." The engine
      // frees a deleted contact by writing `{ crm_contact: null }` on every
      // quote that names it (`set_null`), and while this rule also covered an
      // ALREADY-accepted quote it refused that write: measured on
      // 18.0.0-next.3, `DELETE /data/crm_contact/<id>` answered 400 "Contact is
      // required", so the person stayed undeletable, and so did the account
      // above them. Reading `previous` keeps the requirement on the write that
      // turns a quote accepted and lifts it from every write after, so both
      // rulings hold: no contract is drafted without a recipient (#1017), and
      // the person who signed can still be erased (#720). The accepted quote
      // stays, with its contact cleared — the trade #720 accepted for a closed
      // deal's `primary_contact`. `contact_integrity` (contact.hook.ts) no
      // longer counts an accepted quote for the same reason.
      //
      // WHY EXACTLY `presented` + `accepted`, and not the other two terminal
      // states. Both of those are reachable WITHOUT the quote ever being sent
      // (see the `quote_status_progression` transitions below):
      //   • `expired` — the `quote_expiration` flow sweeps on `expiration_date`
      //     alone and expires never-sent drafts as readily as presented ones.
      //     Requiring a recipient there would make a nightly system write fail
      //     on exactly the quotes that have no recipient BECAUSE nobody sent
      //     them, and the sweep's `runAs: 'system'` would not exempt it — the
      //     gate applies on write, not on actor.
      //   • `rejected` — legal straight from `in_review`, i.e. a quote killed
      //     internally before anyone saw it. Demanding a contact to file that
      //     verdict asks for a recipient the quote never had.
      // Neither state passes anything on to a contract, so neither needs one.
      //
      // ⚠️ Every read is guarded (#630), and the guards are load-bearing — the
      // same trap documented at `lead.object.ts`'s duplicate lookups. A bare
      // `record.status == "presented"` aborts with `No such key` on any merged
      // record that simply omits the column, and since 17.0.0-rc.2 the engine's
      // answer to a predicate that fails to evaluate is to REJECT the write
      // ("requiredWhen for 'crm_contact' failed to evaluate … — write
      // rejected"; before rc.2 it was skipped in silence), so an unguarded
      // read would refuse every write to such a row. `previous` is null on an
      // insert, so `previous == null` decides an insert (a quote born accepted
      // still needs its contact) before `previous.status` is read, and
      // `has(previous.status)` covers a prior row stored without it. (Measured
      // on 18.0.0-next.5: `has()` on a null `previous` also answers false, so
      // the two overlap on an insert. The explicit `previous == null` is kept:
      // it is the spelling the engine's own unevaluable-`previous` diagnostic
      // asks for, and it does not lean on that answer.)
      //
      // @objectstack 12: string[] `referenceFilters` is dead (not read by the
      // picker); `dependsOn` is the live cascading form — scopes contacts to the
      // quote's `crm_account` (ADR-0049).
      dependsOn: ['crm_account'],
      requiredWhen: P`has(record.status) && (record.status == "presented" || (record.status == "accepted" && (previous == null || !has(previous.status) || previous.status != "accepted")))`,
      description:
        'Required on the save that moves the quote to Presented or Accepted — the order takes its contact from here, and a contract drafted from the order its Primary Contact.',
    }),

    crm_opportunity: Field.lookup('crm_opportunity', {
      label: 'Opportunity',
      group: 'basic',
      // Scope opportunities to the quote's account (was dead referenceFilters).
      // It also makes the opportunity's Related → Quotes → New open with the
      // account beside the deal: the console seeds each `dependsOn` field from
      // the parent (objectstack#37246, in the pin since 19.0.0-next.3).
      dependsOn: ['crm_account'],
      // The deal's primary contact becomes the quote's contact, as Generate
      // Quote maps it (`quote_generation`). It runs on a pick and, since
      // objectstack#35050, on the New that opens with the deal prefilled
      // (hotcrm#2598). Only an empty Contact is filled: a contact the rep
      // typed first stays.
      lookupAutofill: [{ target: 'crm_contact', source: 'primary_contact' }],
    }),

    // The company that sells (hotcrm#3066), and what the document prints about
    // it. Shown in a group of companies only; `_seller-company.ts` says when it
    // is filled and what is kept at the signature, which is Accepted here. An
    // accepted quote is frozen for people (`quote_workflow`); the lock holds the
    // seller against every other writer too, beside the name that was signed.
    seller_company: sellerCompanyField('basic', P`has(previous.status) && previous.status == "accepted"`, true),
    ...sellerPrintFields('basic'),


    // Status
    status: Field.select({
      label: 'Status',
      group: 'basic',
      // `kind` (#2366 row 10): the record path draws Accepted as the quote's
      // successful end and Rejected / Expired as its unsuccessful ends, not as
      // later steps after Accepted. `test/status-option-kinds.test.ts`.
      //
      // The three settled options are offered on an EXISTING quote only
      // (#2366 row 3): `record.id` is absent on the New form, so a new quote
      // starts at Draft, In Review or Presented. The predicate is total and
      // true for every stored row, so it never refuses a write to one; the
      // refusal of a user's create at a settled status is `quote_workflow`'s
      // (`quote.hook.ts`), which names the quote and says what to do instead
      // — this option rule's own refusal is the platform's fixed "option is
      // not available". Pinned in `test/quote-settled-actions.test.ts`.
      options: [
        { label: 'Draft', value: 'draft', color: '#999999', default: true, kind: 'open' },
        { label: 'In Review', value: 'in_review', color: '#FFA500', kind: 'open' },
        { label: 'Presented', value: 'presented', color: '#4169E1', kind: 'open' },
        { label: 'Accepted', value: 'accepted', color: '#00AA00', kind: 'won', visibleWhen: P`has(record.created_at)` },
        { label: 'Rejected', value: 'rejected', color: '#FF0000', kind: 'lost', visibleWhen: P`has(record.created_at)` },
        { label: 'Expired', value: 'expired', color: '#666666', kind: 'lost', visibleWhen: P`has(record.created_at)` },
      ],
      required: true,
      storage: { notNull: true },
      trackHistory: true,
    }),

    // The quote as the customer countersigned it (REQ-0008 phase 3, #2317).
    // Print Quote (`print_quote`) downloads the document that goes out; this is
    // what comes back, uploaded by the rep while the quote is Presented.
    //
    // A TRANSITION GATE, not an invariant (AGENTS.md Metadata semantics rule
    // 7): Accepted requires it, the same way Activated requires the
    // contract's (`crm_contract.signed_copy`). The engine refuses the write
    // that takes a quote INTO `accepted` without one — the Accept button's
    // write included, which is a declarative update judged like Edit — and
    // names this field by its label. A quote already accepted without one when
    // this rule shipped is exempt (the engine passes a row that was already
    // outside the requirement), and it was frozen by `quote_workflow` before
    // and stays so.
    //
    // The read is guarded (#630): `has(record.status)` first.
    signed_copy: Field.file({
      label: 'Signed Copy',
      group: 'basic',
      requiredWhen: P`has(record.status) && record.status == "accepted"`,
      description: 'The quote as the customer signed it. Required to accept the quote.',
    }),
    
    // Dates
    quote_date: Field.date({
      label: 'Quote Date',
      group: 'terms',
      // Dated with the year, never "Yesterday" (#2370 row 9): a quote's dates
      // bound a commitment, and the console's default style read them
      // relative within a week and dropped the year for this year's dates.
      // `short` reads "Sep 14, '26" (docs/developers/number-formats.md).
      format: 'short',
      required: true,
      storage: { notNull: true },
      defaultValue: cel`today()`,
    }),
    
    // A quote is valid for 30 days from its quote date unless the rep sets
    // another date (#2060 item 7, B-11). Declared here rather than stamped by
    // `quote_workflow`, which did it until this change: measured on
    // 18.0.0-next.3, the console's New Quote form refused "Please check the
    // highlighted fields: Expiration Date" and sent nothing, because the form
    // cannot see a hook's default, while a REST insert stored quote_date + 30.
    // A runtime `defaultValue` is the one default the form reads as the
    // server's to fill ("Set automatically when saved.", no required mark on
    // create), and the engine applies it on every insert door, an import with
    // automations off and the dry-run preview included. `required` stays: an
    // update may still not clear the date.
    //
    // ⚠️ `record.quote_date` is in scope because `quote_date` is declared
    // ABOVE this field: the engine applies defaults in declaration order, so
    // a quote that names no date already holds today's here.
    // `test/form-required-server-defaults.test.ts` pins both.
    expiration_date: Field.date({
      label: 'Expiration Date',
      group: 'terms',
      format: 'short', // with the year, as `quote_date` above
      required: true,
      storage: { notNull: true },
      defaultValue: cel`addDays(record.quote_date, 30)`,
    }),
    
    // Pricing
    // `discount_amount` / `total_price` are DERIVED, so they are `readonly`
    // (#2110). Their one writer is `quote_workflow` (`quote.hook.ts`), which
    // derives both inside the write that changes an input: a create carrying a
    // `subtotal`, or an update of an unsettled quote carrying `subtotal`,
    // `discount`, `tax` or `shipping_handling`, or the roll-up of its lines
    // (`line_items_total`, from which it brings `subtotal` along). The other
    // writers reach the two figures only through it: `quote_total_rollup`
    // (`quote_line_item.hook.ts`) writes `subtotal` alone, and `quote_generation` writes `subtotal` and
    // `discount` at create.
    //
    // Why `readonly` does not freeze them (measured on 18.0.0-next.3,
    // `test/hooks-runtime.test.ts`): for a non-system caller the engine holds a
    // read-only key the CALLER sent back from the before-hooks and drops it
    // after them, on update and (since 17.4.0) on create, but it never drops a
    // key a before-hook wrote. So a person's typed figure is ignored (200, and
    // the column keeps the derived figure) while the derivation lands. A system
    // write (a seed, an import) is not stripped at all. `subtotal` stays
    // editable: on a quote with no line items it is the rep's own number.
    // The price book the quote's lines take their list price from (REQ-0009
    // phase 2, #2318). Named `crm_price_book` like every lookup on this
    // object, after its target.
    //
    // Not `required`, though every quote carries one: a lookup has no query
    // default, so a required field would make the New Quote form demand a
    // pick on every quote instead of showing the standard book. The default
    // is `quote_price_book` (`quote.hook.ts`), which writes the organization's
    // active standard book onto a quote created without one. A quote with no
    // book (one older than this field, or an organization with no standard
    // book) prices its lines from the standard book, and with none from the
    // product's own List Price (`_line-item-price-fill.ts`).
    //
    // `restrict`: a book a quote priced from is not deleted under it, so the
    // quote keeps saying where its prices came from. `price_book_standard`
    // refuses that delete first, in words. Frozen with the quote: the freeze
    // in `quote_workflow` takes every field but Internal Notes.
    crm_price_book: Field.lookup('crm_price_book', {
      label: 'Price Book',
      group: 'pricing',
      deleteBehavior: 'restrict',
      // The picker offers the books a quote can price from. A hook refuses an
      // inactive one written past the picker (`quote_price_book`).
      lookupFilters: [{ field: 'is_active', operator: 'eq', value: true }],
      description: "The price book this quote's line items take their List Price from. Left empty on a new quote, it is the standard price book.",
    }),

    subtotal: Field.currency({
      label: 'Subtotal',
      group: 'pricing',
    }),

    // The quote's lines, totalled by the platform (hotcrm#2952;
    // objectstack#39800 ruling 7449202435): a `sum` roll-up over each line's
    // stored `total_price`. Declaring it is what gives the quote's line table
    // its 合计, under the Total column and under no other.
    //
    // Its write is also how a line added to a Draft quote reaches `subtotal`
    // (hotcrm#3172, `quote_workflow`). It sits BESIDE `subtotal` and
    // `quote_total_rollup`, which stay; the roll-up does not replace them, for
    // three reasons:
    //   - `subtotal` holds a figure on a quote with no lines: typed, or seeded
    //     from the deal's amount by `quote_generation`. A roll-up over no rows
    //     holds none, and the quote's total would follow it.
    //   - `subtotal` is what `quote_workflow` derives the discount amount and
    //     the total from, in the same write, and a settled quote's `subtotal`
    //     is left alone by a system line write. The platform recomputes a
    //     roll-up on every line write, whatever the quote's status.
    //   - `quote_total_rollup` also refuses a person's line written onto a
    //     quote that settled meanwhile (#2503); that refusal is not a total.
    // Both read the same lines through the same expression, so on a quote with
    // lines the two agree (`test/line-amount-rollup.test.ts`).
    line_items_total: Field.summary({
      label: 'Line Items Total',
      group: 'pricing',
      scale: 2,
      readonly: true,
      currencyConfig: { currencyMode: 'dynamic' },
      description: "The sum of this quote's line totals, before the quote's own discount, tax and shipping.",
      summaryOperations: { object: 'crm_quote_line_item', field: 'total_price', function: 'sum', relationshipField: 'crm_quote' },
    }),

    discount: Field.percent({
      label: 'Discount %',
      group: 'pricing',
      scale: 2,
      min: 0,
      max: 100,
    }),
    
    // ─── Discount approval (#2751, the maintainer's ruling A of 2026-11-25) ──
    //
    // A quote needs approval before it is presented when its discount against
    // the list price is over `QUOTE_DISCOUNT_APPROVAL_PERCENT`, or cannot be
    // judged, or its subtotal is above the opportunity's approved amount
    // (hotcrm#3207, #3208: `quote_approval_status`, `quote.approval.hook.ts`).
    // The fields below and the approval fields after them are what that
    // approval reads and writes; none of them is typed by a person.
    //
    // The deepest line Discount %, rolled up by the platform from the lines
    // (`summaryOperations`, `max`). Shown on the quote; since hotcrm#3208 the
    // approval reads each line's effective discount instead.
    max_line_discount: Field.summary({
      label: 'Highest Line Discount %',
      group: 'pricing',
      scale: 2,
      readonly: true,
      description: 'The deepest discount on any of this quote\'s line items.',
      summaryOperations: { object: 'crm_quote_line_item', field: 'discount', function: 'max', relationshipField: 'crm_quote' },
    }),

    // Where the quote's discount approval stands: the approval node's mirror
    // (`approvalStatusField` in `quote_discount_approval`), so `pending`,
    // `approved` and `rejected` are written by the platform as the request
    // opens and is decided. `not_required` is every quote that was never sent
    // for one, including each quote at or under the line, which keeps today's
    // path: Submit for Review, then Mark Presented, with no approver.
    discount_approval_status: Field.select({
      label: 'Discount Approval',
      group: 'pricing',
      readonly: true,
      defaultValue: 'not_required',
      options: [
        { label: 'Not Required', value: 'not_required', default: true },
        { label: 'Pending', value: 'pending', color: '#FFA500' },
        { label: 'Approved', value: 'approved', color: '#00AA00' },
        { label: 'Rejected', value: 'rejected', color: '#FF0000' },
      ],
    }),

    // The deepest discount the approval approved, stamped by
    // `quote_approval_status` when the approval is granted (hotcrm#3208 rule
    // 5): the deepest effective discount of the quote's lines against their
    // list price, the quote's own Discount % included; when it could not be
    // judged, the quote's own Discount %. The approval covers that discount and no deeper one, so a
    // quote whose discount grows after it is approved is not presented on the
    // old approval.
    //
    // In percentage points, as the two discounts it is compared with: `max: 100`
    // is the platform's statement of that scale (`percentScaleOf`). Without it
    // the field read as a fraction, and an approved 35 drew as `3,500.00%` on
    // the record page beside Discount % `35.00%` (hotcrm#2920).
    approved_discount: Field.percent({
      label: 'Approved Discount %',
      group: 'pricing',
      scale: 2,
      max: 100,
      readonly: true,
      description: 'The deepest discount against the list price that the last approval approved. A deeper one needs a new approval.',
    }),

    // ─── Quote approval (hotcrm#3207, #3208) ─────────────────────────────
    //
    // Stamped by `quote_approval_status` (`quote.approval.hook.ts`) on the
    // save that submits the quote for review, and read by the approval
    // (`quote_discount_approval`) and the approver. None is typed by a person.
    approval_reason: Field.select({
      label: 'Approval Reason',
      group: 'pricing',
      multiple: true,
      readonly: true,
      options: [
        { label: 'Discount over 30%', value: 'discount_over' },
        // hotcrm#3208 rule 4, the card's 「没有标准价，无法判断折扣」.
        { label: 'No standard price, the discount cannot be judged', value: 'discount_unknown' },
        { label: "Subtotal above the opportunity's approved amount", value: 'over_approved_amount' },
      ],
      description: 'Why the quote needs approval. Written when it is submitted for review; empty when it needs none.',
    }),

    // The Subtotal the approval decides on; over 500,000 adds the Sales
    // Director. Empty when the quote needs no approval: the flow's start
    // condition reads it.
    approval_amount: Field.currency({
      label: 'Approval Amount',
      group: 'pricing',
      readonly: true,
      description: 'The subtotal the quote was submitted for approval at. Empty when it needed no approval.',
    }),

    // The deepest effective discount of the quote's lines against their list
    // price, as submitted (hotcrm#3208); empty when it cannot be judged.
    approval_discount: Field.percent({
      label: 'Effective Discount %',
      group: 'pricing',
      scale: 2,
      max: 100,
      readonly: true,
      description: "The deepest discount of any line against its list price, taking the line's and the quote's discount, when the quote was submitted. Empty when a line has no list price or the quote has no lines.",
    }),

    // What the subtotal was compared with: the opportunity's Approved Amount,
    // or 0 when the opportunity was never approved.
    opportunity_approved_amount: Field.currency({
      label: 'Opportunity Approved Amount',
      group: 'pricing',
      readonly: true,
      description: "The opportunity's approved amount when the quote was submitted: 0 when the opportunity was not approved.",
    }),

    // The Subtotal the last approval approved. A quote revised within it and
    // within the Approved Discount % needs no new approval.
    approved_subtotal: Field.currency({
      label: 'Approved Subtotal',
      group: 'pricing',
      readonly: true,
      description: 'The subtotal the last approval approved. A higher subtotal needs a new approval.',
    }),

    // ─── Printing (hotcrm#3209) ──────────────────────────────────────────
    //
    // Whether Print Quote is offered, written by `quote_approval_status`
    // (`quote.approval.hook.ts`) on every write that can change it and read by
    // `print_quote`'s `visible` (`../actions/quote.actions.ts`). The two holds
    // are the card's own sentences, so the record says why the button is not
    // there. Hiding the button is what was ruled (「页面和列表上看不到打印按钮就够了」,
    // 2026-12-30): the print door itself is not refused. A quote saved before
    // this field existed holds no value and keeps its button until its next
    // price, approval or opportunity change, unless its quote approval is
    // pending.
    print_status: Field.select({
      label: 'Print Status',
      group: 'pricing',
      readonly: true,
      options: [
        { label: 'Can be printed', value: 'printable', color: '#00AA00' },
        { label: 'The opportunity this quote belongs to must be approved before the quote can be printed.', value: 'opportunity_unapproved', color: '#FFA500' },
        { label: 'This quote must be approved before it can be printed.', value: 'quote_unapproved', color: '#FFA500' },
      ],
      description: 'Whether Print Quote is offered on this quote. A quote whose opportunity needs its Large Deal Approval, or that needs a quote approval it does not have, is printed once that approval is granted.',
    }),

    // The quote's mirror of its opportunity's Large Deal Approval (hotcrm#3209):
    // Yes while the opportunity is open, at or over the large-deal line and not
    // approved. Written with Print Status, and again when the opportunity
    // changes (`quote_print_status_sync`, `../flows/`).
    opportunity_needs_approval: Field.boolean({
      label: 'Opportunity Awaiting Approval',
      group: 'pricing',
      readonly: true,
      description: "Yes while the quote's opportunity needs its Large Deal Approval and does not have it yet.",
    }),

    // Who submitted the quote for approval: a sales manager's quote goes to
    // their direct manager.
    submitted_by: Field.lookup('sys_user', {
      label: 'Submitted By',
      group: 'pricing',
      readonly: true,
      description: 'Who submitted the quote for approval.',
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
    
    // Terms
    payment_terms: Field.select({
      label: 'Payment Terms',
      group: 'terms',
      // The list shared with Contract (#490) —
      // `src/sales/picklists/payment_terms.picklist.ts`.
      picklist: 'payment_terms',
    }),
    
    shipping_terms: Field.text({
      label: 'Shipping Terms',
      group: 'terms',
      maxLength: 255,
    }),
    
    // Billing & Shipping Address
    billing_address: Field.address({
      label: 'Billing Address',
      group: 'address',
    }),

    shipping_address: Field.address({
      label: 'Shipping Address',
      group: 'address',
    }),
    
    // Notes
    description: Field.markdown({
      label: 'Description',
      group: 'basic',
    }),
    
    internal_notes: Field.textarea({
      label: 'Internal Notes',
      group: 'system',
    }),
  },
  
  // Database indexes
  indexes: [
    { fields: ['crm_account'] },
    { fields: ['crm_opportunity'] },
    { fields: ['crm_price_book'] },
    { fields: ['owner_id'] },
    { fields: ['status'] },
    { fields: ['quote_date'] },
  ],
  
  // A settled quote (Accepted, Rejected, Expired) offers no Edit (#2366 row 2).
  // `quote_workflow` (`quote.hook.ts`) refuses a user's edit of one, so the
  // button only led to a form that was refused at save. The guard is the
  // hook's; this is the courtesy half. What a settled quote still takes —
  // Internal Notes, and a Rejected quote's move back to Draft — stays open to
  // the API, and the move is the `revise_quote` action
  // (`src/revenue/actions/quote.actions.ts`). The predicate is total: an
  // absent status (the page's first render) offers Edit, as before. The same
  // predicate gates New on the quote's line items, in
  // `quote_line_item.object.ts`. Pinned in `test/quote-settled-actions.test.ts`.
  //
  // Change Owner is offered (#2697): a quote has a real owner, the rep who
  // prepares it.
  userActions: {
    edit: {
      visibleWhen: P`!(has(record.status) && (record.status == "accepted" || record.status == "rejected" || record.status == "expired"))`,
    },
    transfer: true,
  },

  // Enable advanced features
  // API surface. History → Field.trackHistory (ADR-0052).
  enable: {
    apiEnabled: true,
    // `bulk` (#2720): a quote saved together with its lines is one
    // `POST /api/v1/batch`; the full note is on `crm_opportunity`.
    apiMethods: ['get', 'list', 'create', 'update', 'delete', 'bulk'],
    // #602 — the generated quote PDF and the customer's countersigned copy.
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
      name: 'expiration_after_quote',
      type: 'script',
      severity: 'error',
      message: 'Expiration Date must be after Quote Date',
      condition: P`has(record.expiration_date) && record.expiration_date != null && has(record.quote_date) && record.quote_date != null && record.expiration_date <= record.quote_date`,
    },
    {
      // #599. The only discount constraint this object ever had was the field's
      // own `max: 100` — the arithmetic domain of a percentage — so a rep could
      // put 90% off a $99K deal on a quote and nothing anywhere objected: the
      // approval flow keys on the opportunity's AMOUNT, and $99K is under the
      // large-deal line. This is the policy ceiling that constraint never was.
      //
      // ⚠️ A predicate of `record.discount > 100` here would be DEAD: field-level
      // bounds are evaluated BEFORE object validations, so `discount: 150` is
      // already refused by `max: 100` with `code: 'max_value'` and the message
      // "Discount % must be ≤ 100", and the rule's own message is unreachable on
      // every input that could reach it.
      //
      // ### Why a script validation and not a lower `max` on the field
      //
      // This is an INVARIANT — "a quote's discount may never exceed the
      // ceiling" — not a transition condition, and #1069 is open on exactly
      // that distinction for `requiredWhen`. Both instruments were measured
      // against a row stored above the ceiling before the rule existed
      // (`test/quote-discount-ceiling.test.ts` runs the measurement):
      //
      //   Field.percent({ max: 60 })   legacy row, unrelated edit → ADMITTED
      //   this rule                    legacy row, unrelated edit → REFUSED
      //
      // A field bound checks the value being WRITTEN; a script validation is
      // evaluated against the MERGED record on every write. So `max` carries
      // the same silent legacy hole #1069 describes, in a second instrument,
      // and the rule does not. The cost of the invariant, stated rather than
      // hidden: an over-ceiling row is frozen to everything except the repair —
      // bringing the discount back under the ceiling is admitted, and is an
      // ordinary edit. HotCRM ships no such row (deepest seeded discount: 20%).
      //
      // `max: 100` stays on the field as the domain of a percentage. The policy
      // number lives in `_thresholds.ts`, interpolated into both the predicate
      // and the message so the two cannot disagree.
      name: 'discount_within_ceiling',
      type: 'script',
      severity: 'error',
      message: `Discount cannot exceed ${QUOTE_DISCOUNT_CEILING}%`,
      condition: P`has(record.discount) && record.discount != null && record.discount > ${QUOTE_DISCOUNT_CEILING}`,
    },
    // `discount_approval_before_presented` is retired (hotcrm#3207, #3208): the
    // gate on presenting a quote now reads the discount against each line's
    // list price and the subtotal against the opportunity's approved amount,
    // which a predicate on this record cannot compute. It is
    // `quote_approval_status` (`quote.approval.hook.ts`), for every door.
    {
      // #575 B4. `crm_quote` had a full lifecycle vocabulary and no transition
      // constraint whatsoever — nor a status guard in `quote.hook.ts` — so a
      // quote could go straight from `draft` to `accepted`, which in CPQ terms
      // is a signed number nobody sent. `warning` severity matches the lead /
      // opportunity / case machines: it flags the jump on the record without
      // blocking a support-driven correction.
      //
      // `draft → presented` is NOT an edge (again). REQ-0008 phase 1 (#2312)
      // added it for `quote_print_presented`, which presented a quote when its
      // printed PDF was filed. Since 19.0.0-next.4 a print files nothing
      // (objectstack#39076), and the maintainer retired that flow (PR #2948,
      // 「删掉那条流程。」): Mark Presented, offered on In Review, is the one
      // way a quote is presented, so a Draft goes through review first.
      name: 'quote_status_progression',
      type: 'state_machine',
      severity: 'warning',
      // The path in business words, by the status labels (#2371 row 7). It
      // read "Invalid quote status transition", naming neither the move nor
      // the moves allowed. A state-machine message takes no holes on 18.2.0,
      // so it cannot name THIS move's two statuses; the response's
      // `constraint` carries `from` / `to`, and the console shows only this
      // sentence. So it states the whole graph below, as
      // `contract_status_progression` does. Each locale pack restates it with
      // its own option labels, held to them by `test/refusal-labels.test.ts`.
      message:
        "This status change is off the quote's usual path: Draft → In Review → Presented → Accepted. In Review can also go back to Draft or be Rejected, Presented can go back to Draft or be Rejected, and a Rejected quote returns to Draft. Draft, In Review or Presented can become Expired. Accepted and Expired are final.",
      field: 'status',
      // Protocol 19 asks for an entry contract (`state-machine-no-initial-states`). Every state is listed: a
      // record (an import or an integration included) may still be created in any of them, as on 18.6.
      // Narrowing this to the first state is a product decision of its own, not part of the upgrade.
      initialStates: ['draft', 'in_review', 'presented', 'accepted', 'expired', 'rejected'],
      transitions: {
        // `→ expired` is legal from every UNSETTLED state: the quote_expiration
        // flow sweeps on `expiration_date` alone and expires drafts that were
        // never sent as readily as presented ones.
        draft: ['in_review', 'expired'],
        in_review: ['draft', 'presented', 'rejected', 'expired'],
        // `→ draft` is Revise (hotcrm#3207 rule 7): the customer counters, and the
        // quote is changed and submitted again.
        presented: ['draft', 'accepted', 'rejected', 'expired'],
        // `accepted` and `expired` are terminal, and not only by convention —
        // `quote_workflow` in quote.hook.ts freezes both, allowing edits
        // to `internal_notes` and nothing else.
        accepted: [],
        expired: [],
        // A rejected quote is frozen like an accepted one (#2366), except
        // that its `status` stays open beside Internal Notes: **Revise**
        // takes it back to `draft`, where the rep changes the numbers and
        // re-issues it.
        rejected: ['draft'],
      },
    },
  ],
  
  // Workflow Rules
  // ⚠️ No `workflows[]` here, and none is possible: object `workflows[]` were
  // removed from the platform. Field updates live in this object's `*.hook.ts`;
  // scheduled status flips and notifications live in `src/*/flows/*.flow.ts`.
});

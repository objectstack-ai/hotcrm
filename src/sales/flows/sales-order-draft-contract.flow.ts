// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel, expression, tmpl } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { contractDraftGraph } from './_contract-draft';
import { Contract } from '../objects/contract.object';
type Flow = Automation.Flow;

/**
 * Draft Contract — the order's contract, drafted on demand (REQ-0010 rule 2,
 * hotcrm#2558).
 *
 * An accepted quote no longer drafts a contract by itself: a product sale
 * needs none. Where the sale does need one (a subscription, project services),
 * the rep opens the order and runs Draft Contract (`draft_contract`,
 * `../actions/sales_order.actions.ts`), chooses its form (hotcrm#2961, below),
 * and it drafts the contract the automatic draft drafts — the same type,
 * term, defaults and field values, built by the same definition
 * (`./_contract-draft.ts`) — from the order, at the order's total, and names
 * it on the order. The button is offered only while the
 * order names no contract; an order placed under an existing framework
 * contract just names that one, and is never offered a second. A cancelled
 * order is not offered it either (hotcrm#2756): its sale is off, and a
 * contract drafted for it would be paperwork for nothing.
 *
 * ## Two flows, because only the contract insert is elevated (AGENTS.md rule 9)
 *
 * An order contract is never a person's insert (`contract_form_and_change`
 * refuses Order to everyone, hotcrm#2804): it is the order's paperwork, and
 * its value is the order's. A sales rep may create a framework agreement or
 * another contract by hand since hotcrm#3087, but not this one. So this
 * screen flow runs AS THE PERSON
 * (`runAs: 'user'`) and reads the order with their own access — an order they
 * cannot open is refused here, and nothing is written — and the one write they
 * could not make is `sales_order_draft_contract_write`, a dedicated
 * `runAs: 'system'` flow called through a `subflow` node. That flow can be
 * started by no other door (objectstack#22310): only a parent's `subflow`
 * node reaches it, and this parent hands it the order it just read.
 *
 * The callee also names the contract on the order, in the same elevated run —
 * for a framework agreement too, whose order link a person could not make
 * while the contract is a Draft (hotcrm#2917 judges a person's link only).
 * A flow carries no transaction (ADR-0077): drafted by the system and linked
 * by the person, a person who can read the order but not edit it would leave
 * a contract no order names. The action is offered only to a person who may
 * edit orders.
 *
 * ## Refused before anything is written
 *
 * Four `end` refusals, each saying that no contract was drafted: the order is
 * gone or out of reach; it is cancelled (hotcrm#2756: the button is not drawn
 * there, but a REST trigger, or a page left open while another person
 * cancelled the order, still reaches this door); it already names a contract
 * (a second click, or an order under a framework contract); it has no contact
 * — `crm_contract` requires a primary contact, which an order may leave
 * empty. Translated as `refusals.<node>.message` in the packs.
 *
 * Cancelled and In Approval are refused by status (`refuse_in_approval`,
 * hotcrm#3090: the order's approval holds it locked, so the draft could not
 * be named on it). Draft, Confirmed and Completed orders all draft, as before.
 *
 * ## An account Pending or Rejected in approval gets no contract (hotcrm#2981)
 *
 * While the order's account is Pending or Rejected in account approval, no
 * new contract is created for it (`contract_account_approval`,
 * `../objects/contract.hook.ts`). Here that is said before the form question,
 * as two more `end` refusals carrying the gate's own sentences
 * (`refuse_account_pending`, `refuse_account_rejected`), so the person reads
 * why, in their language, and the run ends refused rather than failing at
 * the insert. The account's approval is read as the system, the way the gate
 * reads it, by `sales_order_draft_contract_account`, a dedicated
 * `runAs: 'system'` callee reached only through the `subflow` node
 * `read_account`; it answers the verdict and nothing else, so nothing the
 * person could not read about the account reaches the run. The hook stays
 * the backstop: an account sent back to approval while the form is open is
 * still refused at the insert.
 *
 * ## The form is asked first, and that screen is the confirmation (hotcrm#2961)
 *
 * A first order often comes before a contract the parties already know more
 * orders will follow. So the run, once the order passes the refusals, pauses
 * on `choose_form`: Order Contract (the default, exactly the draft this flow
 * always made) or Framework Agreement (`contract_form: 'framework'`, the
 * same draft, its value this order's total as a starting cap a person may
 * change). The screen says where the amount comes from, so it replaces the
 * action's `confirmText` (hotcrm#2914): one dialog, not two. Nothing is
 * written before it is submitted; its Cancel, or closing it, leaves a paused
 * run that wrote nothing.
 *
 * The screen can stay open while another person drafts the order's contract
 * or cancels the order, so the order is read again after it (`reread_order`,
 * as the person) and judged by the same four refusals (`REFUSE` below) before
 * the write: one set of conditions, two decisions. Both are `decision` nodes,
 * not conditionals off the reads, because a screen is among their targets
 * (the objectstack#38970 parse rule, see
 * `src/revenue/flows/quote-generation.flow.ts` `check_copied`).
 *
 * Afterwards the run pauses on a result screen, one per form, that says the
 * contract was CREATED and is saved — closing it undoes nothing — with an
 * Open Contract link to it, and the person is also told by
 * `contract_drafted_notice`, as for every drafted contract. The screen's one
 * button is the platform's fixed finish button: a screen node names no
 * buttons, so the link carries the open-the-contract step.
 */

// The order as read, every field read led by its own `has()` (a raw row is
// sparse). `get_order` and `reread_order` both bind `orderRecord` — the row,
// or `null` — on every path into the decisions that read these.
const FOUND = 'has(vars.orderRecord) && vars.orderRecord != null';
// Cancelled, or In Approval (hotcrm#3090): an order its approval holds
// locked cannot be named on the draft. Both refused before anything is written.
const CANCELLED_ONLY = 'has(vars.orderRecord.status) && vars.orderRecord.status == "cancelled"';
const IN_APPROVAL = 'has(vars.orderRecord.status) && vars.orderRecord.status == "in_approval"';
const CANCELLED = `(${CANCELLED_ONLY} || ${IN_APPROVAL})`;
const HAS_CONTRACT = 'has(vars.orderRecord.crm_contract) && vars.orderRecord.crm_contract != null && vars.orderRecord.crm_contract != ""';
const HAS_CONTACT = 'has(vars.orderRecord.crm_contact) && vars.orderRecord.crm_contact != null && vars.orderRecord.crm_contact != ""';
/** The account's approval as `read_account` answers it (hotcrm#2981): `verdict` exactly; anything else passes. */
const ACCOUNT_IS = (verdict: 'pending' | 'rejected'): string =>
  `has(vars.accountCheck) && vars.accountCheck != null && has(vars.accountCheck.approvalStatus) && vars.accountCheck.approvalStatus == "${verdict}"`;

/**
 * The four refusals and the way on, as complementary conditionals off
 * `decision` — exactly one holds: missing, else cancelled, else already under
 * a contract, else without a contact, else `next`.
 */
const REFUSE = (decision: string, prefix: string, next: string): Flow['edges'] => [
  { id: `${prefix}1`, source: decision, target: 'refuse_missing', type: 'conditional', condition: P`vars.orderRecord == null`, label: 'Not found' },
  { id: `${prefix}2`, source: decision, target: 'refuse_cancelled', type: 'conditional', label: 'Cancelled', condition: expression(`${FOUND} && ${CANCELLED_ONLY}`, 'cel') },
  { id: `${prefix}2a`, source: decision, target: 'refuse_in_approval', type: 'conditional', label: 'In Approval', condition: expression(`${FOUND} && ${IN_APPROVAL}`, 'cel') },
  {
    id: `${prefix}3`, source: decision, target: 'refuse_has_contract', type: 'conditional', label: 'Has a contract',
    condition: expression(`${FOUND} && !(${CANCELLED}) && ${HAS_CONTRACT}`, 'cel'),
  },
  {
    id: `${prefix}4`, source: decision, target: 'refuse_no_contact', type: 'conditional', label: 'No contact',
    condition: expression(`${FOUND} && !(${CANCELLED}) && !(${HAS_CONTRACT}) && !(${HAS_CONTACT})`, 'cel'),
  },
  {
    id: `${prefix}5`, source: decision, target: next, type: 'conditional', label: 'Draft',
    condition: expression(`${FOUND} && !(${CANCELLED}) && !(${HAS_CONTRACT}) && ${HAS_CONTACT}`, 'cel'),
  },
];

/**
 * The two forms Draft Contract offers: `crm_contract.contract_form`'s own
 * options, read off the object (#490), less Other — a contract with no
 * amount is no order's contract.
 */
const FORM_OPTIONS = Contract.fields.contract_form.options!
  .filter(({ value }) => value === 'order' || value === 'framework')
  .map(({ label, value }) => ({ label, value }));

export const SalesOrderDraftContractFlow: Flow = {
  name: 'sales_order_draft_contract',
  label: 'Draft Contract from Order',
  description: "Draft the order's contract — an order contract at the order's total, or a framework agreement starting at it; a 12-month subscription for the rep to complete and submit for approval — and name it on the order.",
  type: 'screen',
  status: 'active',
  runAs: 'user',
  variables: [
    // MUST be `recordId` — the console's flow-action trigger seeds only that
    // name ({ recordId, objectName }).
    { name: 'recordId', type: 'text', isInput: true, isOutput: false },
    // The form chosen on `choose_form`: `order` or `framework`. Declared
    // with a default, so it is bound on every path to `check_form`.
    { name: 'contractForm', type: 'text', isInput: true, isOutput: false, defaultValue: 'order' },
  ],
  nodes: [
    { id: 'start', type: 'start', label: 'Start', config: { objectName: 'crm_sales_order' } },
    {
      // As the person: an order they cannot read binds `null`.
      id: 'get_order', type: 'get_record', label: 'Get Order',
      config: { objectName: 'crm_sales_order', filter: { id: cel`recordId` }, outputVariable: 'orderRecord' },
    },
    { id: 'check_order', type: 'decision', label: 'Order Can Take a Contract?' },
    {
      id: 'refuse_missing', type: 'end', label: 'Order Not Found',
      config: { outcome: 'refused', message: 'This order no longer exists, or you cannot open it. No contract was drafted.' },
    },
    {
      id: 'refuse_cancelled', type: 'end', label: 'Order Is Cancelled',
      config: { outcome: 'refused', message: 'This order is cancelled. No contract was drafted.' },
    },
    {
      id: 'refuse_in_approval', type: 'end', label: 'Order Is In Approval',
      config: { outcome: 'refused', message: 'This order is In Approval, so it is locked until its approval decides it. No contract was drafted.' },
    },
    {
      id: 'refuse_has_contract', type: 'end', label: 'Order Already Has a Contract',
      config: { outcome: 'refused', message: 'This order already names its contract. No contract was drafted.' },
    },
    {
      id: 'refuse_no_contact', type: 'end', label: 'Order Has No Contact',
      config: { outcome: 'refused', message: 'A contract names its primary contact: add a contact to the order first. No contract was drafted.' },
    },
    {
      // The account's approval, read as the system (hotcrm#2981): see the header.
      id: 'read_account', type: 'subflow', label: 'Read the Account\'s Approval',
      config: {
        flowName: 'sales_order_draft_contract_account',
        // ⛔ Only ever the account of the order this run just read as the person.
        input: { accountId: cel`orderRecord.crm_account` },
        outputVariable: 'accountCheck',
      },
    },
    { id: 'check_account', type: 'decision', label: 'Account Approved?' },
    {
      // The sentences are `contract_account_approval`'s own, word for word.
      id: 'refuse_account_pending', type: 'end', label: 'Account Pending Approval',
      config: { outcome: 'refused', message: 'This account has not passed account approval yet, so a contract cannot be created for it. Ask the approver to decide it in the approval inbox, then try again.' },
    },
    {
      id: 'refuse_account_rejected', type: 'end', label: 'Account Approval Rejected',
      config: { outcome: 'refused', message: 'This account\'s approval was rejected. Correct the account\'s details and resubmit it for approval.' },
    },
    {
      // The question, and the confirmation (hotcrm#2914, hotcrm#2961).
      // Translated as `screens.choose_form` in the packs.
      id: 'choose_form', type: 'screen', label: 'Choose the Contract Form',
      config: {
        title: 'Draft Contract',
        description: "Draft a contract from order {{ orderRecord.order_number }}. Order Contract: covers this order only, and its value is the order total. Framework Agreement: later orders of the same account can also go under it once it is activated, and this order is approved with it. The agreement total defaults to this order's amount; enter the total agreed for the whole framework agreement.",
        fields: [
          { name: 'contractForm', label: 'Contract Form', type: 'select', required: true, defaultValue: 'order', options: FORM_OPTIONS },
        ],
      },
    },
    {
      // Again, as the person, after the screen: see "The form is asked first".
      id: 'reread_order', type: 'get_record', label: 'Get Order Again',
      config: { objectName: 'crm_sales_order', filter: { id: cel`recordId` }, outputVariable: 'orderRecord' },
    },
    { id: 'recheck_order', type: 'decision', label: 'Order Can Still Take a Contract?' },
    {
      id: 'draft', type: 'subflow', label: 'Draft the Contract',
      config: {
        flowName: 'sales_order_draft_contract_write',
        // ⛔ Only ever the order this run just read as the person, and the
        // form the person chose.
        input: { orderId: cel`orderRecord.id`, contractForm: cel`contractForm` },
        outputVariable: 'drafted',
      },
    },
    { id: 'check_form', type: 'decision', label: 'Which Form?' },
    {
      id: 'result', type: 'screen', label: 'Contract Created',
      config: {
        title: 'Contract Created',
        description: 'A draft contract was created from order {{ orderRecord.order_number }} and named on the order. It is saved: closing this window does not undo it. The term, the dates and the type are placeholders: complete them on the contract and submit it for approval.',
        fields: [
          { name: 'contractLink', label: 'Open Contract', type: 'record_link', reference: 'crm_contract', defaultValue: cel`drafted.contractId` },
        ],
      },
    },
    {
      // Translated as `screens.result_framework` in the packs.
      id: 'result_framework', type: 'screen', label: 'Framework Agreement Created',
      config: {
        title: 'Framework Agreement Created',
        description: "A draft framework agreement was created from order {{ orderRecord.order_number }}, and this order is placed under it. It is saved: closing this window does not undo it. The agreement total defaults to this order's amount; enter the total agreed for the whole framework agreement. Complete it and submit it for approval: this order is approved with it and can then be confirmed; once it is activated, later orders of the same account can be linked to this contract.",
        fields: [
          { name: 'contractLink', label: 'Open Contract', type: 'record_link', reference: 'crm_contract', defaultValue: cel`drafted.contractId` },
        ],
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'get_order', type: 'default' },
    { id: 'e2', source: 'get_order', target: 'check_order', type: 'default' },
    ...REFUSE('check_order', 'e3_', 'read_account'),
    { id: 'e3a', source: 'read_account', target: 'check_account', type: 'default' },
    {
      id: 'e3b', source: 'check_account', target: 'refuse_account_pending', type: 'conditional', label: 'Pending',
      condition: expression(`${ACCOUNT_IS('pending')}`, 'cel'),
    },
    {
      id: 'e3c', source: 'check_account', target: 'refuse_account_rejected', type: 'conditional', label: 'Rejected',
      condition: expression(`${ACCOUNT_IS('rejected')}`, 'cel'),
    },
    {
      id: 'e3d', source: 'check_account', target: 'choose_form', type: 'conditional', label: 'Approved or empty',
      condition: expression(`!(${ACCOUNT_IS('pending')}) && !(${ACCOUNT_IS('rejected')})`, 'cel'),
    },
    { id: 'e4', source: 'choose_form', target: 'reread_order', type: 'default' },
    { id: 'e5', source: 'reread_order', target: 'recheck_order', type: 'default' },
    ...REFUSE('recheck_order', 'e6_', 'draft'),
    { id: 'e7', source: 'draft', target: 'check_form', type: 'default' },
    // `contractForm` is bound by its declared default and the screen's
    // answer; anything but `framework` drafted an order contract.
    { id: 'e8', source: 'check_form', target: 'result_framework', type: 'conditional', condition: P`vars.contractForm == "framework"`, label: 'Framework Agreement' },
    { id: 'e9', source: 'check_form', target: 'result', type: 'conditional', condition: P`vars.contractForm != "framework"`, label: 'Order Contract' },
    { id: 'e10', source: 'result', target: 'end', type: 'default' },
    { id: 'e11', source: 'result_framework', target: 'end', type: 'default' },
  ],
};

/**
 * The elevated half of Draft Contract: the contract insert, and the order's
 * link to it. See `SalesOrderDraftContractFlow` for why it is a flow of its
 * own and why the link is here.
 *
 * The contract is the shared draft (`./_contract-draft.ts`), as an order
 * contract naming this order (`DRAFT` below): its value is the
 * order's STORED total, read here by id; its description names the order by
 * number and name, TEXT in the organization's language (#2535), translated at
 * `flows.sales_order_draft_contract_write.records.<node>.fields.description`.
 * Its `automation_key` is the drafted-contract mark, so
 * `contract_drafted_notice` tells the person who ran Draft Contract (an
 * elevated run carries them, so the contract's `created_by` names them).
 *
 * Organization (AGENTS.md rule 10): it reads one order by the id its parent
 * hands it and writes that order and one new contract; an elevated run keeps
 * the person's organization.
 *
 * It judges nothing about the order, a cancelled one included (hotcrm#2756):
 * the parent's refusals are the door. No trigger, action or REST call starts
 * this flow; only the parent's `subflow` node does, after its own refusals
 * (gone, cancelled, already under a contract, no contact) have all passed on
 * the order it read a moment before. A second set of the same conditions here
 * would be a copy to keep in step, guarding a door nothing else opens.
 */
const SHARED_DRAFT = contractDraftGraph({
  root: 'vars.orderRow',
  value: 'has(vars.orderRow.total_price) && vars.orderRow.total_price != null ? double(vars.orderRow.total_price) : 0.0',
  description: tmpl`Drafted from order {{ order }}`,
  name: 'vars.contractName',
}, { from: 'label_order', to: 'link_order', firstEdge: 2, outputVariable: 'contract' });

/**
 * The order's draft is an ORDER CONTRACT (hotcrm#2804) unless the person
 * chose Framework Agreement (hotcrm#2961): its form says which, and either
 * way it names the order it came from (`crm_sales_order`, so the origin stays
 * traceable; the order page's Contracts tab lists it). An order contract's
 * value follows that order while it is a draft (`contract_form_and_change`,
 * `../objects/contract.hook.ts`); a framework agreement's value is a typed
 * cap, which only starts at the order's total, and the hook leaves it alone.
 * Added here, onto the shared draft's inserts, and not in
 * `./_contract-draft.ts`: the accepted quote's automatic draft builds the
 * same inserts and has no order to name, so it stays a framework contract,
 * the form's default. Both keys ride the elevated insert: a person may write
 * Order as a form, and the source order, neither.
 */
const DRAFT = {
  ...SHARED_DRAFT,
  nodes: SHARED_DRAFT.nodes.map((node) => node.type === 'create_record'
    ? {
      ...node,
      config: {
        ...node.config,
        fields: { ...(node.config as { fields: Record<string, unknown> }).fields, contract_form: cel`contractForm == "framework" ? "framework" : "order"`, crm_sales_order: cel`orderId` },
      },
    }
    : node),
};

export const SalesOrderDraftContractWriteFlow: Flow = {
  name: 'sales_order_draft_contract_write',
  label: 'Draft Contract from Order (write)',
  description: 'Create the drafted contract and name it on the order, using the system context. Called by sales_order_draft_contract through a subflow node.',
  type: 'autolaunched',
  status: 'active',
  runAs: 'system',
  variables: [
    // ⛔ Only ever the order `sales_order_draft_contract` read as the person.
    { name: 'orderId', type: 'text', isInput: true, isOutput: false },
    // ⛔ Only ever the form the person chose on the parent's screen:
    // `framework` drafts a framework agreement, anything else an order one.
    { name: 'contractForm', type: 'text', isInput: true, isOutput: false },
    { name: 'contractId', type: 'text', isInput: false, isOutput: true },
    // The order as the provenance sentence names it: `SO-0001 - Name`.
    { name: 'order', type: 'text', isInput: false, isOutput: false },
    // The contract's name (hotcrm#2746): the order's, which an order created
    // from a quote carries over from the quote.
    { name: 'contractName', type: 'text', isInput: false, isOutput: false },
  ],
  nodes: [
    { id: 'start', type: 'start', label: 'Start' },
    {
      id: 'get_order', type: 'get_record', label: 'Get Order',
      config: { objectName: 'crm_sales_order', filter: { id: cel`orderId` }, outputVariable: 'orderRow' },
    },
    {
      // Number and name, as the quote's draft names its quote; and the
      // contract's own name.
      id: 'label_order', type: 'assignment', label: 'Name the Order',
      config: {
        assignments: {
          order: cel`vars.orderRow != null && has(vars.orderRow.order_number) && vars.orderRow.order_number != null && vars.orderRow.order_number != ""
            ? string(vars.orderRow.order_number) + " - " + string(vars.orderRow.name)
            : (vars.orderRow != null && has(vars.orderRow.name) ? string(vars.orderRow.name) : "")`,
          // The order's name, else its number: a contract's name is required.
          contractName: cel`vars.orderRow != null && has(vars.orderRow.name) && vars.orderRow.name != null && vars.orderRow.name != ""
            ? string(vars.orderRow.name)
            : (vars.orderRow != null && has(vars.orderRow.order_number) && vars.orderRow.order_number != null ? string(vars.orderRow.order_number) : "")`,
        },
      },
    },
    ...DRAFT.nodes,
    {
      id: 'link_order', type: 'update_record', label: 'Name the Contract on the Order',
      config: { objectName: 'crm_sales_order', filter: { id: cel`orderId` }, fields: { crm_contract: cel`contract.id` } },
    },
    {
      id: 'set_output', type: 'assignment', label: 'Return the Contract',
      config: { assignments: { contractId: cel`contract.id` } },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'get_order', type: 'default' },
    { id: 'e20', source: 'get_order', target: 'label_order', type: 'default' },
    ...DRAFT.edges,
    { id: 'e100', source: 'link_order', target: 'set_output', type: 'default' },
    { id: 'e101', source: 'set_output', target: 'end', type: 'default' },
  ],
};

/**
 * The account's approval for Draft Contract, read as the system
 * (hotcrm#2981). `contract_account_approval` reads the verdict elevated (the
 * account's approval is the account's fact, not a privilege of whoever names
 * it), and this answers the parent the same verdict, before the form
 * question, so the run can refuse with the gate's sentence instead of failing
 * at the insert. It answers `approvalStatus` (`pending`, `approved`,
 * `rejected`, or empty) and nothing else.
 *
 * Organization (AGENTS.md rule 10): one account, by the id its parent hands
 * it, the account of the order the parent read as the person; an elevated run
 * keeps the person's organization. No trigger, action or REST call starts
 * this flow; only the parent's `subflow` node does.
 */
export const SalesOrderDraftContractAccountFlow: Flow = {
  name: 'sales_order_draft_contract_account',
  label: 'Draft Contract from Order (account approval)',
  description: "Read the order's account's approval status, using the system context, so Draft Contract can refuse an account Pending or Rejected in approval. Called by sales_order_draft_contract through a subflow node.",
  type: 'autolaunched',
  status: 'active',
  runAs: 'system',
  variables: [
    // ⛔ Only ever the account of the order `sales_order_draft_contract` read as the person.
    { name: 'accountId', type: 'text', isInput: true, isOutput: false },
    { name: 'approvalStatus', type: 'text', isInput: false, isOutput: true },
  ],
  nodes: [
    { id: 'start', type: 'start', label: 'Start' },
    {
      id: 'get_account', type: 'get_record', label: 'Get Account',
      config: { objectName: 'crm_account', filter: { id: cel`accountId` }, outputVariable: 'accountRow' },
    },
    {
      id: 'set_output', type: 'assignment', label: 'Return the Approval Status',
      config: {
        assignments: {
          approvalStatus: cel`vars.accountRow != null && has(vars.accountRow.approval_status) && vars.accountRow.approval_status != null
            ? string(vars.accountRow.approval_status)
            : ""`,
        },
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'get_account', type: 'default' },
    { id: 'e2', source: 'get_account', target: 'set_output', type: 'default' },
    { id: 'e3', source: 'set_output', target: 'end', type: 'default' },
  ],
};

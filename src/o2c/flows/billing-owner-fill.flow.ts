// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { guarded } from '../../sales/flows/_guarded-iteration';
type Flow = Automation.Flow;
type FlowNode = Flow['nodes'][number];

/**
 * The most rows of one object that one run reads. A run that reads this many
 * may have left some, and says so (`end_truncated`). A filled row is no longer
 * selected, so the next run goes on with the rest. Each row is four reads and
 * writes of its own, so the limit also keeps a run well inside its hour.
 */
export const OWNER_FILL_LIMIT = 5_000;

/**
 * Plan steps, invoice requests, invoices and payments nobody owns get the owner
 * of their order, else of their contract, else of their customer, every hour
 * (hotcrm#3069 record 8294497575, the maintainer's ruling of 2027-01-02:
 * 「自动补上」).
 *
 * `../objects/_owner-from-source.ts` gives the owner when a row is saved and
 * `./owner-follows-source.flow.ts` when its document gets another one. Neither
 * reaches a row an earlier version stored without an owner, such as the plan
 * step 7.2 wrote for a confirmed order, or a row whose three documents had no
 * owner when it was saved.
 *
 * - **Only a row without an owner.** The read asks for it, and so does the
 *   write: a hand-over between the two is not undone. A row that has an owner
 *   is never written, also when that is the finance person who entered it
 *   (record 8178805914).
 * - ⛔ **This flow writes one column**, `owner_id`: not the company, not
 *   Requested By. Anything else written here would be written with the elevated
 *   context. An invoice without a due date also gets the one its payment terms
 *   give: that is `invoice_figures` (`../objects/invoice.hook.ts`), which fills
 *   it on any save. Reverting the flow leaves both.
 * - **Selected by its source.** The read takes only rows of which one of the
 *   three documents has an owner, so those that cannot get one yet are left
 *   out of the limit and are read once they can.
 * - **In the row's own organization** (AGENTS.md rule 10): each document is
 *   read by its id and the row's organization, and the write names it too.
 * - **One refused row stops no other** (`guarded`). A stored row that breaks a
 *   rule of today refuses any update; it stays without an owner, the run
 *   history names it, and every run tries it again. The requests are the one
 *   object with a lock, while In Approval, and a system write passes it.
 * - **On for every installation**: no `defaultActive`. Once there is nothing to
 *   fill, a run is four reads.
 *
 * `runAs: 'system'` (rule 9): a scheduled run has no user, and `owner_id` is
 * read-only to every person on the four objects.
 *
 * Under an `isolated` tenancy a scheduled flow that names no organization is
 * not armed, so it never runs there (`docs/MAINTENANCE.md` §3.9).
 */
const OBJECTS = [
  { object: 'crm_billing_milestone', key: 'steps', label: 'Payment Plans' },
  { object: 'crm_invoice_request', key: 'requests', label: 'Invoice Requests' },
  { object: 'crm_invoice', key: 'invoices', label: 'Invoices' },
  { object: 'crm_payment', key: 'payments', label: 'Payments' },
] as const;

/** The documents, in the order `_owner-from-source.ts` asks them. */
const SOURCES = [
  { object: 'crm_sales_order', key: 'order', label: 'Order', variable: 'sourceOrder' },
  { object: 'crm_contract', key: 'contract', label: 'Contract', variable: 'sourceContract' },
  { object: 'crm_account', key: 'account', label: 'Account', variable: 'sourceAccount' },
] as const;

/** An expression put together from parts: the `cel` tag quotes an inserted string. */
const expression = (source: string) => ({ dialect: 'cel' as const, source });
const any = (parts: string[]): string => parts.map((part) => `(${part})`).join(' || ');
const hasOwner = (variable: string): string =>
  `has(vars.${variable}) && vars.${variable} != null && has(vars.${variable}.owner_id) && vars.${variable}.owner_id != null && vars.${variable}.owner_id != ""`;
/** The first owner found; the edge before it has made sure there is one. */
const FIRST_OWNER = SOURCES.reduceRight((rest, { variable }) => `(${hasOwner(variable)}) ? vars.${variable}.owner_id : (${rest})`, 'null');

/** The row's organization; without one the step is refused, and the row left. */
const IN_ORG = cel`has(ownerlessRow.organization_id) ? ownerlessRow.organization_id : null`;
const rowsOf = (key: string): string => `ownerless_${key}`;

const fill = ({ object, key, label }: (typeof OBJECTS)[number]): FlowNode[] => [
  {
    id: `find_${key}`,
    type: 'get_record',
    label: `Find ${label} Without an Owner`,
    config: {
      objectName: object,
      filter: { owner_id: null, $or: SOURCES.map((source) => ({ [source.object]: { owner_id: { $ne: null } } })) },
      fields: ['id', 'organization_id', ...SOURCES.map((source) => source.object)],
      limit: OWNER_FILL_LIMIT,
      outputVariable: rowsOf(key),
    },
  },
  {
    id: `loop_${key}`,
    type: 'loop',
    label: `For Each of the ${label}`,
    config: {
      collection: expression(`vars.${rowsOf(key)}`),
      iteratorVariable: 'ownerlessRow',
      body: guarded(key, {
        nodes: [
          ...SOURCES.map((source) => ({
            id: `read_${source.key}_${key}`,
            type: 'get_record',
            label: `Read Its ${source.label}`,
            config: {
              objectName: source.object,
              // A row that names none asks for the id "", which no record has.
              filter: {
                id: expression(`has(ownerlessRow.${source.object}) && ownerlessRow.${source.object} != null ? ownerlessRow.${source.object} : ""`),
                organization_id: IN_ORG,
              },
              fields: ['id', 'owner_id'],
              outputVariable: source.variable,
            },
          })),
          { id: `check_${key}`, type: 'decision', label: 'Does One Have an Owner?' },
          {
            id: `set_${key}`,
            type: 'update_record',
            label: 'Set the Owner',
            config: {
              objectName: object,
              // `multi` for the condition: the row by its id, if nobody owns it still.
              filter: { id: cel`ownerlessRow.id`, owner_id: null, organization_id: IN_ORG },
              multi: true,
              fields: { owner_id: expression(FIRST_OWNER) },
            },
          },
        ],
        edges: [
          { id: `r1_${key}`, source: `read_order_${key}`, target: `read_contract_${key}`, type: 'default' },
          { id: `r2_${key}`, source: `read_contract_${key}`, target: `read_account_${key}`, type: 'default' },
          { id: `r3_${key}`, source: `read_account_${key}`, target: `check_${key}`, type: 'default' },
          {
            id: `r4_${key}`, source: `check_${key}`, target: `set_${key}`, type: 'conditional', label: 'Has an owner',
            condition: expression(any(SOURCES.map(({ variable }) => hasOwner(variable)))),
          },
        ],
      }),
    },
  },
];

const fills = OBJECTS.flatMap(fill);
const chain = ['start', ...fills.map((node) => node.id), 'check_complete'];

export const BillingOwnerFillFlow: Flow = {
  name: 'billing_owner_fill',
  label: 'Fill In Missing Owners on Billing Records',
  description: 'Every hour, payment plans, invoice requests, invoices and payments without an owner get the owner of their order, or of their contract, or of their account. Records that have an owner are not changed.',
  type: 'schedule',
  status: 'active',
  runAs: 'system',
  variables: [],
  nodes: [
    { id: 'start', type: 'start', label: 'Start (hourly)', config: { schedule: { type: 'cron', expression: '0 * * * *', timezone: 'UTC' } } },
    ...fills,
    { id: 'check_complete', type: 'decision', label: 'Was the Limit Reached?' },
    {
      // Translated as `refusals.end_truncated.message` in the packs.
      id: 'end_truncated', type: 'end', label: 'More Records Than One Run Reads',
      config: {
        outcome: 'refused',
        message: `This run read ${OWNER_FILL_LIMIT} records of one kind without an owner, the most one run reads, so some may be left. The next run, in an hour, goes on with them. If every run ends like this, the run's steps show the records that were refused: correct those first.`,
      },
    },
    // Does nothing: the run list titles a run with the last step it logs, which
    // after a decision is the branch not taken, `end_truncated`.
    { id: 'all_read', type: 'assignment', label: 'Every Record Read' },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    ...chain.slice(1).map((target, i) => ({ id: `e${i + 1}`, source: chain[i]!, target, type: 'default' as const })),
    {
      id: 'e_truncated', source: 'check_complete', target: 'end_truncated', type: 'conditional', label: 'Read the most one run reads',
      condition: expression(any(OBJECTS.map(({ key }) => `has(vars.${rowsOf(key)}) && vars.${rowsOf(key)} != null && size(vars.${rowsOf(key)}) >= ${OWNER_FILL_LIMIT}`))),
    },
    { id: 'e_end', source: 'check_complete', target: 'all_read', type: 'default', isDefault: true, label: 'Read them all' },
    { id: 'e_done', source: 'all_read', target: 'end', type: 'default' },
  ],
};

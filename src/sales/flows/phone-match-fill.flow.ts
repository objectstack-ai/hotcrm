// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { guarded } from './_guarded-iteration';
type Flow = Automation.Flow;
type FlowNode = Flow['nodes'][number];

/**
 * The most rows of one kind that one run reads. A run that reads this many may
 * have left some, and says so (`end_truncated`). A filled row is no longer
 * selected, so the next run goes on with the rest, also after a run that was
 * cut off.
 */
export const PHONE_FILL_LIMIT = 5_000;

/**
 * Leads and contacts saved before the phone match keys existed get them, every
 * hour (#3276), so a new lead is compared with them too.
 *
 * - **The hook writes the key, not this flow.** An expression cannot fold a
 *   phone number, so each step writes the number back as it is stored, and
 *   `lead_duplicate_check` or `contact_integrity` writes the key beside it, as
 *   on any save. Nothing else changes but the stamp of the write,
 *   and each write is one history entry: two for a row with Phone and Mobile.
 * - **An ordinary save wins.** The write asks for the number that was read and
 *   for a key that is still empty: a number somebody changed in between is not
 *   put back, and its own save has written the key.
 * - **Every row read once.** A number too short to compare gets the key `-`
 *   (`../objects/_phone-key.ts`), so it is not read again.
 * - **Open leads only**, as the check compares; a converted lead is history.
 * - ⛔ **No older lead is flagged.** The check runs when a lead is created. The
 *   fill only makes the older row findable.
 * - **In the row's own organization** (AGENTS.md rule 10).
 * - **One refused row stops no other** (`guarded`): a stored row that breaks a
 *   rule of today refuses any update. The run history names it, and every run
 *   tries it again.
 * - **On for every installation**: no `defaultActive`. Once there is nothing to
 *   fill, a run is four reads.
 *
 * `runAs: 'system'` (rule 9): a scheduled run has no user.
 *
 * Under an `isolated` tenancy a scheduled flow that names no organization is
 * not armed, so it never runs there (`docs/MAINTENANCE.md` §3.3).
 */
const FILLS = [
  { object: 'crm_contact', field: 'phone', key: 'contact_phones', label: 'Contacts by Phone', where: {} },
  { object: 'crm_contact', field: 'mobile', key: 'contact_mobiles', label: 'Contacts by Mobile', where: {} },
  { object: 'crm_lead', field: 'phone', key: 'lead_phones', label: 'Open Leads by Phone', where: { is_converted: false } },
  { object: 'crm_lead', field: 'mobile', key: 'lead_mobiles', label: 'Open Leads by Mobile', where: { is_converted: false } },
] as const;

const expression = (source: string) => ({ dialect: 'cel' as const, source });
const rowsOf = (key: string): string => `unkeyed_${key}`;
/** The row's organization; without one the step is refused, and the row left. */
const IN_ORG = cel`has(unkeyedRow.organization_id) ? unkeyedRow.organization_id : null`;

const fill = ({ object, field, key, label, where }: (typeof FILLS)[number]): FlowNode[] => [
  {
    id: `find_${key}`,
    type: 'get_record',
    label: `Find ${label} Without a Key`,
    config: {
      objectName: object,
      filter: { ...where, [field]: { $ne: null }, [`${field}_normalized`]: null },
      fields: ['id', 'organization_id', field],
      limit: PHONE_FILL_LIMIT,
      outputVariable: rowsOf(key),
    },
  },
  {
    id: `loop_${key}`,
    type: 'loop',
    label: `For Each of the ${label}`,
    config: {
      collection: expression(`vars.${rowsOf(key)}`),
      iteratorVariable: 'unkeyedRow',
      body: guarded(key, {
        nodes: [{
          id: `save_${key}`,
          type: 'update_record',
          label: 'Save the Same Number Again',
          config: {
            objectName: object,
            // `multi` for the condition: the row by its id, if it is still as read.
            filter: {
              id: cel`unkeyedRow.id`,
              organization_id: IN_ORG,
              [field]: expression(`unkeyedRow.${field}`),
              [`${field}_normalized`]: null,
            },
            multi: true,
            fields: { [field]: expression(`unkeyedRow.${field}`) },
          },
        }],
      }),
    },
  },
];

const fills = FILLS.flatMap(fill);
const chain = ['start', ...fills.map((node) => node.id), 'check_complete'];

export const PhoneMatchFillFlow: Flow = {
  name: 'phone_match_fill',
  label: 'Prepare Older Phone Numbers for the Duplicate Check',
  description: 'Every hour, contacts and open leads saved before the duplicate check compared phone numbers are made ready for it, so new leads are compared with them too. Their phone numbers stay as they are.',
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
        message: `This run read ${PHONE_FILL_LIMIT} records of one kind, the most one run reads, so some may be left. The next run, in an hour, goes on with them. If every run ends like this, the run's steps show the records that were refused: correct those first.`,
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
      condition: expression(FILLS.map(({ key }) => `(has(vars.${rowsOf(key)}) && vars.${rowsOf(key)} != null && size(vars.${rowsOf(key)}) >= ${PHONE_FILL_LIMIT})`).join(' || ')),
    },
    { id: 'e_end', source: 'check_complete', target: 'all_read', type: 'default', isDefault: true, label: 'Read them all' },
    { id: 'e_done', source: 'all_read', target: 'end', type: 'default' },
  ],
};

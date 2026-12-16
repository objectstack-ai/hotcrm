// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, systemInsert, systemUpdate, type Person } from './helpers/verify-stack';
import { PSA_BILLED_ON_FIELDS, PSA_BILLING_FIELDS, PSA_COST_FIELDS } from '../src/sales/profiles/_psa-grants';

type Rec = Record<string, any>;

/**
 * The field rows ruled for a person who holds two roles (hotcrm#2820, ruling
 * 1 A part 2, comment 7239879200), on the shipped app booted by
 * `@objectstack/verify` and read over REST, the door the console reads through.
 *
 * Since protocol 19 View All and Modify All cast no field vote: a field one
 * held set hides (`project_member` the project's cost, `sales_rep` the case's
 * internal notes and the account's revenue edit) is read or edited only where
 * a held set's own row votes for it. On 18.6 these people read and edited the
 * fields through View All or Modify All; each case below is one signed row:
 *
 *   - `finance_controller` + `project_member` reads the 14 cost fields and
 *     edits the rate card's cost rate and the project's two links;
 *   - `system_admin` + `project_member` reads the 14 and edits the three
 *     writable ones; `system_admin` + `sales_rep` reads and edits the case's
 *     internal notes;
 *   - `sales_manager` + `sales_rep` edits the account's annual revenue.
 *
 * The pairs `sales_manager` / `sales_leadership` + `project_member`, and
 * `system_admin` with the service, marketing, leadership and AR sets, were
 * deferred by the same ruling (hotcrm#2844) and are not pinned here.
 */

let verify: VerifyStack;
let admin: string;
let k = 0;
/** One timesheet with one entry, so the time-entry and timesheet cost fields have a row to read. */
let sheet: Rec;
let entry: Rec;
/** The consultant who booked `entry`: the control group for Billed On (hotcrm#2941). */
let consultant: Person;

const COST = Object.keys(PSA_COST_FIELDS);
const byObject = (object: string): string[] =>
  COST.filter((key) => key.startsWith(`${object}.`)).map((key) => key.slice(object.length + 1));

const holder = (sets: string[], positions: string[] = []): Promise<Person> =>
  signUpPerson(verify, `${sets.join('-')}-${++k}@two-role-field-rows.test`, { name: `Holder ${sets.join(' + ')}`, positions, permissionSets: sets });

/** What the person reads of one record over REST. */
const served = async (person: Person, object: string, id: string): Promise<Rec> => {
  const res = await verify.apiAs(person.token, 'GET', `/data/${object}/${id}`);
  expect(res.status, `the holder reads ${object} ${id}`).toBe(200);
  return ((await res.json()) as { record: Rec }).record;
};

/** The person writes one field over REST; the stored value is the verdict, not the status. */
const edits = async (person: Person, object: string, id: string, field: string, value: unknown): Promise<unknown> => {
  await verify.apiAs(person.token, 'PATCH', `/data/${object}/${id}`, { [field]: value });
  return (await verify.rows(object, { id }))[0]![field];
};

const firstRow = async (object: string, where: Rec = {}): Promise<Rec> => {
  const [row] = await verify.rows(object, where);
  expect(row, `fixture: the seed holds a ${object}`).toBeTruthy();
  return row!;
};

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  // A consultant staffed at a rate, who books one day: the shape
  // `test/psa-approvals-composition.test.ts` builds.
  consultant = await signUpPerson(verify, 'consultant@two-role-field-rows.test', {
    name: 'Rows Consultant', positions: ['crm_project_member'], permissionSets: ['project_member'],
  });
  const [account] = await verify.rows('crm_account', {});
  const card = await verify.hooks.run('crm_rate_card', 'insert', {
    name: 'Rows Consultant', seniority: 'senior', unit: 'hour', cost_rate: 50, bill_rate: 100,
  }, { as: admin });
  const project = await verify.hooks.run('crm_project', 'insert', { name: 'Rows Rollout', crm_account: account!.id, kind: 'delivery' }, { as: admin });
  await verify.hooks.run('crm_project_member', 'insert', {
    crm_project: project.id, person: consultant.id, responsibility: 'consultant', rate_card: card.id,
  }, { as: admin });
  sheet = await verify.hooks.run('crm_timesheet', 'insert', { crm_project: project.id, period_start: '2026-11-02', period_end: '2026-11-08' }, { as: consultant.token });
  entry = await verify.hooks.run('crm_time_entry', 'insert', { crm_timesheet: sheet.id, entry_date: '2026-11-02', hours: 8, is_billable: true }, { as: consultant.token });
  expect(Number((await verify.rows('crm_time_entry', { id: entry.id }))[0]!.cost_amount), 'fixture: the entry carries its cost').toBe(400);
}, 120_000);

describe.each([
  ['finance_controller', 'project_member'],
  ['system_admin', 'project_member'],
])('%s + %s reads the project\'s cost', (lead, partner) => {
  let person: Person;
  beforeAll(async () => { person = await holder([lead, partner]); });

  it.each(['crm_project', 'crm_rate_card', 'crm_time_entry', 'crm_timesheet'])('on %s', async (object) => {
    const id = object === 'crm_time_entry' ? entry.id : object === 'crm_timesheet' ? sheet.id : (await firstRow(object)).id;
    const record = await served(person, object, String(id));
    for (const field of byObject(object)) expect(record, `${lead} + ${partner} reads ${object}.${field}`).toHaveProperty(field);
  });

  it('and edits the rate card\'s cost rate', async () => {
    const card = await firstRow('crm_rate_card');
    const next = Number(card.cost_rate ?? 0) + 1;
    expect(Number(await edits(person, 'crm_rate_card', String(card.id), 'cost_rate', next))).toBe(next);
  });
});

// The project's billing block (hotcrm#2622, the maintainer's 旁证 on PR #2933):
// `project_member` hides Approved to Bill, its halves, Billed and Not Yet
// Billed, so the sets that read them carry a row for each — finance and the
// administrator as for the cost, and the project manager, who bills.
describe.each([
  ['finance_controller', 'project_member'],
  ['system_admin', 'project_member'],
  ['project_manager', 'project_member'],
])('%s + %s reads the project\'s billing figures', (lead, partner) => {
  it('on crm_project', async () => {
    const person = await holder([lead, partner]);
    // A project manager reads the projects they own or manage, so theirs is
    // one they create; the other two read every project.
    const [account] = await verify.rows('crm_account', {});
    const project = lead === 'project_manager'
      ? await verify.hooks.run('crm_project', 'insert', { name: `Billing Rows ${++k}`, crm_account: account!.id, kind: 'delivery' }, { as: person.token })
      : await firstRow('crm_project');
    const record = await served(person, 'crm_project', String(project.id));
    const fields = Object.keys(PSA_BILLING_FIELDS).map((key) => key.slice('crm_project.'.length));
    expect(fields, 'the seven billing fields').toHaveLength(7);
    for (const field of fields) expect(record, `${lead} + ${partner} reads crm_project.${field}`).toHaveProperty(field);
  });
});

// Both leads edit the project on their own (`allowEdit` on `crm_project`), so
// each row on the two links carries `editable: true`: a bare read row would
// lock the edit. For finance the pair's edit is new against 18.6, which gave
// it read only (disclosed in the changeset). Finance has no Modify All on the
// project: its record reach is the `project_finance_edit_*` share to the
// position that distributes the set (`src/psa/sharing/project.sharing.ts`),
// so its holder sits in that position.
// Billed On on the time entry and the expense (hotcrm#2941, ruled A, comment
// 7763928438): `project_member` hides which payment plan step a row was billed
// on, so the three sets that read the billing block carry a row for each of
// the two fields too. The control group is the consultant alone, who must
// still read neither. Each row is stamped as Prepare Billing stamps it, as the
// system, so the field holds a value to read or to withhold.
describe('Billed On on the time entry and the expense', () => {
  let step: Rec;
  const BILLED_ON = 'crm_billing_milestone';
  const stamp = async (object: string, id: string): Promise<void> => {
    await systemUpdate(verify, object, { id, [BILLED_ON]: step.id });
    expect((await verify.rows(object, { id }))[0]![BILLED_ON], `fixture: ${object} ${id} is billed`).toBe(step.id);
  };
  /** An approved billable expense of `owner`'s on `projectId`, already billed. */
  const billedExpense = (ownerId: string, projectId: string): Promise<Rec> => systemInsert(verify, 'crm_expense', {
    name: `Billed On expense ${++k}`, owner_id: ownerId, crm_project: projectId, expense_date: '2026-11-03',
    category: 'travel', amount: 120, is_billable: true, status: 'approved', [BILLED_ON]: step.id,
  });
  let consultantExpense: Rec;

  beforeAll(async () => {
    step = await firstRow('crm_billing_milestone');
    await stamp('crm_time_entry', String(entry.id));
    consultantExpense = await billedExpense(consultant.id, String(sheet.crm_project));
    expect(consultantExpense[BILLED_ON], 'fixture: the expense is billed').toBe(step.id);
  });

  it('the two fields are the rows the sets carry', () => {
    expect(Object.keys(PSA_BILLED_ON_FIELDS).sort()).toEqual([`crm_expense.${BILLED_ON}`, `crm_time_entry.${BILLED_ON}`]);
  });

  it('a project member alone reads neither (the control group)', async () => {
    for (const [object, id] of [['crm_time_entry', entry.id], ['crm_expense', consultantExpense.id]] as const) {
      const record = await served(consultant, object, String(id));
      expect(record, `the consultant reads their own ${object}`).toHaveProperty('id', id);
      expect(record, `the consultant reads no ${object}.${BILLED_ON}`).not.toHaveProperty(BILLED_ON);
    }
  });

  it.each([
    ['finance_controller', 'project_member'],
    ['system_admin', 'project_member'],
    ['project_manager', 'project_member'],
  ])('%s + %s reads both', async (lead, partner) => {
    const person = await holder([lead, partner]);
    let rows: Array<[string, string]>;
    if (lead === 'project_manager') {
      // A project manager reads the timesheets and expenses they own, so the
      // billed rows are theirs, on a project they create.
      const [account] = await verify.rows('crm_account', {});
      const project = await verify.hooks.run('crm_project', 'insert', { name: `Billed On ${++k}`, crm_account: account!.id, kind: 'delivery' }, { as: person.token });
      const own = await systemInsert(verify, 'crm_timesheet', { owner_id: person.id, crm_project: project.id, period_start: '2026-11-02', period_end: '2026-11-08' });
      const hours = await systemInsert(verify, 'crm_time_entry', { crm_timesheet: own.id, entry_date: '2026-11-02', hours: 4, is_billable: true });
      await stamp('crm_time_entry', String(hours.id));
      const spent = await billedExpense(person.id, String(project.id));
      rows = [['crm_time_entry', String(hours.id)], ['crm_expense', String(spent.id)]];
    } else {
      rows = [['crm_time_entry', String(entry.id)], ['crm_expense', String(consultantExpense.id)]];
    }
    for (const [object, id] of rows) {
      expect(await served(person, object, id), `${lead} + ${partner} reads ${object}.${BILLED_ON}`).toHaveProperty(BILLED_ON, step.id);
    }
  });
});

describe.each([
  ['system_admin', []],
  ['finance_controller', ['crm_finance_controller']],
] as const)('%s + project_member edits the project\'s opportunity and order links', (lead, positions) => {
  it.each(['crm_opportunity', 'crm_sales_order'])('clears %s', async (field) => {
    const person = await holder([lead, 'project_member'], [...positions]);
    const [project] = (await verify.rows('crm_project', {})).filter((p) => p.crm_opportunity);
    expect(project, 'fixture: a seeded project names its opportunity').toBeTruthy();
    if (field === 'crm_sales_order') {
      const [order] = await verify.rows('crm_sales_order', {});
      expect(order, 'fixture: the seed holds an order').toBeTruthy();
      await verify.hooks.run('crm_project', 'update', { id: project!.id, crm_sales_order: order!.id }, { as: admin });
    }
    const before = (await verify.rows('crm_project', { id: project!.id }))[0]![field];
    expect(before, `fixture: the project names its ${field}`).toBeTruthy();
    expect(await edits(person, 'crm_project', String(project!.id), field, null) ?? null).toBeNull();
    // Put the link back, so the next lead's case finds the same seeded project.
    await verify.hooks.run('crm_project', 'update', { id: project!.id, [field]: before }, { as: admin });
  });
});

describe('system_admin + sales_rep and the case\'s internal notes', () => {
  it('reads them and edits them', async () => {
    const person = await holder(['system_admin', 'sales_rep']);
    const made = await systemInsert(verify, 'crm_case', { subject: `Notes ${++k}`, description: 'The device reboots.', status: 'new', priority: 'medium', internal_notes: 'Known issue on the old firmware.' });
    expect(await served(person, 'crm_case', String(made.id))).toHaveProperty('internal_notes', 'Known issue on the old firmware.');
    expect(await edits(person, 'crm_case', String(made.id), 'internal_notes', 'Fixed in 2.4.')).toBe('Fixed in 2.4.');
  });
});

describe('sales_manager + sales_rep and the account\'s annual revenue', () => {
  it('edits it, as the manager did through Modify All on 18.6', async () => {
    const person = await holder(['sales_manager', 'sales_rep']);
    const account = await verify.hooks.run('crm_account', 'insert', { name: `Revenue ${++k}`, annual_revenue: 1_000_000 }, { as: admin });
    expect(Number(await edits(person, 'crm_account', String(account.id), 'annual_revenue', 2_500_000))).toBe(2_500_000);
  });
});

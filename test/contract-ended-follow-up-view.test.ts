// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { ObjectQL } from '@objectstack/objectql';
import { SqliteWasmDriver } from '@objectstack/driver-sqlite-wasm';
import stack, { type AnyRec } from './helpers/composed-stack';

/**
 * "Ended, to follow up" (hotcrm#3259): the contracts that have just ended and
 * may need a renewal or a close-out.
 *
 * The cut is Activated OR Expired, End Date before today and within the last
 * 90 days, newest first. Both statuses, because `contract_expiration` turns an
 * Activated contract Expired the night after its End Date wherever scheduled
 * work runs: "ended and still Activated" would be empty on most installs.
 * Terminated is not listed, it was closed on purpose.
 *
 * The date bounds are only worth anything if `{today}` and `{90_days_ago}` are
 * RESOLVED on the read path: an unresolved token is either refused (400) or,
 * on a path that skips the resolver, compared as text and matches nothing —
 * `'2026-…' < '{today}'` is true for every row while `>= '{90_days_ago}'` is
 * false for every row, so the list would go empty and look like a quiet month.
 * Hence the cases below EXECUTE the shipped filter against a real engine on the
 * pinned platform, with the clock pinned to the design's acceptance day.
 */

const ORG = 'org_1';

const views: AnyRec[] = (stack as AnyRec).views ?? [];
const contractViews = views.find((v) => v.list?.data?.object === 'crm_contract');
const ended: AnyRec = contractViews?.listViews?.ended_to_follow_up;

/**
 * Canonical view-filter operators lowered to engine keys. An operator this
 * file does not know THROWS: a dropped condition widens the result, which is
 * the defect under test. Two conditions on one field are AND-ed.
 */
const OPERATORS: Record<string, string> = {
  in: '$in',
  greater_than_or_equal: '$gte',
  less_than_or_equal: '$lte',
  greater_than: '$gt',
  less_than: '$lt',
};
const whereFromViewFilter = (filter: AnyRec[]): AnyRec => {
  const where: AnyRec = {};
  for (const rule of filter ?? []) {
    const key = OPERATORS[rule.operator];
    if (!key) throw new Error(`view filter operator "${rule.operator}" is not implemented here`);
    where[rule.field] = { ...(where[rule.field] ?? {}), [key]: rule.value };
  }
  return where;
};

/** The design's acceptance day: 30 December. */
const NOW = new Date('2026-12-30T12:00:00.000Z');

/** Every seeded contract, and whether the view should list it on 30 December. */
const FIXTURES: Array<{ name: string; status: string; end: string; listed: boolean }> = [
  // The design's acceptance line: ended 20 December, either status.
  { name: 'activated-ended-dec-20', status: 'activated', end: '2026-12-20', listed: true },
  { name: 'expired-ended-dec-20', status: 'expired', end: '2026-12-20', listed: true },
  { name: 'terminated-ended-dec-20', status: 'terminated', end: '2026-12-20', listed: false },
  // Seeded out of order, so newest-first is the sort's doing.
  { name: 'expired-ended-oct-15', status: 'expired', end: '2026-10-15', listed: true },
  { name: 'activated-ended-dec-29', status: 'activated', end: '2026-12-29', listed: true },
  // The window's edges: 90 days before 30 December is 1 October.
  { name: 'expired-ended-oct-01', status: 'expired', end: '2026-10-01', listed: true },
  { name: 'expired-ended-sep-30', status: 'expired', end: '2026-09-30', listed: false },
  // Ends today or later: not ended yet.
  { name: 'activated-ends-today', status: 'activated', end: '2026-12-30', listed: false },
  { name: 'activated-ends-next-month', status: 'activated', end: '2027-01-31', listed: false },
  // Never reached activation.
  { name: 'draft-ended-dec-20', status: 'draft', end: '2026-12-20', listed: false },
];
const LISTED = FIXTURES.filter((f) => f.listed).map((f) => f.name);
/** Newest first: the End Dates of the listed rows, descending. Ties are unordered. */
const LISTED_ENDS = FIXTURES.filter((f) => f.listed)
  .map((f) => f.end)
  .sort((x, y) => y.localeCompare(x));

describe('crm_contract.ended_to_follow_up is authored as the design says (#3259)', () => {
  it('filters on Activated or Expired, End Date before today and within 90 days', () => {
    expect(ended, 'crm_contract.ended_to_follow_up is registered').toBeDefined();
    expect(ended.label).toBe('Ended, to follow up');
    const rules = (ended.filter ?? []).map((r: AnyRec) => [r.field, r.operator, r.value]);
    expect(rules).toEqual([
      ['status', 'in', ['activated', 'expired']],
      ['end_date', 'less_than', '{today}'],
      ['end_date', 'greater_than_or_equal', '{90_days_ago}'],
    ]);
    expect(ended.sort).toEqual([{ field: 'end_date', order: 'desc' }]);
  });

  it('shows the design\'s columns, in order', () => {
    expect(ended.columns).toEqual([
      'name', 'contract_number', 'crm_account', 'status', 'contract_value', 'end_date', 'auto_renewal', 'owner_id',
    ]);
  });
});

describe('the shipped filter, executed on the real engine on 30 December', () => {
  let ql: Awaited<ReturnType<typeof ObjectQL.create>>;
  let api: AnyRec;

  beforeAll(async () => {
    // Only `Date` is faked: the engine's own timers keep running.
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    ql = await ObjectQL.create({
      datasources: { default: new SqliteWasmDriver({ filename: ':memory:' }) },
      objects: {
        crm_contract: {
          name: 'crm_contract',
          fields: {
            id: { type: 'text' },
            name: { type: 'text' },
            status: { type: 'text' },
            // `date`, as on `crm_contract`: the tokens resolve to day strings.
            end_date: { type: 'date' },
          },
        },
      } as never,
    });
    await ql.syncSchemas();
    api = ql.createContext({ isSystem: true, tenantId: ORG, userId: 'usr_1' } as never);
    for (const f of FIXTURES) {
      await api.object('crm_contract').insert({ name: f.name, status: f.status, end_date: f.end });
    }
  });

  afterAll(async () => {
    await ql?.close();
    vi.useRealTimers();
  });

  it('the clock reads 30 December (premise)', () => {
    expect(new Date().toISOString().slice(0, 10)).toBe('2026-12-30');
  });

  it('lists contracts ended 20 December, Activated or Expired, and not a Terminated one', async () => {
    const rows: AnyRec[] = await api.object('crm_contract').find({
      where: whereFromViewFilter(ended.filter),
      orderBy: ended.sort,
    });
    // Not zero: both tokens resolved. A literal '{90_days_ago}' sorts above
    // every ISO date, so an unresolved token would return nothing.
    expect(rows.length, '{today} and {90_days_ago} resolved and matched rows').toBeGreaterThan(0);
    const names = rows.map((r) => r.name);
    expect(names).toContain('activated-ended-dec-20');
    expect(names).toContain('expired-ended-dec-20');
    expect(names).not.toContain('terminated-ended-dec-20');
    expect([...names].sort()).toEqual([...LISTED].sort());
    expect(rows.map((r) => String(r.end_date).slice(0, 10))).toEqual(LISTED_ENDS);
  });

  it('each date bound does its own work', async () => {
    const statusOnly = whereFromViewFilter((ended.filter ?? []).filter((r: AnyRec) => r.field === 'status'));
    const noFloor = whereFromViewFilter((ended.filter ?? []).filter((r: AnyRec) => r.value !== '{90_days_ago}'));
    const noCeiling = whereFromViewFilter((ended.filter ?? []).filter((r: AnyRec) => r.value !== '{today}'));
    const names = async (where: AnyRec) =>
      ((await api.object('crm_contract').find({ where })) as AnyRec[]).map((r) => r.name);
    expect(await names(noFloor)).toContain('expired-ended-sep-30');
    expect(await names(noCeiling)).toContain('activated-ends-today');
    expect((await names(statusOnly)).length).toBeGreaterThan(LISTED.length);
  });
});

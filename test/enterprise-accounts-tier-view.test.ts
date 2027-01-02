// Copyright (c) 2027 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ObjectQL } from '@objectstack/objectql';
import { SqliteWasmDriver } from '@objectstack/driver-sqlite-wasm';
import stack, { type AnyRec } from './helpers/composed-stack';

/**
 * Enterprise Accounts selects by the Customer Tier it is named after (#3258,
 * stage 1 batch 1 design item 4, final by the hotlong seat).
 *
 * It used to be a revenue cut (Annual Revenue >= $10M), so an account a rep
 * had tiered Enterprise at $5M was missing from it and an SMB account at $20M
 * was in it. The design's acceptance line is the pin: Enterprise with 5M is
 * in; SMB with 20M is out. Strategic is a tier of its own and stays out.
 *
 * The runtime block runs the shipped filter through a real engine over the
 * three rows that tell the two readings apart, so a return to the revenue cut
 * (or a filter that matches nothing) goes red.
 */

const ORG = 'org_1';

const views: AnyRec[] = (stack as AnyRec).views ?? [];
const accountViews = views.find((v) => v.list?.data?.object === 'crm_account');
const view: AnyRec = accountViews?.listViews?.enterprise_accounts;

const objects: AnyRec[] = (stack as AnyRec).objects ?? [];
const account = objects.find((o) => o.name === 'crm_account');

describe('Enterprise Accounts is the Enterprise tier (#3258)', () => {
  it('filters on Customer Tier = Enterprise and nothing else', () => {
    expect(view?.filter).toEqual([{ field: 'tier', operator: 'equals', value: 'enterprise' }]);
  });

  it('shows Customer Tier as the second column and keeps the revenue sort', () => {
    expect(view?.columns?.[1]).toBe('tier');
    expect(view?.sort).toEqual([{ field: 'annual_revenue', order: 'desc' }]);
  });

  it('the value it filters on is a Customer Tier option, and a new account starts as SMB', () => {
    const options: AnyRec[] = account?.fields?.tier?.options ?? [];
    expect(options.map((o) => o.value)).toContain('enterprise');
    expect(options.find((o) => o.default === true)?.value).toBe('smb');
  });
});

describe('Enterprise Accounts on the real engine: Enterprise at 5M in, SMB at 20M out (#3258)', () => {
  let ql: Awaited<ReturnType<typeof ObjectQL.create>>;
  let api: AnyRec;

  // The view's filter is one `equals` rule; as a query it is one equality.
  const whereFromView = (): AnyRec => {
    const rules: AnyRec[] = view?.filter ?? [];
    expect(rules.every((r) => r.operator === 'equals')).toBe(true);
    return Object.fromEntries(rules.map((r) => [r.field, r.value]));
  };

  beforeAll(async () => {
    ql = await ObjectQL.create({
      datasources: { default: new SqliteWasmDriver({ filename: ':memory:' }) },
      objects: {
        crm_account: {
          name: 'crm_account',
          fields: {
            id: { type: 'text' },
            name: { type: 'text' },
            tier: { type: 'text' },
            annual_revenue: { type: 'number' },
          },
        },
      } as never,
    });
    await ql.syncSchemas();
    api = ql.createContext({ isSystem: true, tenantId: ORG, userId: 'usr_1' } as never);

    await api.object('crm_account').insert({ name: 'Enterprise 5M', tier: 'enterprise', annual_revenue: 5_000_000 });
    await api.object('crm_account').insert({ name: 'SMB 20M', tier: 'smb', annual_revenue: 20_000_000 });
    await api.object('crm_account').insert({ name: 'Strategic 50M', tier: 'strategic', annual_revenue: 50_000_000 });
  });

  afterAll(async () => {
    await ql?.close();
  });

  it('returns the Enterprise account at 5M and neither the SMB at 20M nor the Strategic account', async () => {
    const rows: AnyRec[] = await api.object('crm_account').find({ where: whereFromView() });
    expect(rows.map((r) => r.name)).toEqual(['Enterprise 5M']);
  });

  it('the old revenue cut would have read the other way, so the fixture tells them apart', async () => {
    const rows: AnyRec[] = await api.object('crm_account').find({
      where: { annual_revenue: { $gte: 10_000_000 } },
    });
    expect(rows.map((r) => r.name).sort()).toEqual(['SMB 20M', 'Strategic 50M']);
  });
});

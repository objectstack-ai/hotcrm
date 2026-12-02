// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { packFor } from './helpers/composed-stack';
import { OpportunityApprovalFlow } from '../src/sales/flows/opportunity-approval.flow';
import { hotcrmStack, signUpPerson, systemInsert, type Person } from './helpers/verify-stack';

/**
 * The save that sends a large deal for approval tells the person who saved it
 * (#2398), through the flow's `save_notice` node (objectstack#28251): the
 * create/update answer carries the rendered sentence as `notice`, in the
 * writer's locale, and the console shows it with the save.
 *
 * Measured on the booted app (`@objectstack/verify`, REST data door) at the
 * 19.0.0-next.3 pin: a rep's save that raises a deal to the large-deal line
 * answers with the notice, a save under the line answers with none, and a
 * system insert of a large deal (no one waiting on the answer) still opens
 * the approval, so the node never stands between a write and its approval.
 */

type Rec = Record<string, any>;

const NODE = 'notice_sent_for_approval';

let verify: VerifyStack;
let rep: Person;
let accountId: string;
let k = 0;
beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@opportunity-approval-save-notice.test', {
    name: 'Notice Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  await signUpPerson(verify, 'manager@opportunity-approval-save-notice.test', {
    name: 'Notice Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  const [account] = await verify.seed('crm_account', [{ name: 'Notice Co', owner_id: rep.id, approval_status: 'approved' }]);
  accountId = String(account!.id);
}, 180_000);

const pending = async (id: string): Promise<Rec[]> =>
  (await verify.rows('sys_approval_request', { object_name: 'crm_opportunity', record_id: id }))
    .filter((r) => r.status === 'pending');

/** A rep's open deal under the line, written as end-state fixture data (no flow fires). */
const smallDeal = async (): Promise<{ id: string; name: string }> => {
  const name = `Notice Deal ${++k}`;
  const [deal] = await verify.seed('crm_opportunity', [{
    name, stage: 'proposal', amount: 42_000, close_date: '2030-06-30', crm_account: accountId, owner_id: rep.id,
  }]);
  return { id: String(deal!.id), name };
};

/** The rep's save through the REST data door, in `locale`; answers the parsed body. */
const save = async (id: string, body: Rec, locale: string): Promise<Rec> => {
  const res = await verify.api(`/data/crm_opportunity/${id}`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${rep.token}`, 'content-type': 'application/json', 'accept-language': locale },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  expect(res.status, text).toBe(200);
  return JSON.parse(text) as Rec;
};

const authored = (): string =>
  String((OpportunityApprovalFlow.nodes.find((n) => n.id === NODE)?.config as Rec | undefined)?.message);

describe('the save that sends a deal for approval tells the saver (#2398)', () => {
  it('the notice stands ahead of the first approval step', () => {
    const node = OpportunityApprovalFlow.nodes.find((n) => n.id === NODE);
    expect(node?.type).toBe('save_notice');
    const into = OpportunityApprovalFlow.edges.filter((e) => e.target === 'manager_review');
    expect(into.map((e) => e.source)).toEqual([NODE]);
  });

  it('en: the rep\'s save that crosses the line answers with the notice, and the request opens', async () => {
    const deal = await smallDeal();
    const answer = await save(deal.id, { amount: 150_000 }, 'en');
    expect(answer.notice).toBe(authored().replace('{{ record.name }}', deal.name));
    await vi.waitFor(async () => expect(await pending(deal.id)).toHaveLength(1), { timeout: 15_000, interval: 100 });
  });

  it('zh-CN: the same save answers in the writer\'s locale', async () => {
    const deal = await smallDeal();
    const answer = await save(deal.id, { amount: 150_000 }, 'zh-CN');
    expect(answer.notice).toBe(`已将 ${deal.name} 提交审批。审批有结果前，这个商机保持锁定。`);
    const pack = String((packFor('zh-CN') as Rec).flows.opportunity_approval.notices[NODE].message);
    expect(answer.notice).toBe(pack.replace('{{ record.name }}', deal.name));
  });

  it('a save under the line sends nothing for approval and answers with no notice', async () => {
    const deal = await smallDeal();
    const answer = await save(deal.id, { amount: 60_000 }, 'en');
    expect(answer.notice).toBeUndefined();
    expect(await pending(deal.id)).toHaveLength(0);
  });

  it('a system insert of a large deal, which no one waits on, still opens the approval', async () => {
    const row = await systemInsert(verify, 'crm_opportunity', {
      name: `Notice System Deal ${++k}`, stage: 'proposal', amount: 150_000, close_date: '2030-06-30',
      crm_account: accountId, owner_id: rep.id,
    });
    const id = String(row.id);
    await vi.waitFor(async () => expect(await pending(id)).toHaveLength(1), { timeout: 15_000, interval: 100 });
  });

  it.each(['en', 'zh-CN', 'es-ES', 'ja-JP'])('%s: the pack carries the notice, with the deal\'s name hole', (locale) => {
    const message = String((packFor(locale) as Rec).flows?.opportunity_approval?.notices?.[NODE]?.message ?? '');
    expect(message).toContain('{{ record.name }}');
    if (locale === 'en') expect(message).toBe(authored());
  });
});

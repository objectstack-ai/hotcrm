// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { packFor } from './helpers/composed-stack';
import { OpportunityApprovalFlow } from '../src/sales/flows/opportunity-approval.flow';
import { hotcrmStack, signUpPerson, systemInsert, type Person } from './helpers/verify-stack';

/**
 * A save no longer sends a large deal for approval, so it no longer tells the
 * saver it did (hotcrm#3206, superseding #2398's save notice).
 *
 * Before #3206 the save that raised a deal to the large-deal line opened the
 * Large Deal Approval and answered with a `save_notice` ("Sent … for approval.
 * The deal stays locked …"). The approval is now submitted with the Submit for
 * Approval button, whose own success message says so, and the deal is not
 * locked. Pinned here on the booted app (REST data door): a rep's save over the
 * line answers with no notice and opens no request, in either locale; a system
 * insert of a large deal opens none either; the flow carries no `save_notice`
 * node, and no pack carries the retired sentence.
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

describe('a save sends nothing for approval and tells nothing (hotcrm#3206)', () => {
  it('the flow carries no save notice', () => {
    expect(OpportunityApprovalFlow.nodes.filter((n) => n.type === 'save_notice')).toEqual([]);
    expect(OpportunityApprovalFlow.nodes.find((n) => n.id === NODE)).toBeUndefined();
  });

  it.each(['en', 'zh-CN'])('%s: a rep\'s save that crosses the line answers with no notice, and no request opens', async (locale) => {
    const deal = await smallDeal();
    const answer = await save(deal.id, { amount: 150_000 }, locale);
    expect(answer.notice).toBeUndefined();
    await new Promise((r) => setTimeout(r, 750));
    expect(await pending(deal.id)).toHaveLength(0);
  });

  it('a system insert of a large deal opens no request either', async () => {
    const row = await systemInsert(verify, 'crm_opportunity', {
      name: `Notice System Deal ${++k}`, stage: 'prospecting', amount: 150_000, close_date: '2030-06-30',
      crm_account: accountId, owner_id: rep.id,
    });
    await new Promise((r) => setTimeout(r, 750));
    expect(await pending(String(row.id))).toHaveLength(0);
  });

  it.each(['en', 'zh-CN', 'es-ES', 'ja-JP'])('%s: the pack carries no retired notice', (locale) => {
    expect((packFor(locale) as Rec).flows?.opportunity_approval?.notices).toBeUndefined();
  });
});

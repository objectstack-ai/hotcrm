// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, afterAll, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import { bootOptions, buildArtifactAgain, committedFile, type Person } from './helpers/verify-stack';
import { QuoteDiscountApprovalFlowBefore3207 } from './fixtures/quote-discount-approval-flow-before-3207';

type Rec = Record<string, any>;

/**
 * A quote discount approval opened before hotcrm#3207 finishes and unlocks
 * after the upgrade, and its result stands (the card's STOP question: "After
 * the flow change, can approvals already pending finish and unlock
 * normally?"). Measured as `opportunity-approval-in-flight-upgrade.test.ts`
 * measures the deal's: two boots over ONE SQLite database file.
 *
 *   1. the install before the upgrade: `quote_discount_approval` as it shipped
 *      before #3207 (`./fixtures/`), and without `quote_approval_status`, so
 *      the quotes carry none of its stamps. A rep submits two quotes over the
 *      discount line and each request opens, the quote locked;
 *   2. the upgrade: every package re-installed at a new version with the
 *      shipped flow and hook, on the same database.
 *
 * After 2, each quote is still locked by its old request and its run resumes
 * at `manager_review`. One is approved: the run ends (no Approval Amount, so
 * no director step), Discount Approval reads Approved, the hook stamps what
 * was approved from the quote as it stands, the quote is unlocked and is
 * presented and accepted on that approval. The other is rejected: back to
 * Draft, unlocked.
 */

const databaseFile = join(mkdtempSync(join(tmpdir(), 'hotcrm-quote-approval-upgrade-')), 'install.db');

const atVersion = (base: Rec, version: string): Rec => ({
  ...base,
  ...(base.manifest ? { manifest: { ...base.manifest, version } } : {}),
  packages: (base.packages as Rec[]).map((p) => ({ ...p, manifest: { ...p.manifest, version } })),
});

/** The artifact with `quote_discount_approval` as it was before #3207, and no `quote_approval_status`. */
const beforeUpgrade = (base: Rec): Rec => {
  let swapped = 0;
  let dropped = 0;
  const packages = (base.packages as Rec[]).map((p) => {
    const m = p.manifest as Rec;
    const flows = (m.flows as Rec[] | undefined)?.map((f) => {
      if (f.name !== 'quote_discount_approval') return f;
      swapped++;
      return QuoteDiscountApprovalFlowBefore3207;
    });
    const hooks = (m.hooks as Rec[] | undefined)?.filter((h) => {
      if (h.name !== 'quote_approval_status') return true;
      dropped++;
      return false;
    });
    return { ...p, manifest: { ...m, ...(flows ? { flows } : {}), ...(hooks ? { hooks } : {}) } };
  });
  expect([swapped, dropped], 'the old flow swapped in and the new hook left out').toEqual([1, 1]);
  return { ...base, packages };
};

let live: VerifyStack | undefined;
const boot = async (artifact: Rec): Promise<VerifyStack> => {
  live = await bootStack(artifact as never, bootOptions({ databaseFile }));
  return live;
};
const stop = async (): Promise<void> => {
  await live?.stop();
  live = undefined;
};
afterAll(stop);

const EMAILS = { rep: 'rep@quote-in-flight-upgrade.test', manager: 'manager@quote-in-flight-upgrade.test' };
const PASSWORD = 'quote-in-flight-upgrade-Pw1!';
let ids: { approved: string; rejected: string } | undefined;
let people: Record<keyof typeof EMAILS, string> | undefined;

const stored = async (stack: VerifyStack, id: string): Promise<Rec> => (await stack.rows('crm_quote', { id }))[0]!;
const pendingOf = async (stack: VerifyStack, id: string): Promise<Rec[]> =>
  (await stack.rows('sys_approval_request', { object_name: 'crm_quote', record_id: id })).filter((r) => r.status === 'pending');
const refusalOf = (p: Promise<unknown>): Promise<Rec | null> => p.then(() => null, (e: Rec) => e);
const waitPending = (stack: VerifyStack, id: string): Promise<Rec> => vi.waitFor(async () => {
  const open = await pendingOf(stack, id);
  expect(open).toHaveLength(1);
  return open[0]!;
}, { timeout: 15_000, interval: 100 });
const decide = async (stack: VerifyStack, token: string, id: string, verb: 'approve' | 'reject'): Promise<void> => {
  const open = await waitPending(stack, id);
  const res = await stack.apiAs(token, 'POST', `/approvals/requests/${open.id}/${verb}`, { comment: `${verb} after the upgrade.` });
  expect(res.status, await res.clone().text()).toBe(200);
  await vi.waitFor(async () => expect((await pendingOf(stack, id)).map((r) => r.id)).not.toContain(open.id), { timeout: 15_000, interval: 100 });
};

describe('a quote approval opened before #3207 finishes and unlocks after the upgrade', { timeout: 300_000 }, () => {
  it('before the upgrade: Submit for Review sends each quote over the discount line for approval and locks it', async () => {
    const stack = await boot(beforeUpgrade((await buildArtifactAgain()) as Rec));
    const signUp = async (email: string, name: string, positions: string[], permissionSets: string[]): Promise<Person> => {
      const token = await stack.signUp(email, PASSWORD, name);
      const id = String((await stack.contextFor(token)).userId);
      const org = (await stack.contextFor(token)).tenantId;
      for (const position of positions) await stack.seed('sys_user_position', [{ user_id: id, position, ...(org ? { organization_id: String(org) } : {}) }]);
      for (const set of permissionSets) await stack.seed('sys_user_permission_set', [{ user_id: id, permission_set: set }]);
      return { token, id };
    };
    const rep = await signUp(EMAILS.rep, 'Upgrade Rep', ['crm_sales_rep'], ['sales_rep']);
    const manager = await signUp(EMAILS.manager, 'Upgrade Manager', ['crm_sales_manager'], ['sales_manager']);
    people = { rep: rep.id, manager: manager.id };
    const [account] = await stack.seed('crm_account', [{ name: 'Quote Upgrade Co', owner_id: rep.id, approval_status: 'approved' }]);
    const [contact] = await stack.seed('crm_contact', [{ first_name: 'Una', last_name: 'Upgrade', crm_account: account!.id, owner_id: rep.id }]);
    const [product] = await stack.seed('crm_product', [{ name: 'Upgrade Widget', product_code: 'UP-1', is_active: true, list_price: 1_000 }]);
    const quotes = await stack.seed('crm_quote', [
      { name: 'Upgrade Approved Quote', crm_account: account!.id, crm_contact: contact!.id, owner_id: rep.id, status: 'draft', discount: 40 },
      { name: 'Upgrade Rejected Quote', crm_account: account!.id, crm_contact: contact!.id, owner_id: rep.id, status: 'draft', discount: 45 },
    ]);
    ids = { approved: String(quotes[0]!.id), rejected: String(quotes[1]!.id) };
    for (const id of [ids.approved, ids.rejected]) {
      await stack.seed('crm_quote_line_item', [{ crm_quote: id, crm_product: product!.id, quantity: 10, unit_price: 1_000, discount: 0 }]);
      await stack.actions.run('crm_quote', 'submit_quote_for_review', { as: rep.token, recordId: id });
      await waitPending(stack, id);
      expect(await stored(stack, id)).toMatchObject({ status: 'in_review', discount_approval_status: 'pending' });
      const locked = await refusalOf(stack.hooks.run('crm_quote', 'update', { id, description: 'edit while pending' }, { as: rep.token }));
      expect(locked?.code, 'the old request locks the quote').toBe('RECORD_LOCKED');
    }
    expect((await stored(stack, ids.approved)).approval_amount ?? null, 'the old install stamps nothing of #3207').toBeNull();
    await stop();
  });

  it('after the upgrade: still locked until decided, then decided as before, unlocked, and the approval stands', async () => {
    const stack = await boot(atVersion((await buildArtifactAgain()) as Rec, '7.99.0'));
    expect(ids && people).toBeTruthy();
    const rep = await stack.signIn(EMAILS.rep, PASSWORD);
    const manager = await stack.signIn(EMAILS.manager, PASSWORD);

    for (const id of [ids!.approved, ids!.rejected]) {
      const open = await pendingOf(stack, id);
      expect(open, 'the request survived the upgrade').toHaveLength(1);
      expect(open[0]!.current_step).toBe('manager_review');
      const locked = await refusalOf(stack.hooks.run('crm_quote', 'update', { id, description: 'edit after the upgrade' }, { as: rep }));
      expect(locked?.code, 'the old request still locks the quote').toBe('RECORD_LOCKED');
    }

    await decide(stack, manager, ids!.approved, 'approve');
    await vi.waitFor(async () => expect(await stored(stack, ids!.approved)).toMatchObject({
      status: 'in_review', discount_approval_status: 'approved', approved_discount: 40, approved_subtotal: 10_000,
    }), { timeout: 15_000, interval: 100 });
    await new Promise((r) => setTimeout(r, 750));
    expect(await pendingOf(stack, ids!.approved), 'no step is added to an old request').toHaveLength(0);
    expect(await refusalOf(stack.hooks.run('crm_quote', 'update', { id: ids!.approved, description: 'unlocked' }, { as: rep })),
      'approved: the quote is unlocked').toBeNull();
    expect(await refusalOf(stack.actions.run('crm_quote', 'mark_quote_presented', { as: rep, recordId: ids!.approved })),
      'the approval stands: it is presented').toBeNull();
    const signed = await committedFile(stack, people!.rep);
    expect(await refusalOf(stack.hooks.run('crm_quote', 'update', { id: ids!.approved, signed_copy: signed, status: 'accepted' }, { as: rep })),
      'and accepted').toBeNull();

    await decide(stack, manager, ids!.rejected, 'reject');
    await vi.waitFor(async () => expect(await stored(stack, ids!.rejected)).toMatchObject({ status: 'draft', discount_approval_status: 'rejected' }),
      { timeout: 15_000, interval: 100 });
    expect(await refusalOf(stack.hooks.run('crm_quote', 'update', { id: ids!.rejected, description: 'unlocked' }, { as: rep })),
      'rejected: the quote is unlocked').toBeNull();
    await stop();
  });
});

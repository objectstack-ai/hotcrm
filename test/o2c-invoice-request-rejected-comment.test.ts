// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import { mailHolePattern, parseMailHole } from '@objectstack/formula';
import type { VerifyStack } from '@objectstack/verify';
import stack, { type AnyRec } from './helpers/composed-stack';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * hotcrm#3229: an invoice request's rejection notice tells the requester the
 * approver's comment (`invoice_request_approval`'s `notify_rejected`,
 * template `crm.invoice_request_rejected`), as the red reversal's and the
 * contract change order's do.
 *
 * Unlike a red reversal, a rejected invoice request is corrected and sent
 * again, so one request collects a `reject` action per run: the notice of a
 * run carries the comment of that run's rejecting step, never an earlier
 * run's, and never a comment an earlier step approved with.
 *
 * Every person's write is a REST call as that person.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let finance: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  await verify.signIn();
  finance = await signUpPerson(verify, 'ar1@o2c-ir-reject-comment.test', {
    name: 'AR One', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
}, 180_000);

const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const send = async (who: Person, method: 'POST' | 'PATCH', path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(`/api/v1/${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${who.token}` },
    ...(doc ? { body: JSON.stringify(doc) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const statusOf = async (id: string): Promise<string> => String((await row('crm_invoice_request', id)).status);

const person = (name: string, extra: { positions?: string[]; permissionSets?: string[] } = {}): Promise<Person> =>
  signUpPerson(verify, `${name.toLowerCase().replace(/\W+/g, '.')}.${++k}@o2c-ir-reject-comment.test`, {
    name, positions: extra.positions ?? ['crm_sales_rep'], permissionSets: extra.permissionSets ?? ['sales_rep'],
  });

/** A submitted request of `rep`'s, one line of 1,130 at 13 %, on a confirmed order of a new account. */
const submitted = async (rep: Person): Promise<string> => {
  const [account] = await verify.seed('crm_account', [{
    name: `Reject Comment Account ${++k}`, type: 'customer', industry: 'technology', owner_id: rep.id,
  }]);
  await verify.seed('crm_billing_info', [{
    crm_account: account!.id, invoice_title: `Reject Comment Buyer ${k} Ltd.`, tax_id: `91310000RC${k}X`,
    default_invoice_type: 'vat_special', default_invoice_medium: 'e_invoice', is_default: true,
  }]);
  const [order] = await verify.seed('crm_sales_order', [{
    name: `Reject Comment Order ${k}`, crm_account: account!.id, status: 'confirmed', owner_id: rep.id, subtotal: 5_000,
  }]);
  const res = await send(rep, 'POST', 'data/crm_invoice_request', { crm_sales_order: order!.id });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const id = String(res.body.record?.id ?? res.body.id);
  const line = await send(rep, 'POST', 'data/crm_invoice_request_line', {
    crm_invoice_request: id, item_name: `Item ${k}`, quantity: 1, unit_price: 1_130, tax_rate: 13,
  });
  expect(line.status, JSON.stringify(line.body)).toBe(201);
  await submit(rep, id);
  return id;
};
const submit = async (rep: Person, id: string): Promise<void> => {
  const sub = await send(rep, 'PATCH', `data/crm_invoice_request/${id}`, { status: 'in_approval' });
  expect(sub.status, JSON.stringify(sub.body)).toBe(200);
};

const pending = async (id: string): Promise<Rec | undefined> =>
  (await verify.rows('sys_approval_request', { object_name: 'crm_invoice_request', record_id: id })).find((r) => r.status === 'pending');
const decide = async (who: Person, id: string, action: 'approve' | 'reject', comment: string): Promise<void> => {
  const open = await settle(async () => {
    const p = await pending(id);
    expect(p, `an open approval step on ${id}`).toBeTruthy();
    return p!;
  });
  const res = await send(who, 'POST', `approvals/requests/${open.id}/${action}`, { comment });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  await settle(async () => expect((await pending(id))?.id).not.toBe(open.id));
};

/** The rejection notices of request `id`, oldest first. */
const notices = async (id: string): Promise<Rec[]> =>
  (await verify.rows('sys_inbox_message', { topic: 'invoice_request_rejected' }))
    .filter((r) => r.action_url === `/crm_invoice_request/${id}`)
    .sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')));
const text = (r: Rec): string => `${r.title ?? ''} ${r.body_md ?? ''}`;

describe('an invoice request rejection tells the requester the approver\'s comment (#3229)', () => {
  it('rejected by the manager: the notice carries the manager\'s comment', async () => {
    const manager = await person('Comment Manager', { positions: ['crm_sales_manager'], permissionSets: ['sales_manager'] });
    const rep = await person('Comment Rep');
    await systemUpdate(verify, 'sys_user', { id: rep.id, manager_id: manager.id });
    const id = await submitted(rep);
    await decide(manager, id, 'reject', 'The tax ID on the billing details is wrong.');
    await settle(async () => expect(await statusOf(id)).toBe('rejected'));
    const told = await settle(async () => {
      const rows = await notices(id);
      expect(rows.map((r) => String(r.user_id))).toEqual([rep.id]);
      return rows;
    });
    expect(text(told[0]!)).toContain('The tax ID on the billing details is wrong.');
  });

  it('approved by the manager, rejected by Accounts Receivable: the notice carries the rejecting comment, not the approving one', async () => {
    const manager = await person('Approving Manager', { positions: ['crm_sales_manager'], permissionSets: ['sales_manager'] });
    const rep = await person('Finance Comment Rep');
    await systemUpdate(verify, 'sys_user', { id: rep.id, manager_id: manager.id });
    const id = await submitted(rep);
    await decide(manager, id, 'approve', 'Fine by me.');
    await decide(finance, id, 'reject', 'Invoice the order lines separately.');
    await settle(async () => expect(await statusOf(id)).toBe('rejected'));
    const told = await settle(async () => {
      const rows = await notices(id);
      expect(rows).toHaveLength(1);
      return rows;
    });
    expect(text(told[0]!)).toContain('Invoice the order lines separately.');
    expect(text(told[0]!)).not.toContain('Fine by me.');
  });

  it('rejected, sent again and rejected again: the second notice carries the second comment', async () => {
    const rep = await person('Resent Comment Rep');
    // No manager: Accounts Receivable decides alone, each run.
    const id = await submitted(rep);
    await decide(finance, id, 'reject', 'First: the title is wrong.');
    await settle(async () => expect(await statusOf(id)).toBe('rejected'));
    await settle(async () => expect(await notices(id)).toHaveLength(1));
    await submit(rep, id);
    await decide(finance, id, 'reject', 'Second: the amount is wrong.');
    await settle(async () => expect(await statusOf(id)).toBe('rejected'));
    const told = await settle(async () => {
      const rows = await notices(id);
      expect(rows).toHaveLength(2);
      return rows;
    });
    const bodies = told.map(text);
    expect(bodies.filter((b) => b.includes('Second: the amount is wrong.')), 'the second run told its own comment').toHaveLength(1);
    expect(bodies.filter((b) => b.includes('First: the title is wrong.')), 'the first comment told once, by the first run').toHaveLength(1);
  });
});

describe('crm.invoice_request_rejected prints the comment in every locale (#3229)', () => {
  const rows = ((stack as AnyRec).emailTemplates as AnyRec[]).filter((r) => r.name === 'crm.invoice_request_rejected');
  /** Fill each hole with its root's value, with the platform's own hole grammar. */
  const fill = (face: string, data: Record<string, string>): string =>
    face.replace(mailHolePattern(), (m, _open, inner) => data[parseMailHole(inner, m)?.path.split('.')[0] ?? ''] ?? m);

  it('ships in the four locales', () => {
    expect(rows.map((r) => r.locale).sort()).toEqual(['en-US', 'es-ES', 'ja-JP', 'zh-CN']);
  });

  it.each(['en-US', 'zh-CN', 'ja-JP', 'es-ES'])('%s: the body prints the comment the flow passes', (locale) => {
    const r = rows.find((x) => x.locale === locale)!;
    expect(fill(r.bodyHtml, { number: 'IR-00021', comment: 'Wrong tax ID.' })).toContain('Wrong tax ID.');
    // A rejection with no comment is sent `-` by the flow (the variable is
    // required), so the label never stands empty before the paragraph ends.
    expect(fill(r.bodyHtml, { number: 'IR-00021', comment: '-' })).not.toMatch(/[:：]\s*<\/p>/);
  });
});

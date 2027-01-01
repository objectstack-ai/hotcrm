// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import stack from './helpers/composed-stack';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';
import {
  answer, BEFORE, COLLEAGUE_OBJECTS, COLLEAGUE_POSITIONS, recordsOf, type ColleagueObject, type Verb,
} from './helpers/colleague-records';

/**
 * Managers, finance and the sets that read across people hold the record scope
 * Own Company instead of View All and Modify All (hotcrm#3069 part B). With
 * ONE company nobody loses anything but what is named here: every changed cell
 * is asked over REST, on a colleague's record, for read, edit, transfer and
 * delete, and answers as it did before the change.
 *
 * Two companies: `own-company-two-companies.test.ts`.
 */

type Rec = Record<string, any>;
const permissionSets: Rec[] = (stack as Rec).permissions ?? [];

/** The answers that changed with one company, and why. */
const CHANGED: Partial<Record<string, { answer: string; why: string }>> = {
  'crm_ar_accountant crm_invoice_line': { answer: 'RE-D', why: 'Modify All implied transfer; no screen or import ever offered a new owner for a line' },
  'crm_ar_accountant crm_billing_info': { answer: 'RE-D', why: 'the same, for the billing info of a customer' },
};

/** The cells that keep a bypass bit outside the administrators' sets. */
const CATALOGUES = ['crm_product', 'crm_price_book', 'crm_expense_standard', 'crm_knowledge_article'];
/** They follow the account until hotcrm#3069 part C gives them a company of their own; ⛔ nothing is added here. */
const UNTIL_PART_C = ['crm_quote', 'crm_sales_order', 'crm_contract', 'crm_invoice', 'crm_payment', 'crm_invoice_request', 'crm_billing_milestone'];

let verify: VerifyStack;
let admin: string;
let rep: Person;
let other: Person;
const holder: Record<string, Person> = {};

const send = async (token: string, method: string, path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.apiAs(token, method, path, doc);
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const row = async (object: string, id: string): Promise<Rec | undefined> => (await verify.rows(object, { id }))[0] as Rec | undefined;

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  rep = await signUpPerson(verify, 'colleague@own-company.test', { name: 'Own Company Colleague' });
  other = await signUpPerson(verify, 'other@own-company.test', { name: 'Own Company Other' });
  for (const position of COLLEAGUE_POSITIONS) {
    holder[position] = await signUpPerson(verify, `${position}@own-company.test`, { name: position, positions: [position] });
  }
}, 240_000);

describe('the declaration', () => {
  it('only the administrators, the shared catalogues and the documents of part C keep View All or Modify All', () => {
    const kept = permissionSets
      .filter((set) => set.name !== 'system_admin')
      .flatMap((set) => Object.entries((set.objects ?? {}) as Record<string, Rec>)
        .filter(([, grant]) => grant.viewAllRecords === true || grant.modifyAllRecords === true)
        .map(([object]) => ({ object, cell: `${set.name}.${object}` })));
    expect(kept.length, 'the sweep reads the composed sets').toBeGreaterThan(20);
    expect(kept.filter(({ object }) => ![...CATALOGUES, ...UNTIL_PART_C].includes(object)).map(({ cell }) => cell)).toEqual([]);
  });

  it('no detail of a parent carries a record scope: its parent decides', () => {
    const details = new Set(((stack as Rec).objects as Rec[]).filter((o) => o.sharingModel === 'controlled_by_parent').map((o) => o.name));
    const inert = permissionSets.flatMap((set) => Object.entries((set.objects ?? {}) as Record<string, Rec>)
      .filter(([object, grant]) => details.has(object) && (grant.readScope || grant.writeScope)).map(([object]) => `${set.name}.${object}`));
    expect(inert).toEqual([]);
  });
});

describe('a colleague\'s record, with one company', () => {
  it.each(COLLEAGUE_POSITIONS.map((position, i) => [position, i] as const))('%s answers as before', async (position, i) => {
    const records = await recordsOf(verify, rep, position);
    const got: Partial<Record<ColleagueObject, string>> = {};
    const refusals: string[] = [];
    for (const object of COLLEAGUE_OBJECTS) {
      let letters = '';
      for (const [verb, letter] of [['read', 'R'], ['edit', 'E'], ['transfer', 'T'], ['delete', 'D']] as [Verb, string][]) {
        const [status, body] = await answer(verify, holder[position]!, verb, object, records[object], other.id);
        letters += status < 300 ? letter : '-';
        if (status >= 300) refusals.push(`${verb} ${object} ${status} ${body.slice(0, 200)}`);
      }
      got[object] = letters;
    }
    const expected = Object.fromEntries(COLLEAGUE_OBJECTS.map((object) =>
      [object, CHANGED[`${position} ${object}`]?.answer ?? BEFORE[object][i]]));
    expect(got, refusals.join('\n')).toEqual(expected);
  }, 120_000);

  it('the manager still shares it with somebody', async () => {
    const [account] = await verify.seed('crm_account', [{ name: 'Shared by the manager', type: 'prospect', owner_id: rep.id }]);
    const manager = holder.crm_sales_manager!.token;
    const agent = holder.crm_sales_rep!;
    expect((await send(agent.token, 'GET', `/data/crm_account/${account!.id}`)).status).toBe(404);
    const share = await send(manager, 'POST', `/data/crm_account/${account!.id}/shares`, { recipientType: 'user', recipientId: agent.id, accessLevel: 'read' });
    expect(share.status, JSON.stringify(share.body)).toBe(201);
    expect((await send(agent.token, 'GET', `/data/crm_account/${account!.id}`)).status).toBe(200);
  });

  it.each([
    ['crm_sales_manager', 'crm_lead'], ['crm_sales_manager', 'crm_account'], ['crm_sales_manager', 'crm_contact'],
    ['crm_sales_manager', 'crm_opportunity'], ['crm_sales_manager', 'crm_task'], ['crm_sales_manager', 'crm_event'],
    ['crm_ar_accountant', 'crm_invoice_line'], ['crm_ar_accountant', 'crm_billing_info'],
  ] as [string, ColleagueObject][])('%s restores a deleted %s from the recycle bin', async (position, object) => {
    const id = (await recordsOf(verify, rep, `bin-${position}-${object}`))[object];
    // Somebody else deleted it: the bin of a person's own deletions is not the subject.
    const deleted = await send(admin, 'DELETE', `/data/${object}/${id}`);
    expect(deleted.status, JSON.stringify(deleted.body)).toBe(200);
    expect(await row(object, id)).toBeUndefined();
    const restored = await send(holder[position]!.token, 'POST', `/data/${object}/recycle-bin/${deleted.body.recycleBinEntryId}/restore`);
    expect(restored.status, JSON.stringify(restored.body)).toBe(200);
    expect((await row(object, id))?.id).toBe(id);
  }, 60_000);
});

describe('a record nobody owns, with one company', () => {
  const unowned = async (object: string, doc: Rec): Promise<string> => {
    const [record] = await verify.seed(object, [doc]);
    const id = String(record!.id);
    expect((await row(object, id))?.owner_id ?? null, 'the premise').toBeNull();
    return id;
  };

  it('a lead in the queue stays workable: read, edit, taken or given, and the rule ends there', async () => {
    const manager = holder.crm_sales_manager!;
    // The intake gives a new lead to a rep where there is one; this one was given back.
    const [taken] = await verify.seed('crm_lead', [{ first_name: 'Que', last_name: 'Ued', company: 'Queue Co', email: 'queued@own-company.test', status: 'new', owner_id: rep.id }]);
    const lead = String(taken!.id);
    await verify.hooks.run('crm_lead', 'update', { id: lead, owner_id: null }, { system: true });
    expect((await row('crm_lead', lead))?.owner_id ?? null, 'the premise').toBeNull();
    const at = `/data/crm_lead/${lead}`;
    const shares = async () => (await verify.rows('sys_record_share', { object_name: 'crm_lead', record_id: lead })).length;
    expect((await send(manager.token, 'GET', at)).status).toBe(200);
    await vi.waitFor(async () => expect(await shares(), 'the rule reaches it').toBeGreaterThan(0), { timeout: 10_000, interval: 100 });
    const edited = await send(manager.token, 'PATCH', at, { title: 'Buyer' });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    // Modify All also deleted it. A share never does, so the manager takes it first.
    expect((await send(manager.token, 'DELETE', at)).status, 'delete before it has an owner').toBe(403);
    const given = await send(manager.token, 'PATCH', at, { owner_id: rep.id });
    expect(given.status, JSON.stringify(given.body)).toBe(200);
    expect((await row('crm_lead', lead))?.owner_id).toBe(rep.id);
    await vi.waitFor(async () => expect(await shares(), 'the rule no longer matches').toBe(0), { timeout: 10_000, interval: 100 });
    // Owned, it is any colleague's lead: the scope reaches it, delete included.
    expect((await send(manager.token, 'DELETE', at)).status).toBe(200);
  });

  /**
   * Modify All changed these, the scope does not, and a sharing rule on each
   * gives it back. A write without a user makes one, and so does a manager or
   * an administrator who empties the Owner through the API. Delete waits for
   * an owner: an edit share never opens it.
   */
  it.each([
    ['crm_account', { name: 'Unowned account', type: 'prospect' }, { description: 'x' }],
    ['crm_opportunity', { name: 'Unowned deal', stage: 'prospecting', amount: 1, close_date: '2030-01-01' }, { next_step: 'x' }],
    ['crm_task', { subject: 'Unowned task', status: 'not_started', priority: 'normal', type: 'other' }, { subject: 'x' }],
    ['crm_event', { subject: 'Unowned event', type: 'meeting', status: 'planned', start_datetime: '2030-01-01T10:00:00Z' }, { subject: 'x' }],
  ] as [string, Rec, Rec][])('%s: the manager reads and edits it, takes it, gives it to a rep, and then deletes it', async (object, doc, edit) => {
    const account = object === 'crm_opportunity' ? { crm_account: (await verify.seed('crm_account', [{ name: 'Deal account', type: 'prospect', owner_id: rep.id }]))[0]!.id } : {};
    const id = await unowned(object, { ...doc, ...account });
    const manager = holder.crm_sales_manager!;
    const at = `/data/${object}/${id}`;
    const shares = async () => (await verify.rows('sys_record_share', { object_name: object, record_id: id })).length;
    await vi.waitFor(async () => expect(await shares(), 'the rule reaches it').toBeGreaterThan(0), { timeout: 10_000, interval: 100 });
    const change = async (body: Rec, what: string) => {
      const res = await send(manager.token, 'PATCH', at, body);
      expect(res.status, `${what}: ${JSON.stringify(res.body)}`).toBe(200);
    };
    expect((await send(manager.token, 'GET', at)).status, 'read').toBe(200);
    await change(edit, 'edit');
    expect((await send(manager.token, 'DELETE', at)).status, 'delete before it has an owner').toBe(403);
    await change({ owner_id: manager.id }, 'take');
    expect((await row(object, id))?.owner_id).toBe(manager.id);
    await change({ owner_id: null }, 'empty the owner');
    await vi.waitFor(async () => expect(await shares(), 'the rule reaches it again').toBeGreaterThan(0), { timeout: 10_000, interval: 100 });
    await change({ owner_id: rep.id }, 'give');
    expect((await row(object, id))?.owner_id).toBe(rep.id);
    await vi.waitFor(async () => expect(await shares(), 'the rule no longer matches').toBe(0), { timeout: 10_000, interval: 100 });
    expect((await send(manager.token, 'DELETE', at)).status, 'owned: delete').toBe(200);
  }, 60_000);

  it('an account nobody owns takes a new contact and a new quote from the manager, and its contacts change', async () => {
    const account = await unowned('crm_account', { name: 'Unowned parent', type: 'prospect' });
    const manager = holder.crm_sales_manager!.token;
    await vi.waitFor(async () => expect((await send(manager, 'PATCH', `/data/crm_account/${account}`, { description: 'x' })).status).toBe(200), { timeout: 10_000, interval: 100 });
    const contact = await send(manager, 'POST', '/data/crm_contact', { first_name: 'Con', last_name: 'Tact', email: 'contact@own-company.test', crm_account: account });
    expect(contact.status, JSON.stringify(contact.body)).toBe(201);
    const id = contact.body.id ?? contact.body.record?.id;
    const changed = await send(manager, 'PATCH', `/data/crm_contact/${id}`, { title: 'Buyer' });
    expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    const quote = await send(manager, 'POST', '/data/crm_quote', { name: 'Quote', crm_account: account });
    expect(quote.status, JSON.stringify(quote.body)).toBe(201);
  }, 60_000);

  it('a private deal nobody owns stays closed to the manager', async () => {
    const [account] = await verify.seed('crm_account', [{ name: 'Private deal account', type: 'prospect', owner_id: rep.id }]);
    const deal = await unowned('crm_opportunity', { name: 'Private deal', stage: 'prospecting', amount: 1, close_date: '2030-01-01', crm_account: account!.id, is_private: true });
    const at = `/data/crm_opportunity/${deal}`;
    await vi.waitFor(async () => expect((await verify.rows('sys_record_share', { object_name: 'crm_opportunity', record_id: deal })).length).toBeGreaterThan(0), { timeout: 10_000, interval: 100 });
    expect((await send(holder.crm_sales_manager!.token, 'GET', at)).status).toBe(404);
    expect((await send(holder.crm_sales_manager!.token, 'PATCH', at, { next_step: 'x' })).status).not.toBe(200);
  }, 60_000);
});

describe('the dashboards and reports a manager opens still count everything', () => {
  type Binding = { dataset: string; dimensions: string[]; measures: string[] };
  const bindings = (): Map<string, Binding> => {
    const found = new Map<string, Binding>();
    const add = (dataset?: string, dimensions: unknown[] = [], measures: unknown[] = []) => {
      if (!dataset || measures.length === 0) return;
      const names = dimensions.map((d) => (typeof d === 'string' ? d : (d as Rec).field ?? (d as Rec).name)).filter(Boolean) as string[];
      const b = { dataset, dimensions: names, measures: measures as string[] };
      found.set(JSON.stringify(b), b);
    };
    for (const d of (stack as Rec).dashboards as Rec[]) for (const w of (d.widgets ?? []) as Rec[]) add(w.dataset, w.dimensions, w.values);
    for (const r of (stack as Rec).reports as Rec[]) add(r.dataset, [...(r.rows ?? []), ...(r.columns ?? [])], r.values);
    return found;
  };

  it.each(['crm_sales_manager', 'crm_sales_director'])('%s reads the figures the whole organization has', async (position) => {
    const analytics = verify.kernel.getService<Rec>('analytics');
    const asked = [...bindings().values()];
    expect(asked.length, 'the dashboards and reports ship bindings').toBeGreaterThan(30);
    const context = await verify.contextFor(holder[position]!.token);
    let nonEmpty = 0;
    for (const { dataset: name, dimensions, measures } of asked) {
      const dataset = verify.metadata.items<Rec>('dataset').find((d) => d.name === name)!;
      // A deal flagged Private is its owner's (ADR-0058), before and after: both sides leave it out.
      const selection = { ...(dimensions.length ? { dimensions } : {}), measures, ...(dataset.object === 'crm_opportunity' ? { runtimeFilter: { is_private: false } } : {}) };
      const sorted = async (as: Rec) => (((await analytics.queryDataset(dataset, selection, as)).rows ?? []) as Rec[]).map((r) => JSON.stringify(r)).sort();
      const everything = await sorted({ isSystem: true, tenantId: (context as Rec).tenantId });
      expect(await sorted(context as Rec), `${name} ${dimensions.join('+')} ${measures.join('+')}`).toEqual(everything);
      if (everything.length > 0) nonEmpty += 1;
    }
    expect(nonEmpty, 'and most of them hold rows').toBeGreaterThan(30);
  }, 120_000);
});

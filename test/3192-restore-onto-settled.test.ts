// Copyright (c) 2027 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { allHooks } from '../objectstack.composition';
import { extractHookBody } from '@objectstack/cli/hook-body';
import oppHooks from '../src/sales/objects/opportunity.hook';
import leadHooks from '../src/sales/objects/lead.hook';
import quoteHooks from '../src/revenue/objects/quote.hook';
import { committedFile, hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';

/**
 * A deleted contact, deal or account comes back from the recycle bin although a
 * settled quote, a closed deal or a converted lead named it (hotcrm#3192), and a
 * settled record still takes no other link. Everything goes through REST, so the
 * hooks run as they ship.
 */
type Rec = Record<string, any>;

let verify: VerifyStack;
let manager: Person;
let admin: string;
let n = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  manager = await signUpPerson(verify, 'manager@restore-settled.test', {
    name: 'Settled Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  admin = await verify.signIn();
}, 180_000);

const send = async (as: string, method: string, path: string, body?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.apiAs(as, method, path, body);
  return { status: res.status, body: (await res.json()) as Rec };
};
const row = async (object: string, id: string): Promise<Rec | undefined> => (await verify.rows(object, { id }))[0];
const remove = async (object: string, id: string): Promise<string> => {
  const gone = await send(manager.token, 'DELETE', `/data/${object}/${id}`);
  expect(gone.status, JSON.stringify(gone.body)).toBe(200);
  expect(gone.body.recycleBinEntryId).toBeTruthy();
  return String(gone.body.recycleBinEntryId);
};
const restore = (object: string, entry: string, as: string = manager.token) =>
  send(as, 'POST', `/data/${object}/recycle-bin/${entry}/restore`);

interface World { home: string; contact: string; otherContact: string; deal: string; otherDeal: string }
/** Records to name: the contacts stand on an account of their own, so it can be deleted with them. */
const world = async (): Promise<World> => {
  const m = ++n;
  const [home, seat] = await verify.seed('crm_account', ['Home', 'Seat'].map((k) => ({
    name: `Settled ${k} ${m}`, type: 'customer', industry: 'technology', owner_id: manager.id,
  })));
  const contacts = await verify.seed('crm_contact', ['Ada', 'Grace'].map((first) => ({
    first_name: first, last_name: `Settled${m}`, email: `${first}${m}@restore-settled.test`, crm_account: seat!.id, owner_id: manager.id,
  })));
  const deals = await verify.seed('crm_opportunity', [1, 2].map((i) => ({
    name: `Named Deal ${m}.${i}`, amount: 1_000, stage: 'proposal', close_date: '2030-06-30', crm_account: home!.id, owner_id: manager.id,
  })));
  return {
    home: String(home!.id), contact: String(contacts[0]!.id), otherContact: String(contacts[1]!.id),
    deal: String(deals[0]!.id), otherDeal: String(deals[1]!.id),
  };
};

const quote = (status: string) => async (w: World): Promise<string> => {
  const [q] = await verify.seed('crm_quote', [{
    name: `Settled Quote ${n}`, status, crm_account: w.home, crm_contact: w.contact, crm_opportunity: w.deal,
    quote_date: '2026-01-01', expiration_date: '2030-12-31', owner_id: manager.id,
    ...(status === 'accepted' ? { signed_copy: await committedFile(verify, manager.id) } : {}),
  }]);
  return String(q!.id);
};
const deal = (stage: string) => async (w: World): Promise<string> => {
  const [d] = await verify.seed('crm_opportunity', [{
    name: `Closed Deal ${n}`, stage, amount: 10, close_date: '2026-01-01', crm_account: w.home, primary_contact: w.contact, owner_id: manager.id,
    ...(stage === 'closed_won' ? { win_reason: 'better_price' } : { loss_reason: 'price' }),
  }]);
  return String(d!.id);
};
const lead = (extra: (w: World) => Rec = () => ({})) => async (w: World): Promise<string> => {
  const [l] = await verify.seed('crm_lead', [{
    is_converted: true, status: 'converted', converted_date: '2026-01-01', company: 'Acme', first_name: 'Lin', last_name: `Settled${n}`,
    email: `lead${n}@restore-settled.test`, rating: 1, owner_id: manager.id,
    converted_account: w.home, converted_contact: w.contact, converted_opportunity: w.deal, ...extra(w),
  }]);
  return String(l!.id);
};
const duplicate = lead((w) => ({
  converted_contact: w.otherContact, duplicate_of_type: 'crm_contact', duplicate_of_contact: w.contact, duplicate_status: 'suspected',
}));

/** [holder, link, deleted object, settle] */
const CASES: Array<[string, string, string, 'contact' | 'deal', (w: World) => Promise<string>]> = [
  ...['accepted', 'rejected', 'expired'].flatMap((s) => [
    [`${s} quote`, 'crm_quote', 'crm_opportunity', 'deal', quote(s)] as (typeof CASES)[number],
    [`${s} quote`, 'crm_quote', 'crm_contact', 'contact', quote(s)] as (typeof CASES)[number],
  ]),
  ['won deal', 'crm_opportunity', 'primary_contact', 'contact', deal('closed_won')],
  ['lost deal', 'crm_opportunity', 'primary_contact', 'contact', deal('closed_lost')],
  ['converted lead', 'crm_lead', 'converted_contact', 'contact', lead()],
  ['converted lead', 'crm_lead', 'converted_opportunity', 'deal', lead()],
  ['converted lead', 'crm_lead', 'duplicate_of_contact', 'contact', duplicate],
];
const TARGET = { contact: 'crm_contact', deal: 'crm_opportunity' } as const;

describe.each(CASES)('a %s (%s.%s)', (_label, holder, link, kind, settle) => {
  it('takes back the record it named, and no other', async () => {
    const w = await world();
    const id = await settle(w);
    const target = TARGET[kind];
    const before = await row(holder, id);
    expect(before![link]).toBe(w[kind]);

    const entry = await remove(target, w[kind]);
    expect((await row(holder, id))![link] ?? null).toBeNull();

    const other = kind === 'contact' ? w.otherContact : w.otherDeal;
    const said: string[] = [];
    for (const value of [other, w[kind]]) {
      const byHand = await send(manager.token, 'PATCH', `/data/${holder}/${id}`, { [link]: value });
      expect([byHand.status, byHand.body.code], JSON.stringify(byHand.body)).toEqual([409, 'RECORD_LOCKED']);
      expect((await row(holder, id))![link] ?? null, 'not by hand').toBeNull();
      said.push(String(byHand.body.userMessage));
    }
    expect(said[0], 'names the record it refused on').toContain(String(before!.display_title ?? before!.name));
    expect(said[1], 'does not tell a deleted record from a live one').toBe(said[0]);

    const back = await restore(target, entry);
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    expect((await row(target, w[kind]))?.id).toBe(w[kind]);
    const after = await row(holder, id);
    expect(after![link]).toBe(w[kind]);
  });
});

describe('the evidence is the delete itself', () => {
  it('a contact deleted with its account comes back with it, as an administrator restores it', async () => {
    const w = await world();
    const id = await deal('closed_won')(w);
    const seat = String((await row('crm_contact', w.contact))!.crm_account);
    const entry = await remove('crm_account', seat);
    expect((await row('crm_opportunity', id))!.primary_contact ?? null).toBeNull();
    const back = await restore('crm_account', entry, admin);
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    expect((await row('crm_opportunity', id))!.primary_contact).toBe(w.contact);
  });

  it('a new contact under the old id is not the one the deal named', async () => {
    const w = await world();
    const id = await deal('closed_won')(w);
    const seat = String((await row('crm_contact', w.contact))!.crm_account);
    const born = (await row('crm_contact', w.contact))!.created_at;
    await remove('crm_contact', w.contact);
    const made = await send(admin, 'POST', '/data/crm_contact', {
      id: w.contact, first_name: 'Someone', last_name: 'Else', email: `else${n}@restore-settled.test`, crm_account: seat,
      created_at: born,
    });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect((await row('crm_contact', w.contact))?.last_name, 'the platform takes the old id').toBe('Else');
    const byHand = await send(admin, 'PATCH', `/data/crm_opportunity/${id}`, { primary_contact: w.contact });
    expect([byHand.status, byHand.body.code], JSON.stringify(byHand.body)).toEqual([409, 'RECORD_LOCKED']);
    expect((await row('crm_opportunity', id))!.primary_contact ?? null).toBeNull();
  });

  it('a business field riding along is refused as before', async () => {
    const w = await world();
    const id = await deal('closed_won')(w);
    await remove('crm_contact', w.contact);
    const byHand = await send(admin, 'PATCH', `/data/crm_opportunity/${id}`, { primary_contact: w.otherContact, amount: 99 });
    expect(byHand.status).toBe(409);
    expect(byHand.body.code).toBe('RECORD_LOCKED');
    expect(await row('crm_opportunity', id)).toMatchObject({ amount: 10 });
  });
});

// A link a freeze hands on and this hook does not know would be filled by hand.
it('judges every link the three freezes hand on', () => {
  const source = (hook: Rec): string => extractHookBody(hook.handler, hook.name).source;
  for (const [object, hooks, freeze, judge] of [
    ['crm_quote', quoteHooks, 'quote_workflow', 'quote_restored_link'],
    ['crm_opportunity', oppHooks, 'opportunity_lifecycle', 'opportunity_restored_link'],
    ['crm_lead', leadHooks, 'lead_automation', 'lead_restored_link'],
  ] as const) {
    const judged = source((allHooks as Rec[]).find((h) => h.name === judge && h.object === object)!);
    const body = source((hooks as Rec[]).find((h) => h.name === freeze)!);
    const handedOn = [...new RegExp('REFERENCE_FIELDS = new Set\\(\\[([^\\]]*)\\]').exec(body)![1]!.matchAll(/["']([^"']+)["']/g)].map((m) => m[1]);
    const known = [...new RegExp(`${object}: \\{([^}]*)\\}`).exec(judged)![1]!.matchAll(/(\w+):/g)].map((m) => m[1]);
    expect(known.sort(), object).toEqual(handedOn.sort());
  }
});

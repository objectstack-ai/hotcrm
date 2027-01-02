// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, daysFromNow, recordEngineWrites, systemUpdate, type Person } from './helpers/verify-stack';
import { screenOf } from './helpers/enroll-members';

type Rec = Record<string, any>;

/**
 * Enroll Members and Add Products write their list in one step (#3109).
 *
 * They used to write one record at a time, and every new member had the whole
 * campaign recounted: 7 people took 21 seconds on a hosted environment. What
 * must not change with the speed is who is added and what the run says, so the
 * cases pin: one write and one recount for the list; the campaign's numbers
 * right when the run answers, two runs at once included; and one refused
 * person left out, alone, and named in the run log.
 */

let verify: VerifyStack;
let marketer: Person;
let manager: Person;
let k = 0;
beforeAll(async () => {
  verify = await hotcrmStack();
  marketer = await signUpPerson(verify, 'marketer@mass-add-one-write.test', {
    name: 'Mass Marketer', positions: ['crm_marketing_user'], permissionSets: ['marketing_user'],
  });
  manager = await signUpPerson(verify, 'manager@mass-add-one-write.test', {
    name: 'Mass Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
}, 120_000);

const BUDGET_MS = 60_000;

const campaignOf = async (): Promise<Rec> => (await verify.seed('crm_campaign', [{
  name: `Mass Push ${++k}`, status: 'in_progress', start_date: daysFromNow(-7), end_date: daysFromNow(30), owner_id: marketer.id,
}]))[0]!;
/** `n` contacts of a department that no other case uses. */
const contactsOf = async (department: string, n: number): Promise<Rec[]> => {
  const [account] = await verify.seed('crm_account', [{ name: `Mass Account ${++k}`, owner_id: marketer.id }]);
  const j = ++k;
  return verify.seed('crm_contact', Array.from({ length: n }, (_, i) => ({
    first_name: 'Mia', last_name: `Mass ${j}.${i}`, crm_account: account!.id, department,
    email: `mia.${j}.${i}@mass-add-one-write.test`, email_opt_out: false, owner_id: marketer.id,
  })));
};
const membersOf = (campaign: Rec) => verify.rows('crm_campaign_member', { crm_campaign: campaign.id });
const campaignNow = async (campaign: Rec): Promise<Rec> => (await verify.rows('crm_campaign', { id: campaign.id }))[0]!;

/** Enroll Members up to its confirmation, and the answer to it. */
const ask = async (campaign: Rec, department: string): Promise<Rec> => {
  const run = await verify.flows.run('campaign_enrollment', { recordId: campaign.id }, { as: marketer.token });
  const asked = (await verify.flows.resume(run as never, { memberSource: 'contacts', contactDepartment: department }, { as: marketer.token })) as Rec;
  expect(screenOf(asked)?.nodeId).toBe('confirm');
  return asked;
};
const confirm = async (asked: Rec): Promise<Rec> =>
  (await verify.flows.resume(asked as never, { confirmChoice: 'enroll' }, { as: marketer.token })) as Rec;
const added = (answer: Rec): { added: number; already: number } => {
  const m = /^(\d+) added to the campaign, (\d+) already members/.exec(String(screenOf(answer)?.description));
  expect(m, `no counts: ${JSON.stringify(screenOf(answer) ?? answer.refusalMessage)}`).toBeTruthy();
  return { added: Number(m![1]), already: Number(m![2]) };
};

/** The list writes and the single writes `object` receives while `work` runs. */
async function writesDuring(object: string, work: () => Promise<unknown>) {
  const many = vi.spyOn(verify.kernel.getService<Rec>('objectql'), 'insertMany');
  const engine = recordEngineWrites(verify);
  try {
    await work();
    return {
      lists: many.mock.calls.filter((call) => call[0] === object).map((call) => (call[1] as Rec[]).length),
      recounts: engine.of('crm_campaign', 'update').filter((w) => 'num_sent' in (w.args[1] as Rec)).length,
    };
  } finally {
    engine.restore();
    many.mockRestore();
  }
}

describe('Enroll Members writes its list in one step (#3109)', () => {
  it('one write and one recount for the whole list, and the campaign is right when the run answers', async () => {
    const campaign = await campaignOf();
    const people = await contactsOf('operations', 12);
    const asked = await ask(campaign, 'operations');
    let done: Rec = {};
    const wrote = await writesDuring('crm_campaign_member', async () => { done = await confirm(asked); });

    // The demo data has people in this department too.
    const { added: n, already } = added(done);
    expect(already).toBe(0);
    expect(n).toBeGreaterThanOrEqual(12);
    expect(wrote).toEqual({ lists: [n], recounts: 1 });
    // Read at once: nothing is still counting in the background.
    expect(await campaignNow(campaign)).toMatchObject({ num_sent: n, num_leads: 0 });
    const members = await membersOf(campaign);
    expect(members).toHaveLength(n);
    expect(members.map((m) => m.crm_contact)).toEqual(expect.arrayContaining(people.map((p) => p.id)));
    for (const m of members) {
      expect(m).toMatchObject({ status: 'sent', has_responded: false, created_by: marketer.id });
      expect(m.added_date).toBeTruthy();
    }
  }, BUDGET_MS);

  it('more than one group of fifty: everybody is added, and counted once a group', async () => {
    const campaign = await campaignOf();
    await contactsOf('finance', 60);
    const asked = await ask(campaign, 'finance');
    let done: Rec = {};
    const wrote = await writesDuring('crm_campaign_member', async () => { done = await confirm(asked); });
    const shown = added(done);
    expect(shown.added).toBeGreaterThanOrEqual(60);
    expect(wrote.lists).toHaveLength(Math.ceil(shown.added / 50));
    expect(wrote.recounts).toBe(wrote.lists.length);
    expect(await campaignNow(campaign)).toMatchObject({ num_sent: shown.added });
  }, BUDGET_MS);

  it('a list across several campaigns recounts them in one fixed order, so two lists cannot wait for each other', async () => {
    const ids = [(await campaignOf()).id, (await campaignOf()).id, (await campaignOf()).id].map(String).sort();
    const people = await contactsOf('operations', 6);
    for (const order of [ids, [...ids].reverse()]) {
      const engine = recordEngineWrites(verify);
      try {
        await verify.seed('crm_campaign_member', order.map((id, i) => ({
          crm_campaign: id, crm_contact: people.shift()!.id, status: 'sent',
        })));
        expect(engine.of('crm_campaign', 'update').filter((w) => 'num_sent' in (w.args[1] as Rec)).map((w) => (w.args[1] as Rec).id)).toEqual(ids);
      } finally {
        engine.restore();
      }
    }
  }, BUDGET_MS);

  it('two runs at once on one campaign: nobody is added twice, both runs say what they did, and the count is right', async () => {
    const campaign = await campaignOf();
    await contactsOf('support', 20);
    const [first, second] = [await ask(campaign, 'support'), await ask(campaign, 'support')];
    const runs = (await Promise.all([confirm(first), confirm(second)])).map(added);

    const members = await membersOf(campaign);
    const people = members.map((m) => m.crm_contact);
    expect(new Set(people).size, 'somebody was added twice').toBe(people.length);
    expect(runs[0]!.added + runs[1]!.added).toBe(members.length);
    for (const run of runs) expect(run.added + run.already).toBe(members.length);
    expect(await campaignNow(campaign)).toMatchObject({ num_sent: members.length });
  }, BUDGET_MS);

  it('one person who opted out meanwhile is refused alone, and the run log says who and why', async () => {
    const campaign = await campaignOf();
    const people = await contactsOf('hr', 5);
    const asked = await ask(campaign, 'hr');
    const shown = Number(/^(\d+) to be added/.exec(String(screenOf(asked)!.description))![1]);
    await systemUpdate(verify, 'crm_contact', { id: people[2]!.id, email_opt_out: true });

    const done = await confirm(asked);
    expect(done.status).toBe('refused');
    expect(String(done.refusalMessage)).toContain(`refused for 1 of the people selected: ${shown - 1} added, 0 already members`);
    const members = (await membersOf(campaign)).map((m) => m.crm_contact);
    expect(members).toHaveLength(shown - 1);
    expect(members).not.toContain(people[2]!.id);
    expect(await campaignNow(campaign)).toMatchObject({ num_sent: shown - 1 });

    const log = (await verify.kernel.getService<Rec>('automation').getRun(asked.runId)) as Rec;
    const sentences = JSON.stringify(log.steps).match(/[^"]*has opted out of email, so the contact was not added to the campaign/g) ?? [];
    expect(sentences.some((sentence) => sentence.includes(String(people[2]!.last_name))), 'the run log names nobody').toBe(true);
  }, BUDGET_MS);
});

describe('Add Products writes its list in one step (#3109)', () => {
  const bookOf = async (): Promise<Rec> =>
    verify.hooks.run('crm_price_book', 'insert', { name: `Mass Book ${++k}`, is_active: true }, { as: manager.token });
  const start = async (book: Rec): Promise<Rec> =>
    (await verify.flows.run('price_book_add_products', { recordId: book.id }, { as: manager.token })) as Rec;
  const price = async (run: Rec): Promise<Rec> =>
    (await verify.flows.resume(run as never, { percentOfList: 80 }, { as: manager.token })) as Rec;
  const priced = (answer: Rec): { added: number; already: number } => {
    const m = /^(\d+) products added to .*, (\d+) already priced there/.exec(String(screenOf(answer)?.description));
    expect(m, `no counts: ${JSON.stringify(screenOf(answer) ?? answer.refusalMessage)}`).toBeTruthy();
    return { added: Number(m![1]), already: Number(m![2]) };
  };

  it('one write for all products, and a second run adds nothing', async () => {
    const book = await bookOf();
    let done: Rec = {};
    const run = await start(book);
    const wrote = await writesDuring('crm_price_book_entry', async () => { done = await price(run); });
    const { added: n, already } = priced(done);
    expect(n).toBeGreaterThan(5);
    expect(already).toBe(0);
    expect(wrote.lists).toEqual([n]);
    expect(priced(await price(await start(book)))).toEqual({ added: 0, already: n });
    expect(await verify.rows('crm_price_book_entry', { crm_price_book: book.id })).toHaveLength(n);
  }, BUDGET_MS);

  it('two runs at once on one book: one entry per product', async () => {
    const book = await bookOf();
    const [first, second] = [await start(book), await start(book)];
    const runs = (await Promise.all([price(first), price(second)])).map(priced);
    const entries = await verify.rows('crm_price_book_entry', { crm_price_book: book.id });
    expect(new Set(entries.map((e) => e.crm_product)).size, 'a product was priced twice').toBe(entries.length);
    expect(runs[0]!.added + runs[1]!.added).toBe(entries.length);
  }, BUDGET_MS);

  it('a price stored between the two looks: the second entry is refused after its insert, naming the product', async () => {
    // Two runs on PostgreSQL both look before either has stored. This database
    // runs writers one after another, so the other run's entry is put in on the
    // driver once the first look is over, just ahead of the row being inserted.
    const book = await bookOf();
    const [product] = await verify.rows('crm_product', { is_active: true });
    const driver = verify.kernel.getService<Rec>('objectql').getDriverForObject('crm_price_book_entry') as Rec;
    const create = driver.create.bind(driver) as (...args: unknown[]) => Promise<Rec>;
    let staged = 0;
    const spy = vi.spyOn(driver, 'create').mockImplementation(async (...args: unknown[]) => {
      if (args[0] === 'crm_price_book_entry' && staged === 0) {
        staged += 1;
        await create(args[0], { ...(args[1] as Rec), id: `other-run-${++k}` }, args[2]);
      }
      return create(...args);
    });
    const refused = await verify.hooks.run('crm_price_book_entry', 'insert', {
      crm_price_book: book.id, crm_product: product!.id, list_price: 10, is_active: true,
    }, { as: manager.token }).then(() => null, (e: Rec) => e).finally(() => spy.mockRestore());
    expect(staged, 'control: the other entry was stored').toBe(1);
    expect(refused).toMatchObject({ code: 'DUPLICATE_VALUE', status: 409 });
    expect(String(refused!.message)).toContain(`${book.name} already has a price for ${product!.name}.`);
  }, BUDGET_MS);

  it('a list that names one product twice is refused whole, naming the product', async () => {
    const book = await bookOf();
    const [product] = await verify.rows('crm_product', { is_active: true });
    const line = { crm_price_book: book.id, crm_product: product!.id, list_price: 10, is_active: true };
    const refused = await verify.seed('crm_price_book_entry', [line, line]).then(() => null, (e: Rec) => e);
    expect(refused).toMatchObject({ code: 'DUPLICATE_VALUE' });
    expect(String(refused!.message)).toContain(`${book.name} already has a price for ${product!.name}.`);
    expect(await verify.rows('crm_price_book_entry', { crm_price_book: book.id })).toHaveLength(0);
  }, BUDGET_MS);
});

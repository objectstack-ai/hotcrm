// Copyright (c) 2027 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import quoteHooks from '../src/revenue/objects/quote.hook';
import {
  QUOTE_APPROVED, committedFile, hotcrmStack, runShippedHook, signUpPerson, systemUpdate, type Person,
} from './helpers/verify-stack';

/**
 * Accepting a quote closes its opportunity as the person who accepts
 * (`quote_on_accepted`). A quote follows its account and an opportunity is its
 * owner's, so Bob, who works Ann's customer through the territory rule, can
 * edit her quote and not her deal. His acceptance is refused (hotcrm#3286):
 * the quote stays Presented, the deal open, and no order is made.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let ann: Person;
let bob: Person;
let manager: Person;
const SENTENCE = 'Accepting this quote closes its opportunity as won, and you cannot edit that opportunity. Ask the opportunity\'s owner or a sales manager to accept the quote, or to share the opportunity with you for editing.';

beforeAll(async () => {
  verify = await hotcrmStack();
  ann = await signUpPerson(verify, 'ann@accept.test', { name: 'ann', positions: ['crm_sales_rep'] });
  bob = await signUpPerson(verify, 'bob@accept.test', { name: 'bob', positions: ['crm_sales_rep', 'crm_na_sales_team'] });
  manager = await signUpPerson(verify, 'manager@accept.test', { name: 'manager', positions: ['crm_sales_manager'] });
}, 240_000);

let n = 0;
const one = async (object: string, doc: Rec): Promise<string> => String((await verify.seed(object, [doc]))[0]!.id);
const row = async (object: string, id: string): Promise<Rec | undefined> => (await verify.rows(object, { id }))[0] as Rec | undefined;
const send = async (who: Person, method: string, path: string, body?: Rec, locale = 'en'): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(`/api/v1${path}`, {
    method, headers: { 'content-type': 'application/json', authorization: `Bearer ${who.token}`, 'accept-language': locale },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) as Rec : {} };
};
interface Offer { account: string; deal: string; quote: string }
const newDeal = (account: string, over: Rec = {}): Promise<string> => one('crm_opportunity', {
  name: 'Secret deal', crm_account: account, stage: 'proposal', amount: 500, close_date: '2030-01-01', owner_id: ann.id, ...over,
});
const newQuote = async (account: string, deal: string, over: Rec = {}): Promise<string> => one('crm_quote', {
  name: `Offer ${++n}`, status: 'presented', crm_account: account, owner_id: ann.id, quote_date: '2026-01-01', expiration_date: '2030-12-31',
  crm_contact: await one('crm_contact', { first_name: 'Con', last_name: `Tact ${n}`, email: `con-${n}@accept.test`, crm_account: account }),
  ...(deal ? { crm_opportunity: deal } : {}), subtotal: 100, signed_copy: await committedFile(verify, ann.id), ...QUOTE_APPROVED, ...over,
});
/** Ann's presented quote for a customer of Bob's territory, on her deal, or on none (`null`). */
const offer = async (over: Rec | null = {}): Promise<Offer> => {
  const account = await one('crm_account', { name: `Customer ${++n}`, type: 'prospect', owner_id: ann.id, billing_address: { country: 'US' } });
  await vi.waitFor(async () => expect((await send(bob, 'GET', `/data/crm_account/${account}`)).status).toBe(200), { timeout: 10_000, interval: 100 });
  const deal = over ? await newDeal(account, over) : '';
  return { account, deal, quote: await newQuote(account, deal) };
};
const accept = (who: Person, quote: string, over: Rec = {}, locale = 'en'): Promise<{ status: number; body: Rec }> =>
  send(who, 'PATCH', `/data/crm_quote/${quote}`, { status: 'accepted', ...over }, locale);
const orders = (quote: string): Promise<Rec[]> => verify.rows('crm_sales_order', { crm_quote: quote }) as Promise<Rec[]>;
const said = ({ status, body }: { status: number; body: Rec }): unknown[] => [status, body.code, body.error];
/** Nothing of the acceptance is left, also a while later. */
const untouched = async ({ deal, quote }: Offer, stage = 'proposal'): Promise<void> => {
  await new Promise((r) => setTimeout(r, 700));
  const opportunity = await row('crm_opportunity', deal);
  expect([(await row('crm_quote', quote))?.status, opportunity?.stage, opportunity?.amount]).toEqual(['presented', stage, 500]);
  expect((await row('crm_quote', quote))?.crm_opportunity).toBe(deal);
  expect(await orders(quote)).toEqual([]);
};
const taken = async (quote: string, deal = ''): Promise<void> => {
  await vi.waitFor(async () => expect(await orders(quote)).toHaveLength(1), { timeout: 15_000, interval: 100 });
  await new Promise((r) => setTimeout(r, 500));
  expect([(await row('crm_quote', quote))?.status, (await orders(quote)).length]).toEqual(['accepted', 1]);
  if (deal) expect((await row('crm_opportunity', deal))?.stage).toBe('closed_won');
};
const share = async (deal: string, accessLevel: 'read' | 'edit'): Promise<void> => {
  expect((await send(ann, 'POST', `/data/crm_opportunity/${deal}/shares`, { recipientType: 'user', recipientId: bob.id, accessLevel })).status).toBe(201);
  const probe = () => (accessLevel === 'read'
    ? send(bob, 'GET', `/data/crm_opportunity/${deal}`) : send(bob, 'PATCH', `/data/crm_opportunity/${deal}`, { next_step: 'x' }));
  await vi.waitFor(async () => expect((await probe()).status).toBe(200), { timeout: 10_000, interval: 100 });
};

describe('a colleague\'s quote, whose opportunity the person cannot edit (#3286)', () => {
  it('Bob opens the quote and not the deal: refused, and nothing is accepted, closed or ordered', async () => {
    const made = await offer();
    expect((await send(bob, 'GET', `/data/crm_quote/${made.quote}`)).status, 'the premise').toBe(200);
    expect((await send(bob, 'GET', `/data/crm_opportunity/${made.deal}`)).status, 'the premise').not.toBe(200);
    const answer = await accept(bob, made.quote);
    expect(said(answer)).toEqual([403, 'FORBIDDEN', SENTENCE]);
    for (const hidden of ['Secret deal', made.deal, ann.id]) expect(JSON.stringify(answer.body)).not.toContain(hidden);
    await untouched(made);
  }, 60_000);

  it('Bob only reads the deal: refused the same; shared with him for editing, the same quote is accepted', async () => {
    const made = await offer();
    await share(made.deal, 'read');
    expect(said(await accept(bob, made.quote))).toEqual([403, 'FORBIDDEN', SENTENCE]);
    await untouched(made);
    await share(made.deal, 'edit');
    expect((await accept(bob, made.quote)).status).toBe(200);
    await taken(made.quote, made.deal);
  }, 90_000);

  it('a deal Bob cannot open gives one answer, whatever its state', async () => {
    const answers: unknown[] = [];
    for (const [over, first] of [[{}, false], [{}, true], [{ stage: 'closed_won', win_reason: 'better_price' }, true], [{ stage: 'closed_won', win_reason: 'better_price' }, false],
      [{ stage: 'closed_lost', loss_reason: 'price' }, false], [{ approval_status: 'pending' }, false]] as const) {
      const made = await offer(over);
      if (first) await newQuote(made.account, made.deal, { name: 'First', status: 'accepted' });
      answers.push(said(await accept(bob, made.quote)));
      await untouched(made, String((over as Rec).stage ?? 'proposal'));
    }
    expect(answers).toEqual(Array(6).fill([403, 'FORBIDDEN', SENTENCE]));
  }, 120_000);

  it('a deal Bob reads that is already won has nothing to close: accepted', async () => {
    const { deal, quote } = await offer({ stage: 'closed_won', win_reason: 'better_price' });
    await share(deal, 'read');
    expect((await accept(bob, quote)).status).toBe(200);
    await taken(quote, deal);
  }, 60_000);

  it('the Accept Quote button shows the sentence', async () => {
    const made = await offer();
    await expect(verify.actions.run('crm_quote', 'accept_quote', { as: bob.token, recordId: made.quote })).rejects.toThrow(SENTENCE);
    await untouched(made);
  }, 60_000);

  it('each language has the sentence', async () => {
    const { deal, quote } = await offer();
    for (const level of [null, 'read'] as const) { // unopened, `quote_accept_opportunity`; read, `quote_on_accepted`
      if (level) await share(deal, level);
      for (const [locale, words] of [['zh-CN', '请让商机的负责人或销售经理来接受'], ['ja-JP', '商談を編集できるように共有'], ['es-ES', 'comparta la oportunidad con usted']] as const) {
        expect(String((await accept(bob, quote, {}, locale)).body.error), `${level} ${locale}`).toContain(words);
      }
    }
  }, 60_000);

  it('the owner and the sales manager accept: one order, Closed Won at the quote\'s net', async () => {
    for (const who of [() => ann, () => manager]) {
      const { deal, quote } = await offer();
      expect((await accept(who(), quote)).status).toBe(200);
      await taken(quote, deal);
      expect((await row('crm_opportunity', deal))?.amount).toBe(100);
    }
  }, 60_000);

  it('without an opportunity, Bob accepts', async () => {
    const { quote } = await offer(null);
    expect((await accept(bob, quote)).status).toBe(200);
    await taken(quote);
  }, 60_000);

  it('an opportunity without an owner: the sales manager accepts', async () => {
    const { deal, quote } = await offer({ owner_id: null });
    expect((await row('crm_opportunity', deal))?.owner_id ?? null, 'the premise').toBeNull();
    expect((await accept(manager, quote)).status).toBe(200);
    await taken(quote, deal);
  }, 60_000);

  it('a system write is not judged, and closes the deal', async () => {
    const { deal, quote } = await offer();
    await systemUpdate(verify, 'crm_quote', { id: quote, status: 'accepted' });
    await taken(quote, deal);
  }, 60_000);

  it('a close that fails for another reason leaves the acceptance standing', async () => {
    const { deal, quote } = await offer();
    const ql = verify.kernel.getService<Rec>('objectql');
    const packageId = 'test.3286.close-fault';
    ql.registerHook('beforeUpdate', (ctx: Rec) => {
      if (ctx.input?.data?.stage === 'closed_won' || ctx.input?.stage === 'closed_won') throw new Error('not today');
    }, { object: 'crm_opportunity', packageId });
    try {
      expect((await accept(ann, quote)).status).toBe(200);
      await taken(quote);
      expect((await row('crm_opportunity', deal))?.stage).toBe('proposal');
    } finally {
      ql.unregisterHooksByPackage(packageId);
    }
  }, 60_000);

  it('the built hooks, in the platform\'s sandbox, give the same verdicts', async () => {
    const run = (name: string, event: string, { deal, quote }: Offer): Promise<string> =>
      runShippedHook(verify, (quoteHooks as Rec[]).find((h) => h.name === name)!, {
        event, as: bob.token, input: { id: quote, status: 'accepted' }, previous: { id: quote, crm_opportunity: deal, status: 'presented' },
      }).then(() => 'passed', (e: Error) => e.message);
    const made = await offer();
    expect(await run('quote_accept_opportunity', 'beforeUpdate', made)).toContain(SENTENCE);
    await share(made.deal, 'read');
    expect(await run('quote_accept_opportunity', 'beforeUpdate', made)).toBe('passed');
    expect(await run('quote_on_accepted', 'afterUpdate', made)).toContain(SENTENCE);
    expect((await row('crm_opportunity', made.deal))?.stage).toBe('proposal');
    await share(made.deal, 'edit');
    expect(await run('quote_on_accepted', 'afterUpdate', made)).toBe('passed');
    expect((await row('crm_opportunity', made.deal))?.stage).toBe('closed_won');
  }, 60_000);
});

describe('the save that accepts also changes the opportunity (#3287)', () => {
  const BOTH = 'A quote cannot be accepted in the same save that changes or empties its opportunity. Save the opportunity first, then accept the quote.';
  const VERDICT = [400, 'VALIDATION_FAILED', BOTH];

  it('emptied: refused, the quote and its deal as they were, no order; then accepted alone', async () => {
    const made = await offer();
    for (const nothing of [null, '']) expect(said(await accept(ann, made.quote, { crm_opportunity: nothing }))).toEqual(VERDICT);
    await untouched(made);
    expect((await accept(ann, made.quote)).status).toBe(200);
    await taken(made.quote, made.deal);
  }, 60_000);

  it('another deal named: refused the same, and neither deal moves; one the person cannot open answers no differently', async () => {
    const made = await offer();
    const own = await newDeal(made.account, { name: 'Own' });
    const unopened = await newDeal(made.account, { name: 'Other', owner_id: manager.id, stage: 'closed_lost', loss_reason: 'price' });
    for (const named of [own, unopened, 'nowhere']) expect(said(await accept(ann, made.quote, { crm_opportunity: named }))).toEqual(VERDICT);
    await untouched(made);
    expect((await row('crm_opportunity', own))?.stage).toBe('proposal');
  }, 60_000);

  it('a deal named on a quote that had none: refused the same', async () => {
    const { account, quote } = await offer(null);
    expect(said(await accept(ann, quote, { crm_opportunity: await newDeal(account) }))).toEqual(VERDICT);
    expect([(await row('crm_quote', quote))?.status, await orders(quote)]).toEqual(['presented', []]);
  }, 60_000);

  it('the same deal sent again is no change', async () => {
    const { deal, quote } = await offer();
    expect((await accept(ann, quote, { crm_opportunity: deal })).status).toBe(200);
    await taken(quote, deal);
  }, 60_000);

  it('emptied on the draft, accepted later: accepted, and no deal is touched', async () => {
    const made = await offer();
    const quote = await newQuote(made.account, made.deal, { status: 'draft' });
    expect((await send(ann, 'PATCH', `/data/crm_quote/${quote}`, { crm_opportunity: null })).status).toBe(200);
    await systemUpdate(verify, 'crm_quote', { id: quote, status: 'in_review' });
    await systemUpdate(verify, 'crm_quote', { id: quote, status: 'presented', ...QUOTE_APPROVED });
    expect((await accept(ann, quote)).status).toBe(200);
    await taken(quote);
    await untouched(made);
  }, 60_000);

  it('a person\'s import is judged as that person: the row is refused', async () => {
    const made = await offer();
    const quote_number = (await row('crm_quote', made.quote))?.quote_number;
    const load = async (over: Rec): Promise<Rec> => (await send(ann, 'POST', '/data/crm_quote/import', {
      format: 'json', writeMode: 'update', matchFields: ['quote_number'], rows: [{ quote_number, status: 'accepted', ...over }],
    })).body.results[0] as Rec;
    const other = await newDeal(made.account, { name: 'Import target' });
    expect(await load({ crm_opportunity: other })).toMatchObject({ ok: false, code: 'VALIDATION_FAILED', error: BOTH });
    await untouched(made);
    expect(await load({})).toMatchObject({ ok: true });
    await taken(made.quote, made.deal);
  }, 60_000);

  it('a system write passes, and the deal as saved is the one closed', async () => {
    const emptied = await offer();
    await systemUpdate(verify, 'crm_quote', { id: emptied.quote, status: 'accepted', crm_opportunity: null });
    await taken(emptied.quote);
    expect((await row('crm_opportunity', emptied.deal))?.stage).toBe('proposal');
    const moved = await offer();
    const other = await newDeal(moved.account, { name: 'Other' });
    await systemUpdate(verify, 'crm_quote', { id: moved.quote, status: 'accepted', crm_opportunity: other });
    await taken(moved.quote, other);
    expect((await row('crm_opportunity', moved.deal))?.stage).toBe('proposal');
  }, 60_000);

  it('each language has the sentence', async () => {
    const { quote } = await offer();
    for (const [locale, words] of [['zh-CN', '请先保存商机，再接受报价单'], ['ja-JP', '先に商談を保存してから'], ['es-ES', 'Guarde primero la oportunidad']] as const) {
      expect(String((await accept(ann, quote, { crm_opportunity: null }, locale)).body.error), locale).toContain(words);
    }
  }, 60_000);

  it('the built hook, in the platform\'s sandbox, refuses it', async () => {
    const { deal, quote } = await offer();
    const run = (crm_opportunity: string | null): Promise<string> => runShippedHook(verify, (quoteHooks as Rec[]).find((h) => h.name === 'quote_accept_opportunity')!, {
      event: 'beforeUpdate', as: ann.token, input: { id: quote, status: 'accepted', crm_opportunity }, previous: { id: quote, crm_opportunity: deal, status: 'presented' },
    }).then(() => 'passed', (e: Error) => e.message);
    expect(await run(null)).toContain(BOTH);
    expect(await run(deal)).toBe('passed');
  }, 60_000);
});

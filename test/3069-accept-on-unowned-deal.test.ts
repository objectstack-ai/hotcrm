// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import quoteHooks from '../src/revenue/objects/quote.hook';
import { committedFile, hotcrmStack, runShippedHook, signUpPerson, type Person } from './helpers/verify-stack';
import { salesDocuments, type Rec } from './helpers/sales-documents';

/**
 * Accepting a quote closes its deal as the person accepting
 * (`quote_on_accepted`). A quote is its own owner's (hotcrm#3069 part C), so
 * that person may not be able to edit the deal: then the acceptance is refused,
 * the quote stays Presented, the deal open, and no order is made.
 */

let verify: VerifyStack;
let ann: Person;
let bob: Person;
let manager: Person;
const { one, row, send, account, document, force, letters, share } = salesDocuments(() => verify);
const SENTENCE = 'Accepting this quote closes its opportunity as won, and you cannot edit that opportunity. Ask the opportunity\'s owner or a sales manager to accept the quote, or to share the opportunity with you for editing.';

beforeAll(async () => {
  verify = await hotcrmStack();
  ann = await signUpPerson(verify, 'ann@accept.test', { name: 'ann', positions: ['crm_sales_rep'] });
  bob = await signUpPerson(verify, 'bob@accept.test', { name: 'bob', positions: ['crm_sales_rep'] });
  manager = await signUpPerson(verify, 'manager@accept.test', { name: 'manager', positions: ['crm_sales_manager'] });
}, 240_000);

/** Ann's presented quote, on `deal`, or on Bob's open deal, or on none (`null`). */
const offer = async (over: Rec | null = {}): Promise<{ deal: string; quote: string }> => {
  const customer = await account(ann);
  const deal = over ? await one('crm_opportunity', { name: 'Secret deal', crm_account: customer, stage: 'proposal', amount: 500, close_date: '2030-01-01', owner_id: bob.id, ...over }) : '';
  const quote = await document('crm_quote', customer, ann, { ...(deal ? { crm_opportunity: deal } : {}), subtotal: 100, signed_copy: await committedFile(verify, ann.id) });
  await force('crm_quote', quote, { status: 'presented', discount_approval_status: 'approved', approved_subtotal: 100, approved_discount: 50 });
  return { deal, quote };
};
const shared = async (deal: string, level: 'read' | 'edit'): Promise<void> => {
  expect((await share('crm_opportunity', deal, bob, ann, level)).status).toBe(201);
  const want = level === 'edit' ? 'RE' : 'R-';
  await vi.waitFor(async () => expect(await letters(ann, 'crm_opportunity', deal, 'RE', { description: 'x' })).toBe(want), { timeout: 10_000, interval: 100 });
};
const accept = (who: Person | string, quote: string, locale = 'en'): Promise<{ status: number; body: Rec }> =>
  verify.raw(`/api/v1/data/crm_quote/${quote}`, {
    method: 'PATCH', headers: { 'content-type': 'application/json', authorization: `Bearer ${typeof who === 'string' ? who : who.token}`, 'accept-language': locale },
    body: JSON.stringify({ status: 'accepted' }),
  }).then(async (res) => ({ status: res.status, body: await res.json() as Rec }));
const orders = (quote: string): Promise<Rec[]> => verify.rows('crm_sales_order', { crm_quote: quote }) as Promise<Rec[]>;
/** Refused: the envelope, and nothing of the acceptance left, also a while later. */
const refused = async (answer: { status: number; body: Rec }, { deal, quote }: { deal: string; quote: string }): Promise<void> => {
  expect([answer.status, answer.body.code, answer.body.error], JSON.stringify(answer.body)).toEqual([403, 'FORBIDDEN', SENTENCE]);
  for (const hidden of ['Secret deal', deal, 'bob']) expect(JSON.stringify(answer.body)).not.toContain(hidden);
  await new Promise((r) => setTimeout(r, 1_000));
  expect([(await row('crm_quote', quote))?.status, (await row('crm_opportunity', deal))?.stage]).toEqual(['presented', 'proposal']);
  expect(await orders(quote)).toEqual([]);
};
const taken = async (quote: string, deal = ''): Promise<void> => {
  await vi.waitFor(async () => expect(await orders(quote)).toHaveLength(1), { timeout: 15_000, interval: 100 });
  await new Promise((r) => setTimeout(r, 500));
  expect([(await row('crm_quote', quote))?.status, (await orders(quote)).length]).toEqual(['accepted', 1]);
  if (deal) expect((await row('crm_opportunity', deal))?.stage).toBe('closed_won');
};

describe('a quote whose deal is a colleague\'s', () => {
  it('a rep who reads the deal is refused; once it is shared for editing, the same quote is accepted', async () => {
    const made = await offer();
    await shared(made.deal, 'read');
    await refused(await accept(ann, made.quote), made);
    await shared(made.deal, 'edit');
    expect((await accept(ann, made.quote)).status).toBe(200);
    await taken(made.quote, made.deal);
  }, 90_000);

  it('a rep who cannot open the deal gets the same sentence', async () => {
    const made = await offer();
    expect(await letters(ann, 'crm_opportunity', made.deal, 'R')).toBe('-');
    await refused(await accept(ann, made.quote), made);
  }, 60_000);

  it('the Accept Quote button shows the sentence', async () => {
    const made = await offer();
    await shared(made.deal, 'read');
    await expect(verify.actions.run('crm_quote', 'accept_quote', { as: ann.token, recordId: made.quote })).rejects.toThrow(SENTENCE);
    expect((await row('crm_quote', made.quote))?.status).toBe('presented');
  }, 60_000);

  it('each language has the sentence', async () => {
    const { quote } = await offer();
    for (const [locale, words] of [['zh-CN', '请让商机的负责人或销售经理来接受'], ['ja-JP', '商談を編集できるように共有'], ['es-ES', 'comparta la oportunidad con usted']] as const) {
      expect(String((await accept(ann, quote, locale)).body.error), locale).toContain(words);
    }
  }, 60_000);

  it('a sales manager accepts it, whether the rep can read the deal or not', async () => {
    for (const read of [false, true]) {
      const { deal, quote } = await offer();
      if (read) await shared(deal, 'read');
      expect((await accept(manager, quote)).status).toBe(200);
      await taken(quote, deal);
    }
  }, 90_000);
});

it('the built hook, in the platform\'s sandbox, gives the same verdicts', async () => {
  // The handle runs the source handler; an installed HotCRM runs the lowered
  // body, where the platform's error crosses into a sandbox.
  const hook = (quoteHooks as Rec[]).find((h) => h.name === 'quote_on_accepted')!;
  const run = async ({ deal, quote }: { deal: string; quote: string }): Promise<Rec | null> =>
    runShippedHook(verify, hook, {
      event: 'afterUpdate', as: ann.token, input: { id: quote, status: 'accepted' }, previous: { id: quote, crm_opportunity: deal, status: 'presented' },
    }).then(() => null, (e: Rec) => e);
  const read = await offer();
  await shared(read.deal, 'read');
  const unread = await offer();
  for (const made of [read, unread]) {
    expect(String((await run(made))?.message)).toContain(SENTENCE);
    expect((await row('crm_opportunity', made.deal))?.stage).toBe('proposal');
  }
  await shared(read.deal, 'edit');
  expect(await run(read)).toBeNull();
  expect((await row('crm_opportunity', read.deal))?.stage).toBe('closed_won');
}, 60_000);

describe('an acceptance that has no deal to close', () => {
  it('on a deal already won, which the rep only reads, is taken', async () => {
    const { deal, quote } = await offer({ stage: 'closed_won', win_reason: 'better_price' });
    expect((await share('crm_opportunity', deal, bob, ann, 'read')).status).toBe(201);
    await vi.waitFor(async () => expect(await letters(ann, 'crm_opportunity', deal, 'R')).toBe('R'), { timeout: 10_000, interval: 100 });
    expect((await accept(ann, quote)).status).toBe(200);
    await taken(quote, deal);
  }, 60_000);

  it('without a deal is taken', async () => {
    const { quote } = await offer(null);
    expect((await accept(ann, quote)).status).toBe(200);
    await taken(quote);
  }, 60_000);
});

/**
 * One accepted quote per opportunity (hotcrm#3256), when the accepted one is a
 * colleague's the person cannot open: still refused, and told nothing of it.
 */
describe('a second acceptance, the first being a colleague\'s quote', () => {
  const UNNAMED = ' cannot be accepted: another quote of the same opportunity is already Accepted, and an opportunity has one accepted quote.';
  /** Bob's accepted quote on `deal`. */
  const bobsFirst = async (deal: string): Promise<string> => {
    const first = await document('crm_quote', String((await row('crm_opportunity', deal))?.crm_account), bob, { name: 'Secret quote', crm_opportunity: deal, subtotal: 400 });
    await force('crm_quote', first, { status: 'accepted' });
    expect(await letters(ann, 'crm_quote', first, 'R'), 'the premise').toBe('-');
    return first;
  };
  /** What a person may not be told, and nothing of the acceptance left. */
  const unnamed = async (answer: { status: number; body: Rec }, { deal, quote }: { deal: string; quote: string }, first: string, stage: string): Promise<void> => {
    expect([answer.status, answer.body.code], JSON.stringify(answer.body)).toEqual([400, 'VALIDATION_FAILED']);
    expect(answer.body.error).toContain(UNNAMED);
    const stored = await row('crm_quote', first);
    for (const hidden of ['Secret quote', first, String(stored?.quote_number), bob.id, 'bob']) expect(JSON.stringify(answer.body)).not.toContain(hidden);
    await new Promise((r) => setTimeout(r, 1_000));
    expect([(await row('crm_quote', quote))?.status, (await row('crm_opportunity', deal))?.stage]).toEqual(['presented', stage]);
    expect(await orders(quote)).toEqual([]);
  };

  it('on a deal already won that the rep reads: refused without naming it; once it is shared with them, named', async () => {
    const made = await offer({ stage: 'closed_won', win_reason: 'better_price' });
    expect((await share('crm_opportunity', made.deal, bob, ann, 'read')).status).toBe(201);
    await vi.waitFor(async () => expect(await letters(ann, 'crm_opportunity', made.deal, 'R')).toBe('R'), { timeout: 10_000, interval: 100 });
    const first = await bobsFirst(made.deal);
    await unnamed(await accept(ann, made.quote), made, first, 'closed_won');
    expect((await share('crm_quote', first, bob, ann, 'read')).status).toBe(201);
    await vi.waitFor(async () => expect(await letters(ann, 'crm_quote', first, 'R')).toBe('R'), { timeout: 10_000, interval: 100 });
    const named = await accept(ann, made.quote);
    expect([named.status, named.body.code]).toEqual([400, 'VALIDATION_FAILED']);
    expect(named.body.error).toContain('quote Secret quote of the same opportunity is already Accepted');
  }, 90_000);

  it('on an open deal the rep may edit: refused the same way, and the deal stays open', async () => {
    const made = await offer({ owner_id: ann.id });
    const first = await bobsFirst(made.deal);
    await unnamed(await accept(ann, made.quote), made, first, 'proposal');
  }, 60_000);

  it('a sales manager is told which quote it is', async () => {
    const { deal, quote } = await offer();
    await bobsFirst(deal);
    const answer = await accept(manager, quote);
    expect(answer.status).toBe(400);
    expect(answer.body.error).toContain('quote Secret quote of the same opportunity is already Accepted');
  }, 60_000);

  it('on a deal the rep cannot open: the same answer with an accepted quote, without one, won and lost', async () => {
    const answers: string[] = [];
    for (const [over, first] of [[{}, false], [{}, true], [{ stage: 'closed_won', win_reason: 'better_price' }, true], [{ stage: 'closed_lost', loss_reason: 'price' }, false]] as const) {
      const made = await offer(over);
      if (first) await bobsFirst(made.deal);
      const answer = await accept(ann, made.quote);
      answers.push(`${answer.status} ${answer.body.code} ${answer.body.error}`);
      expect((await row('crm_quote', made.quote))?.status).toBe('presented');
    }
    expect(answers).toEqual(Array(4).fill(`403 FORBIDDEN ${SENTENCE}`));
  }, 90_000);

  it('named in the save that accepts, a deal the rep cannot open answers as one that does not exist', async () => {
    const answers: string[] = [];
    for (const [over, first] of [[{}, false], [{}, true], [{ stage: 'closed_lost', loss_reason: 'price' }, false]] as const) {
      const { deal } = await offer(over);
      if (first) await bobsFirst(deal);
      for (const named of [deal, 'nowhere']) {
        const { quote } = await offer(null);
        const answer = await send(ann, 'PATCH', `/data/crm_quote/${quote}`, { status: 'accepted', crm_opportunity: named });
        answers.push(`${answer.status} ${JSON.stringify(answer.body).replaceAll(named, 'ID')}`);
      }
    }
    expect(answers[0]).toMatch(/^400 /);
    expect(new Set(answers).size, answers.join('\n')).toBe(1);
  }, 90_000);

  it('each language has the sentence, naming only the rep\'s own quote', async () => {
    const { deal, quote } = await offer({ owner_id: ann.id });
    await bobsFirst(deal);
    for (const [locale, words] of [['zh-CN', '同一商机的另一份报价单已接受'], ['ja-JP', '同じ商談の別の見積がすでに承認済み'], ['es-ES', 'otra cotización de la misma oportunidad ya está aceptada']] as const) {
      const said = String((await accept(ann, quote, locale)).body.error);
      expect(said, locale).toContain(words);
      expect(said, locale).toMatch(/Document \d/);
      expect(said, locale).not.toContain('Secret quote');
    }
  }, 60_000);

  it('the built hook, in the platform\'s sandbox, refuses the same', async () => {
    const hook = (quoteHooks as Rec[]).find((h) => h.name === 'quote_one_accepted_unseen')!;
    const { deal, quote } = await offer({ owner_id: ann.id });
    const run = (): Promise<Rec | null> => runShippedHook(verify, hook, {
      event: 'afterUpdate', as: ann.token, input: { id: quote, status: 'accepted' }, previous: { id: quote, name: 'Mine', crm_opportunity: deal, status: 'presented' },
    }).then(() => null, (e: Rec) => e);
    await force('crm_quote', quote, { status: 'accepted' });
    expect(await run(), 'its own acceptance is not another one').toBeNull();
    // The helper runs the body as the caller, and not under the hook's `runAs`:
    // a quote Ann can read stands in for the one the system finds.
    const other = await document('crm_quote', String((await row('crm_quote', quote))?.crm_account), ann, { crm_opportunity: deal });
    await force('crm_quote', other, { status: 'accepted' });
    expect(String((await run())?.message)).toContain(`Quote Mine${UNNAMED}`);
  }, 60_000);
});

it('a system write is not judged, and closes the deal', async () => {
  const { deal, quote } = await offer();
  const ql = verify.kernel.getService<Rec>('objectql');
  await ql.update('crm_quote', { id: quote, status: 'accepted' }, { context: { isSystem: true } });
  await taken(quote, deal);
}, 60_000);

it('a close that fails for another reason leaves the acceptance as it was', async () => {
  const { deal, quote } = await offer({ owner_id: ann.id });
  const ql = verify.kernel.getService<Rec>('objectql');
  const packageId = 'test.3069.close-fault';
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

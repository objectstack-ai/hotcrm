// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import { templateEngine } from '@objectstack/formula';
import type { VerifyStack } from '@objectstack/verify';
import { AcceptQuoteAction, SubmitQuoteForReviewAction } from '../src/revenue/actions/quote.actions';
import { QUOTE_DISCOUNT_APPROVAL_PERCENT } from '../src/sales/objects/_thresholds';
import { QuoteAcceptedOrderFlow } from '../src/revenue/flows/quote-accepted-order.flow';
import { QuoteAcceptedContractDraftFlow } from '../src/revenue/flows/quote-accepted-contract-draft.flow';
import { localePacks } from './helpers/composed-stack';
import { approveAccount, hotcrmStack, signUpPerson, today, committedFile, type Person, grantQuoteApproval } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * What Accept tells the rep is what accepting does (#2752).
 *
 * Measured on the hosted 6.6.0: the confirmation said "a contract is drafted",
 * while since #2558 an accepted quote creates an order and the automatic
 * contract draft ships switched off — reps went looking for a contract that
 * did not exist. The wording now follows the shipped switches: the order is
 * announced, and the contract is left to the manuals (hotcrm#3022 cut the
 * confirmation to what a newcomer needs before the click).
 *
 * What is pinned:
 *
 *  - the SHAPE (hotcrm#3022): the question leads, then the preconditions:
 *    the Signed Copy and, on a large deal, the opportunity's Large Deal
 *    Approval, each named by the pack's own labels (#2946 item 6);
 *  - the SWITCHES the wording describes: the order flow ships on, the contract
 *    flow off. Either default moving makes the wording false, so it turns this
 *    red before it reaches a rep;
 *  - the SOURCE: the action's English is the English pack's, and every one of
 *    the four packs carries both sentences, its toast naming the quote;
 *  - the CLAIM the toast makes: the order exists by the time the action door
 *    answers, so "its order has been created" is true when it is shown.
 */

const packEntry = (pack: Rec): Rec => pack?.objects?.crm_quote?._actions?.accept_quote ?? {};
const textOf = (copy: unknown): string => String((copy as Rec)?.source ?? copy ?? '');
const render = (source: string, record: Rec): string => {
  const r = templateEngine.evaluate({ dialect: 'template', source }, { record } as Rec);
  if (!r.ok) throw new Error(`does not render: ${r.error.message}`);
  return String(r.value);
};

describe('the switches Accept describes ship as the wording says', () => {
  it('the accepted-quote order flow ships on', () => {
    expect(QuoteAcceptedOrderFlow.status).toBe('active');
    expect((QuoteAcceptedOrderFlow as Rec).defaultActive).not.toBe(false);
  });

  it('the automatic contract draft ships off', () => {
    expect((QuoteAcceptedContractDraftFlow as Rec).defaultActive).toBe(false);
  });
});

describe('Accept says an order is created, in all four languages', () => {
  const confirm = textOf(AcceptQuoteAction.confirmText);
  const success = textOf(AcceptQuoteAction.successMessage);

  it('the English source announces the order', () => {
    expect(confirm).toMatch(/an order is created/);
    expect(success).toMatch(/Its order has been created/);
  });

  it('the English pack is the source, word for word', () => {
    const en = localePacks.find(([locale]) => locale === 'en')?.[1];
    expect(textOf(packEntry(en!).confirmText)).toBe(confirm);
    expect(textOf(packEntry(en!).successMessage)).toBe(success);
  });

  it('the four packs are the app\'s four languages', () => {
    expect(localePacks.map(([locale]) => locale).sort()).toEqual(['en', 'es-ES', 'ja-JP', 'zh-CN']);
  });

  // #2946 item 6 and hotcrm#3022: the two refusals a confirmed Accept used
  // to meet, a quote with no Signed Copy (400) and a large deal its Large
  // Deal Approval has not approved for the quote's subtotal (409), are named
  // in the confirmation, by the pack's own labels: the field, the flow, and
  // where to read the verdict, the opportunity's Approval Status and its
  // Approved value. The question comes first, so a newcomer reads what is
  // asked before what it needs.
  it.each(localePacks)('%s asks first, then names the Signed Copy and the Large Deal Approval', (_locale, pack) => {
    const confirmText = textOf(packEntry(pack).confirmText);
    const question = confirmText.search(/[?？]/);
    expect(question, 'the confirmation asks nothing').toBeGreaterThan(0);
    expect(confirmText.slice(0, question).search(/[.。]/), 'the question is not the first sentence').toBe(-1);
    const status = (pack as Rec)?.objects?.crm_opportunity?.fields?.approval_status ?? {};
    const names = [
      String((pack as Rec)?.objects?.crm_quote?.fields?.signed_copy?.label ?? ''),
      String((pack as Rec)?.flows?.opportunity_approval?.label ?? ''),
      String(status.label ?? ''),
      String(status.options?.approved ?? ''),
    ];
    for (const name of names) {
      expect(name.length, 'the pack labels no Signed Copy, Large Deal Approval, Approval Status or Approved').toBeGreaterThan(0);
      expect(confirmText.indexOf(name, question), `the confirmation does not name "${name}" after its question`).toBeGreaterThan(question);
    }
  });

  it.each(localePacks)('%s carries the confirmation and a toast that names the quote', (_locale, pack) => {
    const entry = packEntry(pack);
    expect(textOf(entry.confirmText).length).toBeGreaterThan(0);
    expect(render(textOf(entry.successMessage), { name: 'Spring Renewal' })).toContain('Spring Renewal');
  });
});

/**
 * #2946 item 7: In Review names a step, not a reviewer. Submit for Review's
 * toast says so in every pack: it names the approval line (the constant the
 * approval flow starts on) and the pack's own Mark Presented label, the next
 * click when nobody else reviews.
 */
describe('Submit for Review says who reviews', () => {
  const actionsOf = (pack: Rec): Rec => pack?.objects?.crm_quote?._actions ?? {};
  it.each(localePacks)('%s names the approval line and Mark Presented', (_locale, pack) => {
    const toast = textOf(actionsOf(pack).submit_quote_for_review?.successMessage);
    const markPresented = String(actionsOf(pack).mark_quote_presented?.label ?? '');
    expect(markPresented.length).toBeGreaterThan(0);
    expect(toast).toContain(String(QUOTE_DISCOUNT_APPROVAL_PERCENT));
    expect(toast).toContain(markPresented);
  });

  it('the English pack is the source, word for word', () => {
    const en = localePacks.find(([locale]) => locale === 'en')?.[1];
    expect(textOf(actionsOf(en!).submit_quote_for_review?.successMessage)).toBe(textOf(SubmitQuoteForReviewAction.successMessage));
  });
});

let verify: VerifyStack;
let rep: Person;
beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@quote-accept-copy.test', {
    name: 'Copy Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 120_000);

describe('the toast\'s claim holds when it is shown', () => {
  it('Accept answers after the order exists, and with the switches as shipped drafts no contract', async () => {
    const create = async (object: string, doc: Rec) =>
      String((await verify.hooks.run(object, 'insert', doc, { as: rep.token })).id);
    const account = await create('crm_account', { name: 'Copy Co' });
    await approveAccount(verify, account);
    const contact = await create('crm_contact', {
      first_name: 'Cora', last_name: 'Copy', email: 'cora@quote-accept-copy.test', crm_account: account,
    });
    const opportunity = await create('crm_opportunity', {
      name: 'Copy deal', crm_account: account, stage: 'proposal', amount: 5_000, close_date: '2030-06-30',
    });
    const id = await create('crm_quote', {
      name: 'Copy quote', crm_account: account, crm_contact: contact, crm_opportunity: opportunity,
      quote_date: today(), expiration_date: '2030-12-31', signed_copy: await committedFile(verify, rep.id),
    });
    await grantQuoteApproval(verify, id); // its quote has no lines (hotcrm#3208 rule 4)
    for (const status of ['in_review', 'presented']) {
      await verify.hooks.run('crm_quote', 'update', { id, status }, { as: rep.token });
    }

    await verify.actions.run('crm_quote', 'accept_quote', { as: rep.token, recordId: id });

    // Read at once, with no wait: the toast is shown when the door answers.
    expect(await verify.rows('crm_sales_order', { crm_quote: id })).toHaveLength(1);
    expect(await verify.rows('crm_contract', { crm_account: account })).toHaveLength(0);
    // Own budget (hotcrm#2855): four hooked inserts, the first one cold, two updates and the action; no wait or poll. 1.8-2.2 s locally, 5.3 s on a loaded CI shard.
  }, 15_000);
});

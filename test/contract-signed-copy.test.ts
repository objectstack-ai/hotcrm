// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { ExpressionEngine } from '@objectstack/formula';
import { PrintServicePlugin } from '@objectstack/service-print';
import artifact from '../objectstack.config';
import { ContractAccountExtensions } from '../src/o2c/extensions/contract-account.extension';
import { PrintContractAction } from '../src/sales/actions/contract.actions';
import { PrintQuoteAction } from '../src/revenue/actions/quote.actions';
import { Contract } from '../src/sales/objects/contract.object';
import { Quote } from '../src/revenue/objects/quote.object';
import { hotcrmStack, signUpPerson, committedFile, systemUpdate, today, type Person, QUOTE_APPROVED } from './helpers/verify-stack';
import { dialogOffers } from './helpers/record-dialog';

type Rec = Record<string, any>;

/**
 * Print Contract and the signed copy (REQ-0008 phases 2–3, #2317).
 *
 * Three facts, each pinned at the layer that decides it:
 *
 *  1. The contract prints on its own page (`contract_print_page`) through the
 *     print service's door, and still OPENS on its working page: the default
 *     record page the platform derives, since a print page is never the page
 *     an object falls back to (objectstack PR #35461; #2740).
 *     The door is mounted once, by the app package, for both prints.
 *  2. Filing the signed copy fills `signed_date` when it is empty
 *     (`contract_signed_copy_date`), in the filing write itself.
 *  3. `signed_copy` is a transition gate (`requiredWhen`, AGENTS.md Metadata
 *     semantics rule 7): Activated (contract) and Accepted (quote) are refused
 *     without one, on that field, and accepted with one; a row already past the
 *     gate without one — the data that predates the rule — is left alone.
 */

// ───────────────────────────────────────────────────────── metadata ──

type PageLike = { name?: string; type?: string; object?: string; isDefault?: boolean; apps?: unknown; print?: unknown };

const pages = ((artifact as { packages?: { manifest?: { pages?: PageLike[] } }[] }).packages ?? [])
  .flatMap((pkg) => pkg.manifest?.pages ?? []);
const contractPages = pages.filter((p) => p.type === 'record' && p.object === 'crm_contract');

/**
 * Which page a contract opens on is the platform's rule, not this repo's:
 * objectstack PR #35461 (merge `5bd72570d2`) made a print page never the page
 * an object falls back to, and the platform's own
 * `usePageAssignment.printPage-35250.test.tsx` pins this exact case, an object
 * whose only page is a print page resolving to null so the record route draws
 * the derived default. This repo does not re-model that pick (AGENTS.md Scope
 * rules 2–3). The platform test's controls show the two ways a print page
 * still opens as the record page — declared `isDefault`, or scoped by `apps`
 * to the app the record opens in — so the facts pinned here are HotCRM's own
 * metadata: the print page is the contract's only record page, it declares
 * `print`, and it declares neither of those two.
 */
describe('the contract record page and its print page (#2317, #2740)', () => {
  it('authors one record page, the print page', () => {
    expect(contractPages.map((p) => p.name)).toEqual(['contract_print_page']);
  });

  it('keeps the print page a print page: it declares print, is no default, and is scoped to no app', () => {
    const page = contractPages.find((p) => p.name === 'contract_print_page')!;
    expect(page.print).toBeTypeOf('object');
    expect(page.print).not.toBeNull();
    expect(page.isDefault).not.toBe(true);
    expect(page.apps).toBeUndefined();
  });

  it('prints the parties, term, value, billing and a signature block', () => {
    const page = contractPages.find((p) => p.name === 'contract_print_page') as Rec;
    expect(page.print).toMatchObject({ pageNumbers: true, repeatHeader: true });
    const main = (page.regions as Rec[]).find((r) => r.name === 'main')!;
    const ids = (main.components as Rec[]).map((c) => c.id);
    expect(ids).toEqual(['contract_print_parties', 'contract_print_terms', 'contract_print_value', 'contract_print_billing', 'contract_print_signatures']);
    const parties = (main.components as Rec[])[0]!.properties.sections[0].fields as string[];
    // Every field it names is a field of the contract, and the internal deal
    // link is not one of them.
    for (const f of parties) expect(Object.keys(Contract.fields), f).toContain(f);
    expect(parties).not.toContain('crm_opportunity');
  });

  // What the customer signs, field by field. The Order to Cash module adds the
  // seller's collection figures to the `value` group, and the renewal group
  // holds the seller's own renewal settings (#3123): neither goes to the customer.
  it('prints these fields to the customer, and no others (#3115)', () => {
    const page = contractPages.find((p) => p.name === 'contract_print_page') as Rec;
    const main = (page.regions as Rec[]).find((r) => r.name === 'main')!;
    const blocks = (main.components as Rec[]).filter((c) => c.type === 'record:details').map((c) => c.properties.sections as Rec[]);
    expect(blocks.map((sections) => sections.flatMap((s) => s.fields ?? [`group: ${s.group}`]))).toEqual([
      ['name', 'contract_number', 'contract_type', 'crm_account', 'crm_contact', 'owner_id'],
      ['group: terms'],
      ['contract_value', 'billing_frequency', 'payment_terms', 'billing_address'],
      ['billing_frequency', 'payment_terms', 'billing_address'],
    ]);
    // The one group printed whole: a field added to it is decided here.
    expect(Object.entries(Contract.fields).filter(([, f]) => (f as Rec).group === 'terms').map(([name]) => name)).toEqual([
      'contract_term_months', 'start_date', 'end_date', 'special_terms',
    ]);
    // Read from the shipped modules, extensions included: none adds to it.
    expect(
      ContractAccountExtensions.filter((e) => e.extend === 'crm_contract')
        .flatMap((e) => Object.values(e.fields as Rec)).filter((f) => f.group === 'terms'),
    ).toEqual([]);
  });

  // 0 is "no amount" on an Other contract and "no ceiling" on a framework
  // agreement; neither prints as a value of 0.00.
  it.each([
    ['order', 12000, ['contract_print_value']],
    ['order', 0, ['contract_print_value']],
    ['framework', 100000, ['contract_print_value']],
    ['framework', 0, ['contract_print_billing']],
    ['other', 5000, ['contract_print_value']],
    ['other', 0, []],
  ])('a contract of the form %s with value %s prints %j (#3123)', (contract_form, contract_value, printed) => {
    const page = contractPages.find((p) => p.name === 'contract_print_page') as Rec;
    const main = (page.regions as Rec[]).find((r) => r.name === 'main')!;
    const shown = (main.components as Rec[]).filter((c) => {
      if (!c.visibleWhen) return false;
      const result = ExpressionEngine.evaluate<boolean>(c.visibleWhen as never, { record: { contract_form, contract_value } } as never) as Rec;
      expect(result.ok, JSON.stringify(result)).toBe(true);
      return result.value === true;
    });
    expect(shown.map((c) => c.id)).toEqual(printed);
  });

  it('keeps the seller\'s figures on the contract\'s own page, in the group the page derives (#3115)', () => {
    const added = ContractAccountExtensions.find((e) => e.extend === 'crm_contract')!.fields as Rec;
    expect(Object.keys(added).filter((name) => added[name].group === 'value' && !added[name].hidden)).toEqual([
      'planned_amount', 'invoiced_amount', 'received_amount', 'unpaid_amount', 'uninvoiced_amount',
      'over_received_amount', 'over_invoiced_amount', 'requested_amount', 'available_to_request',
    ]);
  });
});

describe('print_contract (#2317)', () => {
  it('calls the print door for the contract, on the print page', () => {
    expect(PrintContractAction).toMatchObject({
      objectName: 'crm_contract', type: 'api', target: '/api/v1/print/records', method: 'POST',
      execution: 'perRecord', recordIdParam: 'recordId',
      bodyExtra: { app: 'app.objectstack.hotcrm', object: 'crm_contract', page: 'contract_print_page' },
    });
    expect(contractPages.map((p) => p.name)).toContain(PrintContractAction.bodyExtra!.page);
  });

  it('mounts the print door once, for Print Contract and Print Quote alike', () => {
    // `plugins` concatenate across the four package stacks, so a second
    // composition would mount the door twice.
    const plugins = ((artifact as { plugins?: unknown[] }).plugins ?? []).filter((p) => p instanceof PrintServicePlugin);
    expect(plugins).toHaveLength(1);
    expect(PrintQuoteAction.target).toBe(PrintContractAction.target);
  });
});

// ───────────────────────────────────────────────────────── runtime ──

let verify: VerifyStack;
let manager: Person;
let rep: Person;
let k = 0;
beforeAll(async () => {
  verify = await hotcrmStack();
  manager = await signUpPerson(verify, 'manager@contract-signed-copy.test', {
    name: 'Sales Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  rep = await signUpPerson(verify, 'rep@contract-signed-copy.test', {
    name: 'Sales Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 120_000);

const as = (who: Person) => ({ as: who.token });
const stored = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const refusal = (p: Promise<unknown>): Promise<Rec | null> => p.then(() => null, (e: Rec) => e);
const TERM = { start_date: '2026-01-01', end_date: '2027-01-01', name: 'Fixture Contract', contract_term_months: 12 };

/** An account and contact of the rep's, written as the system. */
const parties = async (): Promise<{ account: Rec; contact: Rec }> => {
  const [account] = await verify.seed('crm_account', [{ name: `Signed Co ${++k}`, type: 'prospect', owner_id: rep.id }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Sia', last_name: `Signer ${k}`, email: `sia${k}@contract-signed-copy.test`, crm_account: account!.id, owner_id: rep.id,
  }]);
  return { account: account!, contact: contact! };
};

/** A contract in `doc`'s stored state, written as the system. */
const contractOf = async (doc: Rec): Promise<Rec> => {
  const { account, contact } = await parties();
  return (await verify.seed('crm_contract', [{
    crm_account: account.id, crm_contact: contact.id, contract_type: 'subscription', contract_value: 12_000,
    // Activation also takes a Billing Frequency (hotcrm#2966): present, so
    // the signed copy is the only gate these cases meet.
    billing_frequency: 'monthly', owner_id: manager.id, ...TERM, ...doc,
  }]))[0]!;
};

/**
 * A row that was ALREADY past the gate without a file when the rule shipped —
 * the data that predates it. No write through the engine can make one now (the
 * gate refuses it), so the stored column is cleared beneath the engine, on the
 * driver, the way the row existed before this change.
 */
const predating = async (object: string, id: string): Promise<void> => {
  const ql = verify.kernel.getService<Rec>('objectql');
  const driver = ql.getDriverForObject(object) as Rec;
  await driver.update(object, id, { signed_copy: null });
  expect((await stored(object, id)).signed_copy ?? null, 'the fixture row still holds a file').toBeNull();
};

/** The engine's refusal of a missing signed copy: a validation error on that field. */
const expectSignedCopyRefusal = (err: Rec | null) => {
  expect(err, 'the write was accepted without a signed copy').toBeTruthy();
  expect(err!.code).toBe('VALIDATION_FAILED');
  expect(JSON.stringify(err!.fields ?? err!.details ?? null)).toContain('signed_copy');
};

describe('contract_signed_copy_date — filing the signed copy dates the signature', () => {
  it('fills an empty signed_date with today on the write that files the copy', async () => {
    const c = await contractOf({ status: 'draft' });
    const file = await committedFile(verify, manager.id);
    await verify.hooks.run('crm_contract', 'update', { id: c.id, signed_copy: file }, as(manager));
    const row = await stored('crm_contract', c.id);
    expect(row.signed_date).toBe(today());
    expect(row.signed_copy?.id ?? row.signed_copy).toBe(file);
  });

  it('keeps a signed_date already on the contract', async () => {
    const c = await contractOf({ status: 'draft', signed_date: '2026-03-03' });
    await verify.hooks.run('crm_contract', 'update', { id: c.id, signed_copy: await committedFile(verify, manager.id) }, as(manager));
    expect((await stored('crm_contract', c.id)).signed_date).toBe('2026-03-03');
  });

  it('keeps a signed_date typed on the same save', async () => {
    const c = await contractOf({ status: 'draft' });
    await verify.hooks.run('crm_contract', 'update', {
      id: c.id, signed_copy: await committedFile(verify, manager.id), signed_date: '2026-02-02',
    }, as(manager));
    expect((await stored('crm_contract', c.id)).signed_date).toBe('2026-02-02');
  });

  it('dates nothing on a save that files no copy', async () => {
    const c = await contractOf({ status: 'draft' });
    await verify.hooks.run('crm_contract', 'update', { id: c.id, description: 'Re-read.' }, as(manager));
    expect((await stored('crm_contract', c.id)).signed_date ?? null).toBeNull();
  });

  it('leaves the date alone when the copy is cleared off a contract that is not activated', async () => {
    const c = await contractOf({ status: 'draft' });
    await verify.hooks.run('crm_contract', 'update', { id: c.id, signed_copy: await committedFile(verify, manager.id) }, as(manager));
    await verify.hooks.run('crm_contract', 'update', { id: c.id, signed_copy: null }, as(manager));
    const row = await stored('crm_contract', c.id);
    expect(row.signed_copy ?? null).toBeNull();
    expect(row.signed_date).toBe(today());
  });
});

describe('Activated requires the signed copy (crm_contract.signed_copy, a transition gate)', () => {
  it('refuses activation without a signed copy, on that field, and keeps the status', async () => {
    const c = await contractOf({ status: 'pending_signature' });
    expectSignedCopyRefusal(await refusal(verify.hooks.run('crm_contract', 'update', { id: c.id, status: 'activated' }, as(manager))));
    expect((await stored('crm_contract', c.id)).status).toBe('pending_signature');
  });

  it('answers 400 VALIDATION_FAILED over REST, naming Signed Copy', async () => {
    const c = await contractOf({ status: 'pending_signature' });
    const res = await verify.apiAs(manager.token, 'PATCH', `/data/crm_contract/${c.id}`, { status: 'activated' });
    const body = await res.json() as Rec;
    expect(res.status).toBe(400);
    expect(JSON.stringify(body)).toContain('VALIDATION_FAILED');
    expect(JSON.stringify(body)).toContain('Signed Copy');
    expect((await stored('crm_contract', c.id)).status).toBe('pending_signature');
  });

  it('activates once the signed copy is filed, by the upload alone or with the status in the same save (#3086)', async () => {
    const before = await contractOf({ status: 'pending_signature' });
    await verify.hooks.run('crm_contract', 'update', { id: before.id, signed_copy: await committedFile(verify, manager.id) }, as(manager));
    expect((await stored('crm_contract', before.id)).status).toBe('activated');

    const same = await contractOf({ status: 'pending_signature' });
    await verify.hooks.run('crm_contract', 'update', {
      id: same.id, status: 'activated', signed_copy: await committedFile(verify, manager.id),
    }, as(manager));
    const row = await stored('crm_contract', same.id);
    expect(row.status).toBe('activated');
    expect(row.signed_date).toBe(today());
  });

  it('refuses a contract created already activated without one, a system write included', async () => {
    const { account, contact } = await parties();
    expectSignedCopyRefusal(await refusal(verify.seed('crm_contract', [{
      crm_account: account.id, crm_contact: contact.id, contract_value: 1, owner_id: manager.id, status: 'activated', ...TERM,
    }])));
  });

  // A person never gets this far: the terms lock on activation, and a
  // person's change of the signed copy is refused by name first (hotcrm#3220,
  // `contract-activated-locks.test.ts`). The gate is what holds every other
  // writer, the system included.
  it('refuses clearing the signed copy off an activated contract, a system write included', async () => {
    const c = await contractOf({ status: 'activated', signed_copy: await committedFile(verify, manager.id) });
    expectSignedCopyRefusal(await refusal(systemUpdate(verify, 'crm_contract', { id: c.id, signed_copy: null })));
    const byHand = await refusal(verify.hooks.run('crm_contract', 'update', { id: c.id, signed_copy: null }, as(manager)));
    expect(byHand?.code).toBe('RECORD_LOCKED');
  });

  it('leaves a contract activated before the rule alone: other edits save, and it still ends', async () => {
    const c = await contractOf({ status: 'activated', signed_copy: await committedFile(verify, manager.id) });
    await predating('crm_contract', c.id);
    // Description, as Special Terms lock on activation (hotcrm#3220).
    await verify.hooks.run('crm_contract', 'update', { id: c.id, description: 'Renewal at list.' }, as(manager));
    expect((await stored('crm_contract', c.id)).description).toBe('Renewal at list.');
    await verify.hooks.run('crm_contract', 'update', { id: c.id, status: 'terminated', status_change_reason: 'Ended.' }, { as: await verify.signIn() });
    expect((await stored('crm_contract', c.id)).status).toBe('terminated');
  });
});

describe('Accepted requires the signed copy (crm_quote.signed_copy, a transition gate)', () => {
  /** A presented quote of the rep's, written as the system. */
  const presentedQuote = async (doc: Rec = {}): Promise<Rec> => {
    const { account, contact } = await parties();
    return (await verify.seed('crm_quote', [{
      name: `Signed Quote ${++k}`, crm_account: account.id, crm_contact: contact.id, owner_id: rep.id, status: 'presented',
      quote_date: '2030-01-01', expiration_date: '2030-02-01', ...QUOTE_APPROVED, ...doc,
    }]))[0]!;
  };
  const accept = (id: string) => verify.actions.run('crm_quote', 'accept_quote', { as: rep.token, recordId: id });

  it('refuses the Accept button without a signed copy, on that field, and keeps the quote presented', async () => {
    const q = await presentedQuote();
    expectSignedCopyRefusal(await refusal(accept(q.id)));
    expect((await stored('crm_quote', q.id)).status).toBe('presented');
  });

  it('refuses an Edit to Accepted without one, over REST', async () => {
    const q = await presentedQuote();
    const res = await verify.apiAs(rep.token, 'PATCH', `/data/crm_quote/${q.id}`, { status: 'accepted' });
    expect(res.status).toBe(400);
    expect(JSON.stringify(await res.json())).toContain('Signed Copy');
    expect((await stored('crm_quote', q.id)).status).toBe('presented');
  });

  it('accepts once the rep files the signed copy on the presented quote', async () => {
    const q = await presentedQuote();
    await verify.hooks.run('crm_quote', 'update', { id: q.id, signed_copy: await committedFile(verify, rep.id) }, as(rep));
    await accept(q.id);
    expect((await stored('crm_quote', q.id)).status).toBe('accepted');
  });

  it('leaves a quote accepted before the rule alone', async () => {
    const q = await presentedQuote({ status: 'accepted', signed_copy: await committedFile(verify, rep.id) });
    await predating('crm_quote', q.id);
    // A settled quote takes only Internal Notes (`quote_workflow`), and that
    // edit still saves.
    await verify.hooks.run('crm_quote', 'update', { id: q.id, internal_notes: 'Countersigned on paper.' }, as(rep));
    expect((await stored('crm_quote', q.id)).internal_notes).toBe('Countersigned on paper.');
  });
});

describe('the requirement is the field’s, as declared', () => {
  it.each([[Contract, 'activated'], [Quote, 'accepted']] as const)('%#: signed_copy is a file field gated on one status', (object, status) => {
    const field = (object.fields as Rec).signed_copy;
    expect(field.type).toBe('file');
    expect(field.required ?? false).toBe(false);
    expect(String(field.requiredWhen?.source ?? field.requiredWhen)).toContain(`record.status == "${status}"`);
  });

  // Measured in the browser pass: a field no form section lists has no
  // upload control on Edit, so the rep could never file it from the console.
  // On 19 the Edit dialog follows the fields (#2820).
  it.each([['crm_contract', Contract], ['crm_quote', Quote]] as const)('%s: the Edit dialog offers the upload', (_object, object) => {
    expect(dialogOffers('signed_copy', (object.fields as Rec).signed_copy, 'edit')).toBe(true);
  });
});

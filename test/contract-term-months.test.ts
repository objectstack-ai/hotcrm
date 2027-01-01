// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, runShippedHook, type Person } from './helpers/verify-stack';
import { hookNamed } from './helpers/composed-stack';

type Rec = Record<string, any>;

/**
 * A contract's term in months, counted from its Start Date to its End Date
 * (hotcrm#3221). The End Date is the term's last day, inclusive: a 12-month
 * term from 2026-12-24 ends 2027-12-23, the day before the anniversary.
 *
 * Two hooks count it, each with its own copy of `monthsBetween` (a lowered
 * hook body has no module scope): `contract_validation` refuses a Contract
 * Term that disagrees with the dates by more than a month, and
 * `contract_form_and_change` counts the term again when an applied change
 * order moves the End Date. Both are run here as the artifact ships them
 * (the lowered body, in the QuickJS sandbox), over one table of ranges, and
 * must give the table's answer.
 */

let verify: VerifyStack;
let manager: Person;
let k = 0;
beforeAll(async () => {
  verify = await hotcrmStack();
  await verify.signIn();
  manager = await signUpPerson(verify, 'manager@contract-term-months.test', {
    name: 'Sales Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
}, 120_000);

/** `contract_validation`'s count: the refusal of a term no range has names it. */
const validationCount = async (start: string, end: string): Promise<number> => {
  const err: Rec = await runShippedHook(verify, hookNamed('contract_validation'), {
    event: 'beforeInsert', input: { start_date: start, end_date: end, contract_term_months: 1000 },
  }).then(() => ({}), (e: Rec) => e);
  expect([err.code, err.status], `${start} to ${end}`).toEqual(['VALIDATION_FAILED', 400]);
  const counted = /\((-?\d+) months from /.exec(String(err.message))?.[1];
  return Number(counted);
};

/** `contract_form_and_change`'s count: the term an applied change order re-counts. */
const changeOrderCount = async (start: string, end: string): Promise<number> => {
  const input = await runShippedHook(verify, hookNamed('contract_form_and_change'), {
    event: 'beforeUpdate',
    input: { id: 'c1', change_new_end_date: end, change_reason: 'Extended', change_amendment: 'file-new-amendment' },
    previous: {
      id: 'c1', contract_form: 'framework', status: 'activated', start_date: start,
      contract_term_months: 1000, change_amendment: 'old-amendment-file',
    },
  });
  return Number(input.contract_term_months);
};

// [start, end, months]
const RANGES: Array<[string, string, number]> = [
  // The card's two ranges: the day before the anniversary is a whole term.
  ['2026-12-24', '2027-12-23', 12],
  ['2026-01-01', '2026-12-31', 12],
  // The anniversary itself is the term and one day; a day short of the
  // day before it is a month short.
  ['2026-01-01', '2027-01-01', 12],
  ['2026-12-24', '2027-12-22', 11],
  ['2026-03-15', '2026-04-14', 1],
  ['2026-03-15', '2026-04-13', 0],
  // Month ends. A start on a day the end's month does not have completes the
  // month on that month's last day: one month from 2026-01-31 ends 2026-02-27.
  ['2026-01-31', '2026-02-27', 1],
  ['2026-01-31', '2026-02-26', 0],
  ['2026-01-31', '2026-02-28', 1],
  ['2026-01-31', '2026-03-30', 2],
  ['2026-01-30', '2026-02-27', 1],
  ['2028-01-31', '2028-02-28', 1],
  ['2028-01-31', '2028-02-27', 0],
  ['2026-02-28', '2026-03-27', 1],
  ['2026-02-01', '2026-02-28', 1],
  ['2028-02-01', '2028-02-29', 1],
  ['2026-12-01', '2027-11-30', 12],
  // The month-end completion past the first month: without it each of these
  // counts one month fewer, which the change order's floor of one month does
  // not hide.
  ['2025-12-31', '2026-02-27', 2],
  ['2025-12-31', '2026-02-26', 1],
  ['2026-01-31', '2027-02-27', 13],
  ['2028-02-29', '2029-02-27', 12],
  // A start on Feb 29 in a month that has it.
  ['2028-02-29', '2028-03-28', 1],
  ['2028-02-29', '2028-03-27', 0],
];

describe('the contract term in months, End Date inclusive (hotcrm#3221)', () => {
  it.each(RANGES)('%s to %s counts %i months in both hooks', async (start, end, months) => {
    expect(await validationCount(start, end)).toBe(months);
    // The change order's re-count keeps a term of at least one month.
    expect(await changeOrderCount(start, end)).toBe(Math.max(1, months));
  });

  it('a range that ends the day it starts counts 0 months, and a change order to it keeps the term', async () => {
    expect(await validationCount('2026-03-15', '2026-03-15')).toBe(0);
    // The re-count runs only for an End Date after the Start Date, so the
    // patch carries no term of its own.
    expect(await changeOrderCount('2026-03-15', '2026-03-15')).toBeNaN();
  });
});

describe('a Draft contract saved with its term (hotcrm#3221)', () => {
  const draft = async (doc: Rec): Promise<Rec> => {
    const [account] = await verify.seed('crm_account', [{ name: `Term Months Co ${++k}`, owner_id: manager.id, type: 'customer' }]);
    const [contact] = await verify.seed('crm_contact', [{
      first_name: 'Tess', last_name: `Term ${++k}`, email: `tess${k}@contract-term-months.test`, crm_account: account!.id, owner_id: manager.id,
    }]);
    return verify.hooks.run('crm_contract', 'insert', {
      name: 'Term Contract', crm_account: account!.id, crm_contact: contact!.id, contract_type: 'subscription', contract_value: 12_000,
      billing_frequency: 'monthly', payment_terms: 'net_30', status: 'draft', ...doc,
    }, { as: manager.token });
  };

  it('saves a 13-month term on 2026-12-24 to 2027-12-23, a month from its 12', async () => {
    await expect(draft({ start_date: '2026-12-24', end_date: '2027-12-23', contract_term_months: 13 })).resolves.toBeTruthy();
  });

  it('refuses a 10-month term on 2026-12-24 to 2027-12-23, counting the range as 12 months', async () => {
    const err = await draft({ start_date: '2026-12-24', end_date: '2027-12-23', contract_term_months: 10 }).catch((e) => e);
    expect([err?.code, err?.status ?? err?.statusCode]).toEqual(['VALIDATION_FAILED', 400]);
    expect(String(err?.message)).toContain('(12 months from 2026-12-24 to 2027-12-23)');
  });
});

describe('a stored contract whose term the new count refuses (hotcrm#3221)', () => {
  // A contract stored with 10 months on 2026-12-24 to 2027-12-23 was within a
  // month of the old count (11) and is two months from the new one (12). Only a
  // write that changes the term or a date is judged, so a save that changes
  // neither (Back to Draft, Terminate, a note, the edit form re-sending every
  // field with its stored value) still saves, and the stored term is corrected
  // on the next edit that changes the term or the dates.
  const range = { start_date: '2026-12-24', end_date: '2027-12-23' };
  const previous = { id: 'c1', status: 'pending_signature', ...range, contract_term_months: 10 };
  const save = (input: Rec, event = 'beforeUpdate', prev: Rec | undefined = previous): Promise<unknown> =>
    runShippedHook(verify, hookNamed('contract_validation'), { event, input: { id: 'c1', ...input }, ...(prev ? { previous: prev } : {}) });
  const refusal = (p: Promise<unknown>): Promise<Rec> => p.then(() => ({}), (e: Rec) => e);

  it('Back to Draft on it is not judged', async () => {
    await expect(save({ status: 'draft' })).resolves.toBeTruthy();
  });

  it('an edit on the Draft that touches neither the term nor the dates is not judged', async () => {
    await expect(save({ description: 'Renewal call booked' }, 'beforeUpdate', { ...previous, status: 'draft' })).resolves.toBeTruthy();
  });

  it('an edit that carries the term or a date with its stored value is not judged', async () => {
    const draft = { ...previous, status: 'draft' };
    for (const input of [
      { contract_term_months: 10 }, { end_date: '2027-12-23' }, { start_date: '2026-12-24' },
      // The same day sent as a timestamp, or the term as a string, is no change.
      { end_date: '2027-12-23T00:00:00.000Z' }, { contract_term_months: '10' },
    ]) {
      await expect(save(input, 'beforeUpdate', draft), JSON.stringify(input)).resolves.toBeTruthy();
    }
  });

  it('an edit that changes the term or a date is judged, on the stored values it leaves', async () => {
    const draft = { ...previous, status: 'draft' };
    // A changed date with the stored term of 10: 2026-12-24 to 2027-12-24 and
    // 2026-12-01 to 2027-11-30 both count 12 months.
    for (const input of [{ contract_term_months: 15 }, { end_date: '2027-12-24' }, { start_date: '2026-12-01', end_date: '2027-11-30' }]) {
      const err = await refusal(save(input, 'beforeUpdate', draft));
      expect([err.code, err.status], JSON.stringify(input)).toEqual(['VALIDATION_FAILED', 400]);
      expect(String(err.message)).toMatch(/\(12 months from 2026-12-(24|01) to 2027-1[12]-(23|24|30)\)/);
    }
    for (const months of [11, 12, 13]) await expect(save({ contract_term_months: months }, 'beforeUpdate', draft)).resolves.toBeTruthy();
  });

  it('a system write of the status alone, as the expiry sweep makes, is not judged', async () => {
    await expect(save({ status: 'expired' }, 'beforeUpdate', { ...previous, status: 'activated' })).resolves.toBeTruthy();
  });

  it('an End Date before the Start Date is still refused on a write that carries neither', async () => {
    const err = await refusal(save({ status: 'draft' }, 'beforeUpdate', { ...previous, end_date: '2026-12-01' }));
    expect([err.code, err.status]).toEqual(['VALIDATION_FAILED', 400]);
    // The dates-in-order refusal, not the term count: it names the End Date.
    expect(String(err.message)).toContain('The End Date (2026-12-01) is before the Start Date (2026-12-24)');
  });

  it('an insert is judged on everything it carries', async () => {
    const err = await refusal(save({ ...range, contract_term_months: 10, status: 'draft' }, 'beforeInsert', undefined));
    expect([err.code, err.status]).toEqual(['VALIDATION_FAILED', 400]);
  });

  describe('through the record, as a sales manager', () => {
    const stuck = async (): Promise<Rec> => {
      const [account] = await verify.seed('crm_account', [{ name: `Term Months Co ${++k}`, owner_id: manager.id, type: 'customer' }]);
      const [contact] = await verify.seed('crm_contact', [{
        first_name: 'Tess', last_name: `Term ${++k}`, email: `tess${k}@contract-term-months.test`, crm_account: account!.id, owner_id: manager.id,
      }]);
      const row = (await verify.seed('crm_contract', [{
        name: 'Stuck Contract', crm_account: account!.id, crm_contact: contact!.id, owner_id: manager.id, contract_type: 'subscription',
        contract_value: 12_000, billing_frequency: 'monthly', payment_terms: 'net_30', status: 'draft', ...range, contract_term_months: 12,
      }]))[0]!;
      // As the store holds one saved before the count changed: beneath the engine.
      const ql = verify.kernel.getService<Rec>('objectql');
      await ql.getDriverForObject('crm_contract').update('crm_contract', row.id, { status: 'pending_signature', contract_term_months: 10 });
      return row;
    };
    const update = (input: Rec): Promise<Rec> => verify.hooks.run('crm_contract', 'update', input, { as: manager.token })
      .then(() => ({}), (e: Rec) => e);
    const stored = async (id: string): Promise<Rec> => (await verify.rows('crm_contract', { id }))[0]!;
    // What the edit form does not send: the system-kept columns, the read-only
    // rollups, and the hidden change inputs only a change order writes.
    const ROLLED_UP = /^(created_|updated_|space$|tenant_id$|organization_id$|_|change_)|_amount$|^available_to_request$/;

    it('Back to Draft saves; then a bad term is refused and a term of 11 to 13 saves', async () => {
      const c = await stuck();
      expect(await update({ id: c.id, status: 'draft' })).toEqual({});
      expect((await stored(c.id)).status).toBe('draft');
      expect(await update({ id: c.id, special_terms: 'Countersigned copy to legal.' })).toEqual({});
      const err = await update({ id: c.id, contract_term_months: 9 });
      expect([err.code, err.status ?? err.statusCode]).toEqual(['VALIDATION_FAILED', 400]);
      expect(await update({ id: c.id, contract_term_months: 12 })).toEqual({});
      expect((await stored(c.id)).contract_term_months).toBe(12);
    });

    it('an edit form save, re-sending every field with one other field changed, saves', async () => {
      const c = await stuck();
      expect(await update({ id: c.id, status: 'draft' })).toEqual({});
      // The console's edit form sends every field it shows back, as stored: the
      // term and the dates ride along unchanged, only the special terms move.
      const row = await stored(c.id);
      const whole = Object.fromEntries(Object.entries(row).filter(([key]) => !ROLLED_UP.test(key)));
      expect(whole.contract_term_months).toBe(10);
      expect(await update({ ...whole, special_terms: 'Countersigned copy to legal.' })).toEqual({});
      const after = await stored(c.id);
      expect([after.special_terms, after.contract_term_months]).toEqual(['Countersigned copy to legal.', 10]);
    });
  });
});

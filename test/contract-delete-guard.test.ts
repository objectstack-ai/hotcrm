// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import { ExpressionEngine } from '@objectstack/formula';
import type { VerifyStack } from '@objectstack/verify';
import contractHooks from '../src/sales/objects/contract.hook';
import stack, { packFor } from './helpers/composed-stack';
import { hotcrmStack, signUpPerson, committedFile, runShippedHook, type Person } from './helpers/verify-stack';

/**
 * An Activated or Expired contract is not deleted by hand (hotcrm#2875).
 *
 * Maintainer ruling on hotcrm#2862, contract half (「合同同样处理，另开 PR」):
 * nobody deletes an Activated or Expired contract, administrators included,
 * and the refusal says why and what to do. Until this ruling the System
 * Administrator, the one profile holding delete on Contract, deleted a signed
 * contract in any status, and a framework contract's orders lost their
 * Contract with it. An Activated contract is terminated first; an Expired one
 * stays on record. Draft, Internal Review and Terminated contracts are deleted as
 * before, and so is a contract the system deletes or the account's cascade
 * takes (the #2761 and #2078 forms), all pinned here.
 */

type Rec = Record<string, any>;

let verify: VerifyStack;
let admin: Person;
let manager: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  const token = await verify.signIn();
  admin = { token, id: String((await verify.contextFor(token)).userId) };
  manager = await signUpPerson(verify, 'manager@contract-delete-guard.test', {
    name: 'Contract Delete Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
}, 120_000);

const guard = (contractHooks as Rec[]).find((h) => h.name === 'contract_delete_guard')!;

/** An account, its contact and one contract at `status`, written as the system (a create is not judged). */
const contractAt = async (status: string): Promise<Rec> => {
  const n = ++k;
  const [account] = await verify.seed('crm_account', [{ name: `Delete Guard Works ${n}`, owner_id: manager.id }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Dana', last_name: `Guard ${n}`, email: `dana${n}@contract-delete-guard.test`,
    crm_account: account!.id, owner_id: manager.id,
  }]);
  return (await verify.seed('crm_contract', [{
    crm_account: account!.id, crm_contact: contact!.id, owner_id: manager.id, status,
    contract_type: 'subscription', contract_value: 12_000, billing_frequency: 'monthly', payment_terms: 'net_30',
    name: `Guarded Contract ${n}`, contract_term_months: 12, start_date: '2025-01-01', end_date: '2026-01-01',
    signed_copy: await committedFile(verify, manager.id),
  }]))[0]!;
};

const stored = async (id: string): Promise<Rec | undefined> => (await verify.rows('crm_contract', { id }))[0];

/** A REST DELETE as `token`, in `locale`: status, code and the message the caller reads. */
const remove = async (id: string, token: string, locale = 'en') => {
  const res = await verify.raw(`/api/v1/data/crm_contract/${id}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${token}`, 'accept-language': locale },
  });
  const text = await res.text();
  const body = (() => { try { return JSON.parse(text) as Rec; } catch { return {} as Rec; } })();
  return { status: res.status, code: body.code as string | undefined, message: String(body.error ?? ''), text };
};

/** The declared sentence (English) or the pack's (a locale), its hole filled. */
const reason = (status: 'activated' | 'expired', name: string, locale?: string): string => {
  const locked = locale
    ? (packFor(locale) as Rec).hooks.contract_delete_guard.refusals.RECORD_LOCKED
    : guard.refusals.RECORD_LOCKED;
  const message = status === 'activated' ? locked.message : locked.reasons.expired.message;
  return String(message).replace('{{contract}}', name);
};

describe('an Activated or Expired contract is not deleted by hand (#2875)', () => {
  it('an Activated contract: the administrator is refused with the way out, in English and in Chinese, and it stays', async () => {
    const contract = await contractAt('activated');
    const res = await remove(contract.id, admin.token);
    expect({ status: res.status, code: res.code }, res.text).toEqual({ status: 409, code: 'RECORD_LOCKED' });
    expect(res.message).toBe(reason('activated', contract.name));
    const zh = await remove(contract.id, admin.token, 'zh-CN');
    expect({ status: zh.status, code: zh.code }, zh.text).toEqual({ status: 409, code: 'RECORD_LOCKED' });
    expect(zh.message).toBe(reason('activated', contract.name, 'zh-CN'));
    expect((await stored(contract.id))?.status).toBe('activated');
  }, 60_000);

  it.each(['en', 'zh-CN', 'es-ES', 'ja-JP'])('the refusal quotes the contract\'s name, in %s (#3226)', async (locale) => {
    const contract = await contractAt('activated');
    const res = await remove(contract.id, admin.token, locale);
    expect({ status: res.status, code: res.code }, res.text).toEqual({ status: 409, code: 'RECORD_LOCKED' });
    expect(res.message).toBe(reason('activated', contract.name, locale === 'en' ? undefined : locale));
    const QUOTES: Record<string, [string, string]> = { en: ['"', '"'], 'zh-CN': ['\u201c', '\u201d'], 'es-ES': ['\u00ab', '\u00bb'], 'ja-JP': ['\u300c', '\u300d'] };
    const [open, close] = QUOTES[locale]!;
    expect(res.message).toContain(`${open}${contract.name}${close}`);
  }, 60_000);

  it('an Expired contract: the administrator is refused, with no way back, and it stays', async () => {
    const contract = await contractAt('expired');
    const res = await remove(contract.id, admin.token);
    expect({ status: res.status, code: res.code }, res.text).toEqual({ status: 409, code: 'RECORD_LOCKED' });
    expect(res.message).toBe(reason('expired', contract.name));
    expect((await stored(contract.id))?.status).toBe('expired');
  }, 60_000);

  it('the way out: an Activated contract set to Terminated is then deleted', async () => {
    const contract = await contractAt('activated');
    const moved = await verify.apiAs(admin.token, 'PATCH', `/data/crm_contract/${contract.id}`, { status: 'terminated', status_change_reason: 'Ended.' });
    expect(moved.status, await moved.clone().text()).toBe(200);
    const res = await remove(contract.id, admin.token);
    expect(res.status, res.text).toBe(200);
    expect(await stored(contract.id)).toBeUndefined();
  }, 60_000);

  it.each(['draft', 'in_approval', 'terminated'])('a %s contract is still deleted by the administrator', async (status) => {
    const contract = await contractAt(status);
    const res = await remove(contract.id, admin.token);
    expect(res.status, res.text).toBe(200);
    expect(await stored(contract.id)).toBeUndefined();
  }, 60_000);

  it('the Sales Manager holds delete on Contract since hotcrm#3087, and the rule still refuses an Activated one', async () => {
    const contract = await contractAt('activated');
    const res = await remove(contract.id, manager.token);
    expect(res.status, res.text).toBe(409);
    expect(res.text).toContain('RECORD_LOCKED');
    expect((await stored(contract.id))?.status).toBe('activated');
  }, 60_000);

  it('no bulk door goes round it: contracts serve no deleteMany', async () => {
    const contract = await contractAt('activated');
    const res = await verify.apiAs(admin.token, 'POST', '/data/crm_contract/deleteMany', {
      ids: [contract.id], options: { continueOnError: true },
    });
    const text = await res.text();
    expect({ status: res.status, code: (JSON.parse(text) as Rec).code }, text).toEqual({ status: 405, code: 'OBJECT_API_METHOD_NOT_ALLOWED' });
    expect((await stored(contract.id))?.status).toBe('activated');
  }, 60_000);

  it('a system delete still takes an Activated contract', async () => {
    const contract = await contractAt('activated');
    await verify.hooks.run('crm_contract', 'delete', { id: contract.id }, { system: true });
    expect(await stored(contract.id)).toBeUndefined();
  }, 60_000);

  it('the account\'s cascade still takes an Expired contract', async () => {
    // `account_protection` refuses an account that holds an Activated
    // contract; one holding only an Expired contract is deleted, and its
    // contract goes with it under `referentialCascadeDelete`.
    const contract = await contractAt('expired');
    const res = await verify.apiAs(admin.token, 'DELETE', `/data/crm_account/${contract.crm_account}`);
    expect(res.status, await res.clone().text()).toBe(200);
    expect(await stored(contract.id)).toBeUndefined();
  }, 60_000);

  it('on the SHIPPED path, refuses the hand delete and yields to the declared cascade marker, on one context', async () => {
    const contract = await contractAt('expired');
    const handDelete = { event: 'beforeDelete', input: { id: contract.id }, previous: contract, as: admin.token };
    const err = await runShippedHook(verify, guard, handDelete).then(() => null, (e: Rec) => e);
    expect(err?.name).toBe('SandboxError');
    expect([err!.code, err!.status]).toEqual(['RECORD_LOCKED', 409]);
    expect(String(err!.userMessage)).toBe(reason('expired', contract.name));
    await expect(runShippedHook(verify, guard, { ...handDelete, referentialCascadeDelete: true })).resolves.toBeDefined();
  }, 60_000);
});

/**
 * No Delete on an Activated or Expired contract (hotcrm#3226). Measured on
 * 2026-12-31 (hotcrm 0f523a1): the record's menu offered Delete on an
 * Activated contract, and the guard above refused it only after the confirm
 * dialog. `crm_contract.userActions.delete.visibleWhen` is judged here on the
 * platform's CEL engine against the row the REST door returns (what the
 * console binds), beside the administrator's real delete of the same row: the
 * menu offers Delete exactly where the guard lets the one role that may delete
 * in every other status through. Its per-person cases (a submitted Draft,
 * another status for a rep or manager) stay with the guard.
 */
describe('the menu offers no Delete where the guard refuses everyone (#3226)', () => {
  const deleteWhen = (): unknown =>
    (((stack as Rec).objects as Rec[]).find((o) => o.name === 'crm_contract')!).userActions?.delete?.visibleWhen;
  const offered = (record: Rec): boolean => {
    const result = ExpressionEngine.evaluate<boolean>(deleteWhen() as never, { record }) as Rec;
    expect(result.ok, `predicate did not evaluate on ${JSON.stringify(record)}: ${JSON.stringify(result)}`).toBe(true);
    return result.value === true;
  };

  it('declares the predicate', () => {
    expect(deleteWhen(), 'crm_contract.userActions.delete.visibleWhen').toBeTruthy();
  });

  it.each(['activated', 'expired', 'draft', 'in_approval', 'pending_signature', 'terminated'])(
    'a %s contract: Delete is offered exactly when the administrator\'s delete goes through',
    async (status) => {
      const contract = await contractAt(status);
      const read = await verify.apiAs(admin.token, 'GET', `/data/crm_contract/${contract.id}`);
      const body = (await read.json()) as Rec;
      expect(read.status, JSON.stringify(body)).toBe(200);
      const menu = offered(body.record);
      const res = await remove(contract.id, admin.token);
      if (res.status !== 200) expect({ status: res.status, code: res.code }, res.text).toEqual({ status: 409, code: 'RECORD_LOCKED' });
      expect(menu, `menu vs server on ${status}`).toBe(res.status === 200);
      expect(menu).toBe(status !== 'activated' && status !== 'expired');
    },
    60_000,
  );

  it('is total: a record with no status yet offers Delete', () => {
    expect(offered({})).toBe(true);
  });
});

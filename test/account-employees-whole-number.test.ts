// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack } from './helpers/verify-stack';

/**
 * An account's Number of Employees is a whole number (#2882).
 *
 * `crm_account.number_of_employees` declared `min: 0` without `scale: 0`, so the
 * data API stored `1.5` while the lead it converts from refuses a fraction
 * (#2814). The declared `scale` is judged by the engine on create AND update,
 * answering 400 `VALIDATION_FAILED` with the field named, so no `validations[]`
 * rule re-states it. Writes go through the public data door as the dev admin.
 */

type Rec = Record<string, any>;

let verify: VerifyStack;
let token: string;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  token = await verify.signIn();
}, 180_000);

const send = async (method: string, path: string, doc: Rec) => {
  const res = await verify.raw(`/api/v1${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(doc),
  });
  return { status: res.status, body: (await res.json()) as Rec };
};

const insert = (doc: Rec) => send('POST', '/data/crm_account', { name: `Whole Number Co ${++k}`, ...doc });
const update = (id: string, doc: Rec) => send('PATCH', `/data/crm_account/${id}`, doc);

const refusal = (res: { status: number; body: Rec }) => ({
  status: res.status,
  code: res.body?.code,
  fields: ((res.body?.fields ?? []) as Rec[]).map((f) => [f.field, f.code]),
});

describe('crm_account.number_of_employees is a whole number (#2882)', () => {
  it('refuses 1.5 on create, and stores nothing', async () => {
    const res = await insert({ number_of_employees: 1.5 });
    expect(refusal(res), JSON.stringify(res.body)).toEqual({
      status: 400, code: 'VALIDATION_FAILED', fields: [['number_of_employees', 'max_scale']],
    });
    expect(await verify.rows('crm_account', { name: `Whole Number Co ${k}` })).toHaveLength(0);
  });

  it('accepts 250 on create, and refuses 1.5 on update keeping 250', async () => {
    const made = await insert({ number_of_employees: 250 });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const res = await update(made.body.id, { number_of_employees: 1.5 });
    expect(refusal(res), JSON.stringify(res.body)).toEqual({
      status: 400, code: 'VALIDATION_FAILED', fields: [['number_of_employees', 'max_scale']],
    });
    const [row] = await verify.rows('crm_account', { id: made.body.id });
    expect(row?.number_of_employees).toBe(250);
  });
});

// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { pipeline } from '../src/sales/translations/zh-CN/objects.pipeline';
import { hotcrmStack } from './helpers/verify-stack';

/**
 * A lead's amounts, head count and score stay inside the values that can
 * exist (#2814).
 *
 * `crm_lead` declared no lower bound on Estimated Amount, Annual Revenue,
 * Number of Employees or Lead Score, so the Edit dialog answered "已更新" to
 * `-100`, `-5` and `-1.5`, the data API stored `rating: -1`, and the record
 * page drew "-1 / 5". The account the lead converts into already bounded the
 * same two company facts (`annual_revenue`, `number_of_employees`: `min: 0`).
 *
 * The bounds are the fields' own declarations, the form a count already takes
 * on a line (`quantity`: `scale: 0` + `min: 0`). Measured on the pinned
 * platform before the fix: a declared `min` / `max` / `scale` is judged by the
 * engine on create AND update, answering 400 `VALIDATION_FAILED` with the
 * field named and its message in the caller's language (the account's
 * `number_of_employees: -1` came back `min_value`, "Number of Employees must
 * be ≥ 0"), so no `validations[]` rule re-states it here.
 *
 * Lead Score: `lead_automation` scores a blank lead 1-5 (`computeRating`
 * clamps to that range), so no automatic score sits below the new floor; 0 is
 * still admitted for a person who clears the stars.
 *
 * Every write goes through the public data door as the dev admin, so the
 * bound is judged where the console's dialog and an import are judged.
 */

type Rec = Record<string, any>;

let verify: VerifyStack;
let token: string;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  token = await verify.signIn();
}, 180_000);

const fresh = (doc: Rec = {}): Rec => ({
  first_name: 'Bound',
  last_name: `Lead ${++k}`,
  company: `Bounds Co ${k}`,
  email: `bound${k}@lead-numeric-bounds.test`,
  ...doc,
});

const send = async (method: string, path: string, doc: Rec, locale = 'en') => {
  const res = await verify.raw(`/api/v1${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'accept-language': locale },
    body: JSON.stringify(doc),
  });
  return { status: res.status, body: (await res.json()) as Rec };
};

const insert = (doc: Rec, locale?: string) => send('POST', '/data/crm_lead', fresh(doc), locale);
const update = (id: string, doc: Rec) => send('PATCH', `/data/crm_lead/${id}`, doc);
const stored = async (where: Rec): Promise<Rec[]> => verify.rows('crm_lead', where);

/** The envelope, and the one field the refusal names with the bound it broke. */
const refusal = (res: { status: number; body: Rec }) => ({
  status: res.status,
  code: res.body?.code,
  fields: ((res.body?.fields ?? []) as Rec[]).map((f) => [f.field, f.code]),
});

/** [field, a value that cannot exist, the bound it breaks, the edge value that may]. */
const CASES: Array<[string, number, string, number]> = [
  ['estimated_amount', -100, 'min_value', 0],
  ['annual_revenue', -5, 'min_value', 0],
  ['number_of_employees', -1, 'min_value', 0],
  ['number_of_employees', 1.5, 'max_scale', 250],
  ['rating', -1, 'min_value', 0],
  ['rating', 6, 'max_value', 5],
];

describe('crm_lead refuses an amount, head count or score that cannot exist (#2814)', () => {
  for (const [field, bad, bound, edge] of CASES) {
    it(`refuses ${field} = ${bad} on create, and stores nothing`, async () => {
      const doc = { [field]: bad };
      const res = await insert(doc);
      expect(refusal(res), JSON.stringify(res.body)).toEqual({
        status: 400, code: 'VALIDATION_FAILED', fields: [[field, bound]],
      });
      expect(await stored({ email: `bound${k}@lead-numeric-bounds.test` })).toHaveLength(0);
    });

    it(`refuses ${field} = ${bad} on update, and keeps the stored ${edge}`, async () => {
      const made = await insert({ [field]: edge });
      expect(made.status, JSON.stringify(made.body)).toBe(201);
      const res = await update(made.body.id, { [field]: bad });
      expect(refusal(res), JSON.stringify(res.body)).toEqual({
        status: 400, code: 'VALIDATION_FAILED', fields: [[field, bound]],
      });
      const [row] = await stored({ id: made.body.id });
      expect(row?.[field]).toBe(edge);
    });
  }

  it('names the field in the caller\'s language (zh-CN label from the pack)', async () => {
    const res = await insert({ number_of_employees: -1 }, 'zh-CN');
    expect(refusal(res).status).toBe(400);
    const [named] = (res.body.fields ?? []) as Rec[];
    expect(named?.label).toBe(pipeline.crm_lead!.fields!.number_of_employees!.label);
  });
});

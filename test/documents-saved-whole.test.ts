// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { isApiOperationAllowed, resolveEffectiveApiMethods } from '@objectstack/spec/data';
import stack, { type AnyRec } from './helpers/composed-stack';
import { activateContract, hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * A document is saved with its lines in one request, or not at all (hotcrm#3164).
 *
 * `POST /api/v1/batch` stores an order and its lines, or a travel request and
 * its legs, together. It is refused 405 on any object without `bulk`, and
 * then the document is stored row by row, so a save that stops half way
 * leaves half a document.
 *
 * Two things are pinned: which master-detail pairs are a document and its
 * lines, every pair of the app decided one way or the other; and that `bulk`
 * lets nobody do through a door for many records what they cannot do one
 * record at a time.
 */

type Rec = Record<string, any>;

/** A document and its lines: the lines mean nothing without it. */
const DOCUMENTS = [
  'crm_expense_request > crm_expense_request_line',
  'crm_invoice > crm_invoice_line',
  'crm_invoice_request > crm_invoice_request_line',
  'crm_opportunity > crm_opportunity_line_item',
  'crm_quote > crm_quote_line_item',
  'crm_sales_order > crm_sales_order_line',
];

/** The child is a record of its own, made at its own time. */
const OWN_RECORDS: Record<string, string> = {
  'crm_account > crm_billing_info': 'an account is there before its billing details',
  'crm_account > crm_billing_milestone': 'planned on an order or a contract',
  'crm_account > crm_contact': 'people join an account over time',
  'crm_account > crm_contract': 'a document of its own',
  'crm_account > crm_invoice': 'a document of its own',
  'crm_account > crm_invoice_request': 'a document of its own',
  'crm_account > crm_payment': 'a document of its own',
  'crm_account > crm_quote': 'a document of its own',
  'crm_account > crm_sales_order': 'a document of its own',
  'crm_campaign > crm_campaign_member': 'people are enrolled over time',
  'crm_contract > crm_contract_change': 'a document of its own, after the contract is signed',
  'crm_event > crm_event_attendee': 'people are invited and answer over time',
  'crm_invoice > crm_invoice_reversal': 'a document of its own, after the invoice is issued',
  'crm_knowledge_article > crm_article_feedback': 'written by the article\'s readers',
  'crm_price_book > crm_price_book_entry': 'each price stands alone and is added over time',
};

const objects = (stack.objects ?? []) as AnyRec[];

describe('which objects are saved together', () => {
  it('every master-detail pair of the app is decided', () => {
    const pairs = objects.flatMap((child) => Object.values((child.fields ?? {}) as Rec)
      .filter((f) => f.type === 'master_detail')
      .map((f) => `${f.reference} > ${child.name}`));
    expect([...new Set(pairs)].sort()).toEqual([...DOCUMENTS, ...Object.keys(OWN_RECORDS)].sort());
  });

  it.each(DOCUMENTS)('%s: both are served in one batch', (pair) => {
    for (const name of pair.split(' > ')) {
      const effective = resolveEffectiveApiMethods(objects.find((o) => o.name === name)!.enable);
      for (const op of ['bulk', 'create', 'update', 'delete'] as const) {
        expect(isApiOperationAllowed(effective, op), `${name}: ${op}`).toBe(true);
      }
    }
  });
});

describe('on the booted stack', () => {
  let verify: VerifyStack;
  let rep: Person;
  let colleague: Person;
  let manager: Person;
  let traveler: Person;
  let k = 0;

  const ORDER = 'crm_sales_order';
  const LINE = 'crm_sales_order_line';
  const TRIP = 'crm_expense_request';
  const LEG = 'crm_expense_request_line';

  beforeAll(async () => {
    verify = await hotcrmStack();
    await verify.signIn();
    const person = (name: string, positions: string[], permissionSets: string[]) =>
      signUpPerson(verify, `${name}@documents-saved-whole.test`, { name: `Whole ${name}`, positions, permissionSets });
    rep = await person('rep', ['crm_sales_rep'], ['sales_rep']);
    colleague = await person('colleague', ['crm_sales_rep'], ['sales_rep']);
    manager = await person('manager', ['crm_sales_manager'], ['sales_manager']);
    traveler = await person('traveler', ['crm_sales_rep'], ['sales_rep']);
    await systemUpdate(verify, 'sys_user', { id: traveler.id, manager_id: manager.id });
  }, 180_000);

  const send = async (who: Person, method: string, path: string, doc?: unknown): Promise<{ status: number; body: Rec }> => {
    const res = await verify.apiAs(who.token, method, path, doc as Rec);
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
  };
  const batch = (who: Person, operations: Rec[]) => send(who, 'POST', '/batch', { operations });
  const row = async (object: string, id: string): Promise<Rec | undefined> => (await verify.rows(object, { id }))[0];
  const linesOf = (id: string) => verify.rows(LINE, { crm_sales_order: id });
  const legsOf = (id: string) => verify.rows(LEG, { crm_expense_request: id });

  const account = async (): Promise<string> =>
    String((await verify.seed('crm_account', [{ name: `Whole Co ${++k}`, type: 'customer', owner_id: rep.id, approval_status: 'approved' }]))[0]!.id);
  const draftOrder = async (extra: Rec = {}): Promise<string> =>
    String((await verify.seed(ORDER, [{ name: `Whole Order ${++k}`, crm_account: extra.crm_account ?? await account(), owner_id: rep.id, status: 'draft', ...extra }]))[0]!.id);
  const addLine = async (order: string, unit_price = 100): Promise<string> =>
    String((await verify.seed(LINE, [{ crm_sales_order: order, product_title: `Line ${++k}`, quantity: 1, unit_price }]))[0]!.id);
  /** An order with one line, held by its own approval: the rep's Submit. */
  const submitted = async (): Promise<{ id: string; line: string }> => {
    const id = await draftOrder();
    const line = await addLine(id);
    expect((await send(rep, 'PATCH', `/data/${ORDER}/${id}`, { status: 'in_approval' })).status).toBe(200);
    await held(ORDER, id);
    return { id, line };
  };
  const held = (object: string, id: string) => vi.waitFor(async () => {
    const open = await verify.rows('sys_approval_request', { object_name: object, record_id: id, status: 'pending' });
    expect(open).toHaveLength(1);
  }, { timeout: 15_000, interval: 100 });
  const confirmedOrder = async (): Promise<{ id: string; line: string }> => {
    const id = await draftOrder();
    const line = await addLine(id);
    await systemUpdate(verify, ORDER, { id, status: 'confirmed' });
    return { id, line };
  };

  // ─── The document is stored whole ─────────────────────────────────────

  const trip = (): Rec => ({ name: `Whole trip ${++k}`, destination: 'Lyon', start_date: '2027-03-01', end_date: '2027-03-03', estimated_amount: 900 });
  const leg = (extra: Rec = {}): Rec => ({ kind: 'train', origin: 'Paris', destination: 'Lyon', start_date: '2027-03-01', end_date: '2027-03-01', ...extra });

  it('an order and its two lines are stored in one request, numbered and totalled', async () => {
    const res = await batch(rep, [
      { object: ORDER, action: 'create', data: { name: `Whole Order ${++k}`, crm_account: await account(), discount: 10 } },
      { object: LINE, action: 'create', data: { crm_sales_order: { $ref: 0 }, product_title: 'First', quantity: 2, unit_price: 100 } },
      { object: LINE, action: 'create', data: { crm_sales_order: { $ref: 0 }, product_title: 'Second', quantity: 1, unit_price: 50 } },
    ]);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const id = String(res.body.results[0].id);
    const order = (await row(ORDER, id))!;
    expect({ status: order.status, subtotal: Number(order.subtotal), total: Number(order.total_price) }).toEqual({ status: 'draft', subtotal: 250, total: 225 });
    expect((await linesOf(id)).map((l) => [l.product_title, l.line_number]).sort()).toEqual([['First', 1], ['Second', 2]]);
  });

  it('an order refused at its second line is not stored, nor its first line', async () => {
    const name = `Whole Order ${++k}`;
    const res = await batch(rep, [
      { object: ORDER, action: 'create', data: { name, crm_account: await account() } },
      { object: LINE, action: 'create', data: { crm_sales_order: { $ref: 0 }, product_title: `Kept out ${k}`, quantity: 2, unit_price: 100 } },
      { object: LINE, action: 'create', data: { crm_sales_order: { $ref: 0 }, product_title: 'No price', quantity: 1 } },
    ]);
    expect({ status: res.status, code: res.body.code }, JSON.stringify(res.body)).toEqual({ status: 400, code: 'VALIDATION_FAILED' });
    expect(await verify.rows(ORDER, { name })).toEqual([]);
    expect(await verify.rows(LINE, { product_title: `Kept out ${k}` })).toEqual([]);
  });

  it('a travel request and its legs are stored in one request, or not at all', async () => {
    const kept = await batch(traveler, [
      { object: TRIP, action: 'create', data: trip() },
      { object: LEG, action: 'create', data: { crm_expense_request: { $ref: 0 }, ...leg() } },
      { object: LEG, action: 'create', data: { crm_expense_request: { $ref: 0 }, ...leg({ start_date: '2027-03-03', end_date: '2027-03-03' }) } },
    ]);
    expect(kept.status, JSON.stringify(kept.body)).toBe(200);
    expect((await legsOf(String(kept.body.results[0].id))).map((l) => l.line_number).sort()).toEqual([1, 2]);

    const doc = trip();
    const refused = await batch(traveler, [
      { object: TRIP, action: 'create', data: doc },
      { object: LEG, action: 'create', data: { crm_expense_request: { $ref: 0 }, ...leg() } },
      { object: LEG, action: 'create', data: { crm_expense_request: { $ref: 0 }, ...leg({ start_date: '2027-03-03', end_date: '2027-03-01' }) } },
    ]);
    expect({ status: refused.status, code: refused.body.code }, JSON.stringify(refused.body)).toEqual({ status: 400, code: 'VALIDATION_FAILED' });
    expect(await verify.rows(TRIP, { name: doc.name })).toEqual([]);
  });

  // ─── No door for many records does what one record refuses ────────────

  type Act = { object: string; action: 'create' | 'update' | 'delete'; id?: string; data?: Rec };
  /** The refusal one record gets, and the same act through every door `bulk` opens. */
  const everyDoorRefuses = async (who: Person, act: Act): Promise<void> => {
    const { object, action, id, data } = act;
    const before = id ? await row(object, id) : undefined;
    const single = action === 'create' ? await send(who, 'POST', `/data/${object}`, data)
      : await send(who, action === 'update' ? 'PATCH' : 'DELETE', `/data/${object}/${id}`, data);
    expect(single.status, `${action} ${object} on its own: ${JSON.stringify(single.body)}`).toBeGreaterThanOrEqual(400);
    const code = single.body.code as string;
    const record = { ...(id ? { id } : {}), ...(data ? { data } : {}) };
    const options = { continueOnError: true };
    const whole = [
      ['batch', await batch(who, [act])],
      ...(action === 'create' ? [['createMany', await send(who, 'POST', `/data/${object}/createMany`, [data])]] : []),
    ] as Array<[string, { status: number; body: Rec }]>;
    for (const [door, res] of whole) expect({ door, status: res.status, code: res.body.code }, JSON.stringify(res.body)).toEqual({ door, status: single.status, code });
    const reported = [
      ['object batch', await send(who, 'POST', `/data/${object}/batch`, { operation: action, records: [record], options })],
      ...(action === 'update' ? [['updateMany', await send(who, 'POST', `/data/${object}/updateMany`, { records: [record], options })]] : []),
      ...(action === 'delete' ? [['deleteMany', await send(who, 'POST', `/data/${object}/deleteMany`, { ids: [id], options })]] : []),
    ] as Array<[string, { status: number; body: Rec }]>;
    for (const [door, res] of reported) {
      const first = res.body.results?.[0];
      expect({ door, success: first?.success, code: first?.errors?.[0]?.code }, JSON.stringify(res.body)).toEqual({ door, success: false, code });
    }
    if (id) expect(await row(object, id)).toEqual(before);
  };

  it('a confirmed order: its lines, its amount, its seller\'s figures and the order itself', async () => {
    const { id, line } = await confirmedOrder();
    await everyDoorRefuses(rep, { object: LINE, action: 'create', data: { crm_sales_order: id, product_title: 'Late', quantity: 1, unit_price: 1 } });
    await everyDoorRefuses(rep, { object: LINE, action: 'update', id: line, data: { unit_price: 1 } });
    await everyDoorRefuses(rep, { object: LINE, action: 'delete', id: line });
    await everyDoorRefuses(rep, { object: ORDER, action: 'update', id, data: { discount: 50 } });
    await everyDoorRefuses(manager, { object: ORDER, action: 'delete', id });
    expect(await linesOf(id)).toHaveLength(1);
  });

  it('an order held by its approval: its lines, every field, its status and the order itself', async () => {
    const { id, line } = await submitted();
    await everyDoorRefuses(rep, { object: LINE, action: 'create', data: { crm_sales_order: id, product_title: 'Late', quantity: 1, unit_price: 1 } });
    await everyDoorRefuses(rep, { object: LINE, action: 'update', id: line, data: { unit_price: 1 } });
    await everyDoorRefuses(rep, { object: LINE, action: 'delete', id: line });
    await everyDoorRefuses(rep, { object: ORDER, action: 'update', id, data: { description: 'changed' } });
    await everyDoorRefuses(rep, { object: ORDER, action: 'update', id, data: { status: 'confirmed' } });
    await everyDoorRefuses(manager, { object: ORDER, action: 'delete', id });
  });

  it('a colleague\'s order and its lines; an order created confirmed', async () => {
    const id = await draftOrder();
    const line = await addLine(id);
    await everyDoorRefuses(colleague, { object: ORDER, action: 'update', id, data: { description: 'not mine' } });
    await everyDoorRefuses(colleague, { object: LINE, action: 'create', data: { crm_sales_order: id, product_title: 'Not mine', quantity: 1, unit_price: 1 } });
    await everyDoorRefuses(colleague, { object: LINE, action: 'update', id: line, data: { unit_price: 1 } });
    await everyDoorRefuses(colleague, { object: LINE, action: 'delete', id: line });
    await everyDoorRefuses(rep, { object: ORDER, action: 'delete', id });
    await everyDoorRefuses(rep, { object: ORDER, action: 'create', data: { name: 'Born confirmed', crm_account: await account(), status: 'confirmed' } });
  });

  it('a submitted travel request and its legs, also for a colleague', async () => {
    const [request] = await verify.seed(TRIP, [{ ...trip(), owner_id: traveler.id, status: 'draft' }]);
    const id = String(request!.id);
    const legId = String((await verify.seed(LEG, [{ crm_expense_request: id, ...leg() }]))[0]!.id);
    await everyDoorRefuses(colleague, { object: TRIP, action: 'update', id, data: { notes: 'not mine' } });
    await everyDoorRefuses(colleague, { object: LEG, action: 'create', data: { crm_expense_request: id, ...leg() } });
    expect((await send(traveler, 'PATCH', `/data/${TRIP}/${id}`, { status: 'submitted' })).status).toBe(200);
    await held(TRIP, id);
    await everyDoorRefuses(traveler, { object: LEG, action: 'create', data: { crm_expense_request: id, ...leg() } });
    await everyDoorRefuses(traveler, { object: LEG, action: 'update', id: legId, data: { destination: 'Nice' } });
    await everyDoorRefuses(traveler, { object: LEG, action: 'delete', id: legId });
    await everyDoorRefuses(traveler, { object: TRIP, action: 'update', id, data: { status: 'approved' } });
    await everyDoorRefuses(traveler, { object: TRIP, action: 'update', id, data: { notes: 'changed' } });
    await everyDoorRefuses(traveler, { object: TRIP, action: 'delete', id });
  });

  // ─── Nor does the order of the rows inside one request ────────────────

  it('a raised amount is not confirmed in the request that raises it, nor a line added in the one that confirms', async () => {
    const id = await draftOrder();
    await addLine(id, 100);
    await systemUpdate(verify, ORDER, { id, approved_amount: 100 });
    const line = { object: LINE, action: 'create', data: { crm_sales_order: id, product_title: 'More', quantity: 1, unit_price: 900 } };
    const confirm = { object: ORDER, action: 'update', id, data: { status: 'confirmed' } };
    const raised = await batch(rep, [line, confirm]);
    expect({ status: raised.status, code: raised.body.code }, JSON.stringify(raised.body)).toEqual({ status: 403, code: 'FORBIDDEN' });
    const late = await batch(rep, [confirm, line]);
    expect({ status: late.status, code: late.body.code }, JSON.stringify(late.body)).toEqual({ status: 409, code: 'RECORD_LOCKED' });
    expect((await row(ORDER, id))!.status).toBe('draft');
    expect(await linesOf(id)).toHaveLength(1);
  });

  /** An Activated framework agreement of `value` on a new account, `ordered` of it confirmed. */
  const agreement = async (value: number, ordered = 0): Promise<{ acc: string; c: string }> => {
    const acc = await account();
    const [contact] = await verify.seed('crm_contact', [{ first_name: 'Fay', last_name: `Whole ${k}`, crm_account: acc }]);
    const [c] = await verify.seed('crm_contract', [{
      name: `Whole frame ${++k}`, crm_account: acc, crm_contact: contact!.id, status: 'draft', contract_form: 'framework', contract_type: 'service',
      contract_value: value, billing_frequency: 'monthly', payment_terms: 'net_30', start_date: '2027-01-01', end_date: '2028-01-01', contract_term_months: 12, owner_id: rep.id,
    }]);
    await activateContract(verify, String(c!.id), rep.id);
    if (ordered > 0) await draftOrder({ crm_account: acc, crm_contract: c!.id, subtotal: ordered, status: 'confirmed' });
    return { acc, c: String(c!.id) };
  };

  it('a framework agreement\'s quota counts the orders confirmed before it in the same request', async () => {
    const doors: Record<string, (ids: string[]) => Promise<unknown>> = {
      'one by one': async (ids) => { for (const id of ids) await send(rep, 'PATCH', `/data/${ORDER}/${id}`, { status: 'confirmed' }); },
      batch: (ids) => batch(rep, ids.map((id) => ({ object: ORDER, action: 'update', id, data: { status: 'confirmed' } }))),
      'object batch': (ids) => send(rep, 'POST', `/data/${ORDER}/batch`, { operation: 'update', records: ids.map((id) => ({ id, data: { status: 'confirmed' } })) }),
      updateMany: (ids) => send(rep, 'POST', `/data/${ORDER}/updateMany`, { records: ids.map((id) => ({ id, data: { status: 'confirmed' } })) }),
    };
    for (const [door, confirm] of Object.entries(doors)) {
      const { acc, c } = await agreement(1_000);
      const [product] = await verify.seed('crm_product', [{ name: `Whole widget ${++k}`, list_price: 400, is_active: true }]);
      const ids: string[] = [];
      for (let i = 0; i < 3; i++) {
        const id = await draftOrder({ crm_account: acc, crm_contract: c });
        await verify.seed(LINE, [{ crm_sales_order: id, crm_product: product!.id, quantity: 1, unit_price: 400 }]);
        ids.push(id);
      }
      await confirm(ids);
      const statuses = [];
      for (const id of ids) statuses.push((await row(ORDER, id))!.status);
      expect({ door, statuses }).toEqual({ door, statuses: ['confirmed', 'confirmed', 'in_approval'] });
    }
  }, 120_000);
});

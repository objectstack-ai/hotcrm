// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import { ExpressionEngine } from '@objectstack/formula';
import type { VerifyStack } from '@objectstack/verify';
import stack from './helpers/composed-stack';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * The order's lifecycle actions (#2716).
 *
 * Before them, an order moved only through Edit and the Status dropdown, and
 * users looking for a Confirm button found none. Now every move of
 * `sales_order_status_progression` has a button, offered only where the move
 * leaves from (`src/sales/actions/sales_order.actions.ts`), and Status itself
 * is `uiReadonly`: the buttons are a person's only console way to move it.
 *
 * What is pinned:
 *
 *  - the OFFER per status: Draft offers Confirm and Cancel, Confirmed offers
 *    Complete, Cancel and Back to Draft, Completed and Cancelled offer none;
 *  - the MACHINE AGREES: every status an action is offered on, read off its
 *    `visible` by evaluating it, is a status its patch is a declared move
 *    from, and every declared move has an action (Back to Draft covers
 *    `confirmed → draft`, maintainer ruling A on #2716). The machine is read
 *    off the object, so a change to either side that the other does not
 *    follow turns this red;
 *  - Status is READ-ONLY BY HAND: `uiReadonly` (objectstack#36806) keeps it
 *    off the form, the record path, the highlight chip, grid inline edit and
 *    the Order Board drag, and it is not `readonly`, which would strip the
 *    actions', the API's and an import's writes too;
 *  - the offer follows the GRANT: a persona whose sets read orders but may not
 *    edit them is offered none, by the effective permissions the server
 *    publishes;
 *  - the WRITE is the caller's, through the action door the console posts to:
 *    a rep confirms and completes an order, cancels another; a move the
 *    machine refuses by then answers the machine's own refusal, not a silent
 *    success; Back to Draft reopens a confirmed order's lines; and the API
 *    still moves the status under the same machine, since `uiReadonly` binds
 *    the console only.
 */

type Rec = Record<string, any>;

const ACTIONS = ['confirm_sales_order', 'submit_sales_order_approval', 'complete_sales_order', 'cancel_sales_order', 'back_to_draft_sales_order'] as const;
const STATUSES = ['draft', 'in_approval', 'confirmed', 'completed', 'cancelled'] as const;
/**
 * Confirm Order is one of two actions by whether the order needs approval
 * (hotcrm#3090): an order with no contract is submitted (`submit_sales_order_approval`),
 * one under a contract is confirmed. The two shapes beside the status.
 */
const SHAPES: Rec[] = [{}, { crm_contract: 'c1' }];
/** The approval's own moves (`sales_order_approval`): no button makes them. */
const FLOW_MOVES = ['in_approval→confirmed', 'in_approval→draft'];

const actions: Rec[] = (stack as Rec).actions ?? [];
const actionNamed = (name: string): Rec => {
  const a = actions.find((x) => x.name === name);
  if (!a) throw new Error(`no ${name} action registered`);
  return a;
};
const order: Rec = ((stack as Rec).objects as Rec[]).find((o) => o.name === 'crm_sales_order')!;
const rule: Rec = (order.validations as Rec[]).find((v) => v.name === 'sales_order_status_progression')!;
const machine: Record<string, string[]> = rule.transitions;

/**
 * Evaluate an action's `visible` the way the console does. The default map is
 * an editor's as a session publishes it: read beside edit, since
 * `current_user.can(object, 'edit')` answers edit only together with read.
 */
const offered = (name: string, record: Rec, permissions: Rec = { crm_sales_order: { allowRead: true, allowEdit: true } }): boolean => {
  const result = ExpressionEngine.evaluate<boolean>(actionNamed(name).visible, {
    user: { id: 'u1', positions: [] }, record, permissions: permissions as never,
  });
  expect(result.ok, `${name}.visible did not evaluate: ${JSON.stringify(result)}`).toBe(true);
  return (result as Rec).value === true;
};
const fromStatuses = (name: string): string[] => STATUSES.filter((status) => SHAPES.some((shape) => offered(name, { status, ...shape })));

describe('each status offers the moves it can make', () => {
  it.each([
    ['draft', ['submit_sales_order_approval', 'cancel_sales_order']],
    ['in_approval', []],
    ['confirmed', ['complete_sales_order', 'cancel_sales_order', 'back_to_draft_sales_order']],
    ['completed', []],
    ['cancelled', []],
  ] as const)('%s offers %j', (status, expected) => {
    expect(ACTIONS.filter((name) => offered(name, { status }))).toEqual(expected);
  });

  it.each(ACTIONS)('%s is withheld before the record has loaded', (name) => {
    expect(offered(name, {})).toBe(false);
  });
});

describe('each action is a declared step of the order machine', () => {
  it.each(ACTIONS)('%s is a declarative update of the status alone, offered only where its move is declared', (name) => {
    const action = actionNamed(name);
    expect(action.operation).toBe('update');
    expect(Object.keys(action.patch)).toEqual(['status']);
    const to = action.patch.status as string;
    for (const status of fromStatuses(name)) expect(machine[status], `${name}: ${status} → ${to} is not a declared move`).toContain(to);
  });

  it('every declared move has its action', () => {
    const covered = new Set(ACTIONS.flatMap((name) => fromStatuses(name).map((from) => `${from}→${actionNamed(name).patch.status}`)));
    const declared = Object.entries(machine).flatMap(([from, tos]) => tos.map((to) => `${from}→${to}`));
    // Status is read-only by hand, so a move with no button is a move no
    // person can make at the console; the approval's own two are the flow's.
    expect(declared.filter((move) => !covered.has(move) && !FLOW_MOVES.includes(move))).toEqual([]);
  });

  it('Status is read-only by hand, not read-only to every writer', () => {
    const status: Rec = (order.fields as Rec).status;
    // The console's editing surfaces — the form, the record path, the
    // highlight chip, grid inline edit, the Order Board drag — read this key.
    expect(status.uiReadonly).toBe(true);
    // `readonly` would strip the actions' own writes, the API's and an
    // import's (measured on 18.6.0, hotcrm#2716 round 1).
    expect(status.readonly ?? false).toBe(false);
    expect(status.readonlyWhen).toBeUndefined();
  });

  it.each(ACTIONS)('%s asks first and names the order when it succeeds', (name) => {
    const action = actionNamed(name);
    // Cancel Order asks for its reason (hotcrm#3278), and the dialog of an
    // action with params carries its text in `description`.
    if (name === 'cancel_sales_order') expect(action.params).toEqual([expect.objectContaining({ field: 'cancel_reason', required: true })]);
    expect(String((action.params ? action.description : action.confirmText) ?? '').length, `${name} asks nothing first`).toBeGreaterThan(0);
    const message = action.successMessage;
    expect(String(message?.source ?? message)).toContain('{{ record.name }}');
  });
});

let verify: VerifyStack;
let rep: Person;
let otherRep: Person;
let accountant: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@order-lifecycle.test', {
    name: 'Life Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  otherRep = await signUpPerson(verify, 'other@order-lifecycle.test', {
    name: 'Other Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  accountant = await signUpPerson(verify, 'ar@order-lifecycle.test', {
    name: 'Life Accountant', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
}, 180_000);

const permissionsOf = async (p: Person): Promise<Rec> => {
  const res = await verify.apiAs(p.token, 'GET', '/auth/me/permissions');
  expect(res.status, await res.clone().text()).toBe(200);
  const body: Rec = await res.json();
  return (body.data ?? body).objects;
};

describe('the offer follows the grant to edit an order', () => {
  it('is made to a rep, on the statuses each step leaves from', async () => {
    const permissions = await permissionsOf(rep);
    expect(offered('confirm_sales_order', { status: 'draft', crm_contract: 'c1' }, permissions)).toBe(true);
    expect(offered('submit_sales_order_approval', { status: 'draft' }, permissions)).toBe(true);
    expect(offered('complete_sales_order', { status: 'confirmed' }, permissions)).toBe(true);
    expect(offered('cancel_sales_order', { status: 'confirmed' }, permissions)).toBe(true);
    expect(offered('back_to_draft_sales_order', { status: 'confirmed' }, permissions)).toBe(true);
  });

  it('is withheld from an AR accountant, who reads every order and edits none', async () => {
    const permissions = await permissionsOf(accountant);
    for (const name of ACTIONS) {
      for (const status of STATUSES) {
        for (const shape of SHAPES) expect(offered(name, { status, ...shape }, permissions), `${name} on ${status}`).toBe(false);
      }
    }
  });
});

const stored = async (id: string): Promise<Rec> => (await verify.rows('crm_sales_order', { id }))[0]!;
const run = (name: string, id: string, who: Person = rep): Promise<unknown> =>
  verify.actions.run('crm_sales_order', name, {
    as: who.token, recordId: id, params: name === 'cancel_sales_order' ? { cancel_reason: 'Cancelled in test.' } : {},
  });
const refusal = (p: Promise<unknown>): Promise<Rec | null> => p.then(() => null, (e: Rec) => e);

/**
 * A draft order on an account the rep owns, created as the form creates it.
 * It carries an Approved Amount above anything these cases price it at, as an
 * order approved before and sent back to Draft does, so Confirm Order
 * confirms it directly: these cases are about the moves, and the approval an
 * order with no contract needs otherwise is `sales-order-approval.test.ts`'s
 * subject (hotcrm#3090).
 */
const draftOrder = async (): Promise<Rec> => {
  const [account] = await verify.seed('crm_account', [{ name: `Life Order Co ${++k}`, owner_id: rep.id }]);
  const res = await verify.apiAs(rep.token, 'POST', '/data/crm_sales_order', { name: `Life Order ${k}`, crm_account: account!.id });
  const body: Rec = await res.json();
  expect(res.status, JSON.stringify(body)).toBe(201);
  const id = String(body.id ?? body.record?.id);
  await systemUpdate(verify, 'crm_sales_order', { id, approved_amount: 1_000_000 });
  return stored(id);
};

describe('the write is the caller’s', () => {
  it('confirms a draft order, then completes it, one step per action', async () => {
    const o = await draftOrder();
    expect(o.status).toBe('draft');
    await run('confirm_sales_order', o.id);
    expect((await stored(o.id)).status).toBe('confirmed');
    await run('complete_sales_order', o.id);
    expect((await stored(o.id)).status).toBe('completed');
  }, 60_000);

  it('cancels a draft order, and a confirmed one', async () => {
    const draft = await draftOrder();
    await run('cancel_sales_order', draft.id);
    expect((await stored(draft.id)).status).toBe('cancelled');

    const confirmed = await draftOrder();
    await run('confirm_sales_order', confirmed.id);
    await run('cancel_sales_order', confirmed.id);
    expect((await stored(confirmed.id)).status).toBe('cancelled');
  }, 60_000);

  it('answers a move the machine refuses with the machine’s message, and moves nothing', async () => {
    // The button is not drawn here, but the status can change under an open
    // page (another person cancelled the order a moment ago): the click then
    // reaches a status its move does not leave from.
    // Re-setting the status an order already holds is no move at all, so the
    // pairs below are the real ones: a final status left for another.
    const cancelled = await draftOrder();
    await run('cancel_sales_order', cancelled.id);
    const completed = await draftOrder();
    await run('confirm_sales_order', completed.id);
    await run('complete_sales_order', completed.id);
    for (const [name, o, status] of [
      ['confirm_sales_order', cancelled, 'cancelled'],
      ['complete_sales_order', cancelled, 'cancelled'],
      ['cancel_sales_order', completed, 'completed'],
    ] as const) {
      const err = await refusal(run(name, o.id));
      expect(err, `${name} on a ${status} order answered success`).toBeTruthy();
      expect([err!.code, err!.status], name).toEqual(['VALIDATION_FAILED', 400]);
      expect(JSON.stringify(err!.details ?? err!.message), name).toContain(rule.message);
      expect((await stored(o.id)).status, name).toBe(status);
    }
  }, 60_000);

  it('sends a confirmed order back to Draft, which reopens its lines', async () => {
    const o = await draftOrder();
    const line = await verify.apiAs(rep.token, 'POST', '/data/crm_sales_order_line', {
      crm_sales_order: o.id, product_title: 'Back Line', quantity: 1, unit_price: 100,
    });
    expect(line.status, await line.clone().text()).toBe(201);
    const lineBody: Rec = await line.json();
    const lineId = lineBody.id ?? lineBody.record?.id;
    await run('confirm_sales_order', o.id);
    const locked = await verify.apiAs(rep.token, 'PATCH', `/data/crm_sales_order_line/${lineId}`, { quantity: 2 });
    expect(locked.status, 'a confirmed order\'s line changed').toBe(409);

    await run('back_to_draft_sales_order', o.id);
    expect((await stored(o.id)).status).toBe('draft');
    const reopened = await verify.apiAs(rep.token, 'PATCH', `/data/crm_sales_order_line/${lineId}`, { quantity: 2 });
    expect(reopened.status, await reopened.clone().text()).toBe(200);
    expect((await stored(o.id)).subtotal).toBe(200);
  }, 60_000);

  // The console's create dialog leaves a `uiReadonly` field out of its
  // payload; the server fills it from `defaultValue`, which the spec asks of a
  // required `uiReadonly` field. Only the declaration is asserted: a POST
  // without Status lands Draft through the option's `default: true` as well,
  // so a POST case passes without `defaultValue` and proves nothing about it
  // (hotcrm#2960).
  it('declares Draft as Status\'s defaultValue, which a console create, leaving Status out, lands on', () => {
    expect((order.fields as Rec).status.defaultValue).toBe('draft');
    expect((order.fields as Rec).status.uiReadonly).toBe(true);
  });

  it('moves nothing for a rep who may not edit the order', async () => {
    const o = await draftOrder();
    const err = await refusal(run('confirm_sales_order', o.id, otherRep));
    expect(err, 'another rep moved an order they cannot edit').toBeTruthy();
    expect([err!.code, err!.status]).toEqual(['RECORD_NOT_FOUND', 404]);
    expect((await stored(o.id)).status).toBe('draft');
  }, 60_000);

  it('the API still moves the status, judged by the same machine', async () => {
    const o = await draftOrder();
    const patch = (status: string) => verify.apiAs(rep.token, 'PATCH', `/data/crm_sales_order/${o.id}`, { status });
    expect((await patch('confirmed')).status).toBe(200);
    // Confirmed → Draft, Back to Draft's move, through the API.
    expect((await patch('draft')).status).toBe(200);
    const jump = await patch('completed');
    const body: Rec = await jump.json();
    expect([jump.status, body.code]).toEqual([400, 'VALIDATION_FAILED']);
    expect(JSON.stringify(body)).toContain(rule.message);
    expect((await stored(o.id)).status).toBe('draft');
  }, 60_000);
});

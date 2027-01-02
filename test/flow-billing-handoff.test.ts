// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, predicateUpdate, flowRuns, today, committedFile, saveProbeFlow, deleteProbeFlow, approveContract, type Person } from './helpers/verify-stack';
import { BillingHandoffClosedWonFlow } from '../src/sales/flows/billing-handoff-closed-won.flow';
import { BillingHandoffContractActivatedFlow } from '../src/sales/flows/billing-handoff-contract-activated.flow';
import { Contract } from '../src/sales/objects/contract.object';
import {
  BILLING_HANDOFF_EVENT,
  BILLING_HANDOFF_PAYLOAD_VERSION,
} from '../src/sales/flows/_billing-endpoint';

type Rec = Record<string, any>;

/** What an administrator enters in Studio on each flow; the package ships neither (hotcrm#3116). */
let ADDRESS: string;
const SECRET = 'entered-by-the-administrator';

/**
 * ═══ Billing hand-off: one delivery per transition, never per edit (#600) ══
 *
 * HotCRM's revenue scope ends at the signed contract. The hand-off to whatever
 * bills the customer is two outbound events, and the card's acceptance is
 * exactly two claims about them:
 *
 *   1. closing a deal won / activating a contract **enqueues a delivery, with
 *      retry semantics**;
 *   2. it enqueues **one**, not one per subsequent save.
 *
 * These run on the shipped app booted by `@objectstack/verify`: a rep's real
 * save fires the bound `record_change` flow, the platform's builtin `http`
 * executor takes its durable branch, and the messaging service writes the
 * delivery into its outbox, `sys_http_delivery` — the row its dispatcher
 * drains with retry / backoff / dead-letter. What is asserted is that row:
 * that the save REACHES the outbox, once, with the right payload. Retry,
 * backoff, dead-letter and HMAC live inside the platform package
 * (`nextRetryDelayMs`, `HttpDispatcher`, `sendOnce`'s
 * `X-Objectstack-Signature`) and are its tests to run, not this app's.
 *
 * The package ships with no address, so the first cases run it untouched and
 * the rest after an administrator has entered one (`enterAddress`), through the
 * door Studio's Customize uses.
 *
 * One seam is not the platform's, and it is named here: the RECEIVER, a
 * server on this machine that answers every request `503` — it is down, which
 * is the case a durable delivery exists for.
 *
 * ## Reverse verification, predicted before it was run
 *
 * The load-bearing term is `previous.stage != "closed_won"`. Predicted: remove
 * it and the "later edit" case flips from zero deliveries to one — a DUPLICATE
 * hand-off, i.e. the billing system is told to bill the same deal twice. That
 * direction is asserted in-test (`the transition term is what makes it once`)
 * rather than described, because it is the whole reason this flow is a flow and
 * not a declared `sys_webhook` subscription, which can only match object +
 * action and would fire on every edit.
 */

let verify: VerifyStack;
let rep: Person;
let manager: Person;
let products: Rec[];
let k = 0;
let receiver: Server;
/** Every request the receiver got. */
const sent: { body: string; signature: unknown }[] = [];
afterAll(() => new Promise((resolve) => receiver.close(resolve)));
beforeAll(async () => {
  // The platform sends only to public hosts, or to targets its operator names.
  vi.stubEnv('OS_EGRESS_ALLOWED_TARGETS', '127.0.0.1');
  receiver = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; }).on('end', () => {
      sent.push({ body, signature: req.headers['x-objectstack-signature'] });
      res.writeHead(503).end();
    });
  });
  await new Promise<void>((resolve) => receiver.listen(0, '127.0.0.1', resolve));
  ADDRESS = `http://127.0.0.1:${(receiver.address() as AddressInfo).port}/hotcrm/events`;
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@flow-billing-handoff.test', {
    name: 'Billing Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  // A contract is drafted and activated by a sales manager: `sales_rep` may read
  // `crm_contract` but not create or edit it.
  manager = await signUpPerson(verify, 'manager@flow-billing-handoff.test', {
    name: 'Billing Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  products = await verify.seed('crm_product', [
    { name: 'Platform subscription', product_code: 'BH-SUB', list_price: 20000, is_active: true },
    { name: 'Onboarding', product_code: 'BH-ONB', list_price: 88000, is_active: true },
  ]);
}, 120_000);

const as = (who: Person) => ({ as: who.token });

const CUSTOM = 'app.objectstack.hotcrm.custom';

/**
 * What Studio's Customize saves: the served flow with the address in its
 * `billingEndpoint` variable and, when given, the secret on its `http` step, as
 * a declared override in the package's customization pair (ADR-0146). Waits
 * until the automation engine runs the saved definition.
 */
async function enterAddress(name: string, address: string, secret?: string): Promise<void> {
  const admin = await verify.signIn();
  const ensured = await verify.apiAs(admin, 'POST', '/packages/app.objectstack.hotcrm/ensure-customization', {});
  expect(ensured.ok, await ensured.clone().text()).toBe(true);
  const { item } = await (await verify.apiAs(admin, 'GET', `/meta/flow/${name}`)).json() as Rec;
  const flow = Object.fromEntries(Object.entries(item as Rec).filter(([key]) => !key.startsWith('_'))) as Rec;
  flow.variables.find((v: Rec) => v.name === 'billingEndpoint').defaultValue = address;
  if (secret !== undefined) flow.nodes.find((n: Rec) => n.type === 'http').config.signingSecret = secret;
  flow.overrides = { package: 'app.objectstack.hotcrm', basedOn: '7.0.0' };
  const res = await verify.apiAs(admin, 'PUT', `/meta/flow/${name}?package=${CUSTOM}`, flow);
  expect(res.status, await res.clone().text()).toBe(200);
  await vi.waitFor(async () => {
    const running = await verify.kernel.getService<Rec>('automation').getFlow(name);
    expect(running?.variables.find((v: Rec) => v.name === 'billingEndpoint')?.defaultValue).toBe(address);
  }, 10_000);
}
const enterBothAddresses = async (): Promise<void> => {
  await enterAddress('billing_handoff_closed_won', ADDRESS, SECRET);
  await enterAddress('billing_handoff_contract_activated', ADDRESS, SECRET);
};

/**
 * The rep's deal, its account and its two line items, as they stand just
 * before the close.
 *
 * The account and the deal are written as the system, owned by the rep: the
 * account carries `annual_revenue`, which `sales_rep` may read but not edit,
 * and the deal is a $250K one whose large-deal approval has already landed
 * (`approval_status: 'approved'`) — a save on a large deal still awaiting one
 * would open an approval and lock it. The line items are the rep's own
 * writes, so their numbering and price fill are the app's.
 */
async function deal(stage = 'negotiation'): Promise<{ account: Rec; opp: Rec; items: Rec[] }> {
  const n = ++k;
  const [account] = await verify.seed('crm_account', [{
    name: `Northwind Traders ${n}`,
    account_number: `ACC-BH-${n}`,
    billing_address: { street: '1 Market St', city: 'Seattle', country: 'US' },
    billing_country: 'US',
    phone: '+1-206-555-0100',
    website: 'https://northwind.example.com',
    // Not in the payload contract — its absence from the delivered body is what
    // proves the account block is authored rather than a whole-row dump.
    annual_revenue: 9_000_000,
    owner_id: rep.id,
  }]);
  const [opp] = await verify.seed('crm_opportunity', [{
    name: `Northwind — Platform Rollout ${n}`, amount: 250000, close_date: '2030-08-31', stage,
    type: 'new_business', approval_status: 'approved', crm_account: account!.id, owner_id: rep.id,
  }]);
  const items = [
    await verify.hooks.run('crm_opportunity_line_item', 'insert', {
      crm_opportunity: opp!.id, crm_product: products[0]!.id, description: 'Platform subscription',
      quantity: 10, unit_price: 18000, discount: 10,
    }, as(rep)),
    await verify.hooks.run('crm_opportunity_line_item', 'insert', {
      crm_opportunity: opp!.id, crm_product: products[1]!.id, description: 'Onboarding',
      quantity: 1, unit_price: 88000, discount: 0,
    }, as(rep)),
  ];
  return { account: account!, opp: opp!, items };
}

/** Three more lines on the deal, whose ids sort against their numbers (#3129). Free, so the approved amount still covers the deal. */
const moreLines = (oppId: string) => verify.seed('crm_opportunity_line_item', [3, 4, 5].map((line_number) => ({
  id: `${9 - line_number}LINEORDER${String(k).padStart(6, '0')}`, crm_opportunity: oppId, crm_product: products[0]!.id,
  quantity: 1, unit_price: 0, line_number,
})));

/** The rep closes the deal won — the transition the hand-off is bound to. */
const closeWon = (oppId: string) =>
  verify.hooks.run('crm_opportunity', 'update', { id: oppId, stage: 'closed_won', win_reason: 'better_price' }, as(rep));

/** Every delivery in the outbox whose payload is about `subject` (a deal or a contract id). */
/** The English message of `crm_contract`'s validation `name`, read off the object. */
const ruleMessage = (name: string): string => {
  const rule = ((Contract as Rec).validations as Rec[]).find((v) => v.name === name);
  if (!rule) throw new Error(`crm_contract has no validation ${name}`);
  return String(rule.message);
};

async function deliveriesFor(subject: string): Promise<Rec[]> {
  const rows = await verify.rows('sys_http_delivery', {});
  return rows
    .map((d) => ({ ...d, payload: JSON.parse(String(d.payload_json)) }))
    .filter((d) => d.payload.opportunity?.id === subject || d.payload.contract?.id === subject);
}

describe('billing hand-off — the address an administrator enters (hotcrm#3116)', () => {
  it('as installed there is none: winning a deal and activating a contract queue nothing', async () => {
    const contract = await contractInApproval();
    await activate(contract.id);
    for (const [flow, id] of [['billing_handoff_closed_won', contract.opp.id], ['billing_handoff_contract_activated', contract.id]] as const) {
      const [run] = await flowRuns(verify, flow, id);
      expect(run?.status, `${flow} did not run to its end`).toBe('completed');
    }
    expect(await verify.rows('sys_http_delivery', {})).toEqual([]);
  });

  it('entered, the next won deal is delivered there signed; cleared, the one after is not', async () => {
    await enterAddress('billing_handoff_closed_won', ADDRESS, SECRET);
    const first = (await deal()).opp;
    await closeWon(first.id);
    expect((await deliveriesFor(first.id)).map((d) => d.url)).toEqual([ADDRESS]);
    const request = await vi.waitFor(() => {
      const found = sent.find((r) => r.body.includes(first.id));
      expect(found, 'the dispatcher sent nothing').toBeDefined();
      return found!;
    }, 45_000); // above the dispatcher's own 30 s idle ceiling
    expect(request.signature).toBe(`sha256=${createHmac('sha256', SECRET).update(request.body).digest('hex')}`);
    // The definition is served to every member who may read flows.
    const served = await (await verify.apiAs(await verify.signIn(), 'GET', '/meta/flow/billing_handoff_closed_won')).text();
    expect(served).toContain(ADDRESS);
    expect(served).not.toContain(SECRET);

    // Spaces only read as cleared, not as an address the sender would refuse.
    for (const cleared of ['', '   ']) {
      await enterAddress('billing_handoff_closed_won', cleared);
      const { opp } = await deal();
      await closeWon(opp.id);
      expect(await deliveriesFor(opp.id)).toEqual([]);
      expect((await flowRuns(verify, 'billing_handoff_closed_won', opp.id))[0]?.status).toBe('completed');
    }
  });

  it('a build that sets the two variables ships them as the flows’ own values', async () => {
    vi.stubEnv('HOTCRM_BILLING_ENDPOINT', ` ${ADDRESS} `);
    vi.stubEnv('HOTCRM_BILLING_SIGNING_SECRET', SECRET);
    vi.resetModules();
    try {
      const built = [
        (await import('../src/sales/flows/billing-handoff-closed-won.flow')).BillingHandoffClosedWonFlow,
        (await import('../src/sales/flows/billing-handoff-contract-activated.flow')).BillingHandoffContractActivatedFlow,
      ] as Rec[];
      for (const flow of built) {
        expect(flow.variables.find((v: Rec) => v.name === 'billingEndpoint').defaultValue).toBe(ADDRESS);
        expect(flow.nodes.find((n: Rec) => n.type === 'http').config.signingSecret).toBe(SECRET);
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('billing hand-off — closed-won (#600)', () => {
  beforeAll(enterBothAddresses);

  it('enqueues exactly one DURABLE delivery on the transition into closed_won', async () => {
    const { opp } = await deal();
    await closeWon(opp.id);

    const deliveries = await deliveriesFor(opp.id);
    expect(deliveries).toHaveLength(1);
    const d = deliveries[0]!;
    // `source: 'flow'` is the executor's own durable-branch marker — it is set
    // only inside `messaging.enqueueHttp`, so seeing it here IS the proof that
    // the run took the outbox path rather than the inline-fetch fallback.
    expect(d.source).toBe('flow');
    expect(d.url).toBe(ADDRESS);
    expect(d.method).toBe('POST');
    // `flow:<nodeId>` — the delivery's `X-Objectstack-Event` header downstream.
    expect(d.label).toBe('flow:send_closed_won_handoff');
  });

  it('the payload carries the deal, its account and its line items', async () => {
    const { account, opp, items } = await deal();
    // A second deal of the same account with a line item of its own.
    // Selected-set proof: if the filter ever widened to every line item, the
    // payload would silently over-bill this customer.
    const [other] = await verify.seed('crm_opportunity', [{
      name: `Someone else’s deal ${k}`, amount: 1, close_date: '2030-08-31', stage: 'negotiation',
      type: 'new_business', crm_account: account.id, owner_id: rep.id,
    }]);
    await verify.hooks.run('crm_opportunity_line_item', 'insert', {
      crm_opportunity: other!.id, crm_product: products[0]!.id, description: 'Someone else’s deal',
      quantity: 1, unit_price: 1, discount: 0,
    }, as(rep));
    await closeWon(opp.id);

    const [d] = await deliveriesFor(opp.id);
    const body = d!.payload;
    expect(body.event).toBe(BILLING_HANDOFF_EVENT.opportunityClosedWon);
    expect(body.version).toBe(BILLING_HANDOFF_PAYLOAD_VERSION);
    expect(typeof body.occurred_at).toBe('string');

    const [closed] = await verify.rows('crm_opportunity', { id: opp.id });
    expect(body.opportunity).toEqual({
      id: opp.id,
      name: opp.name,
      // A whole-string single token resolves to the VALUE, so the amount stays
      // a number instead of arriving stringified.
      amount: 250000,
      // The close date the deal carries once it is won (the app stamps it on
      // the transition).
      close_date: closed!.close_date,
      stage: 'closed_won',
      type: 'new_business',
      account_id: account.id,
      owner_id: rep.id,
    });

    // Authored block, not a row dump: `annual_revenue` is on the account and
    // must NOT appear.
    expect(body.account).toEqual({
      id: account.id,
      name: account.name,
      account_number: account.account_number,
      billing_address: { street: '1 Market St', city: 'Seattle', country: 'US' },
      billing_country: 'US',
      phone: '+1-206-555-0100',
      website: 'https://northwind.example.com',
    });
    expect(body.account).not.toHaveProperty('annual_revenue');
    // No company here. A seller is no part of this event (hotcrm#3068).
    expect(body.owning_company).toBeNull();
    expect(body).not.toHaveProperty('seller_company');

    // An ARRAY, not a stringified one — `get_record`'s `limit > 1` is what makes
    // the node `find` instead of `findOne`.
    // The SET is the claim here; the order is a case of its own, below.
    expect(Array.isArray(body.line_items)).toBe(true);
    expect(body.line_items.map((r: Rec) => r.id).sort()).toEqual(items.map((r) => r.id).sort());
    expect(body.line_items.find((r: Rec) => r.id === items[0]!.id))
      .toMatchObject({ quantity: 10, unit_price: 18000, total_price: 162000 });
  });

  it('the line items go out in the deal\'s line order (#3129)', async () => {
    const { opp } = await deal();
    await moreLines(opp.id);
    await closeWon(opp.id);
    const [d] = await deliveriesFor(opp.id);
    expect(d!.payload.line_items.map((r: Rec) => r.line_number)).toEqual([1, 2, 3, 4, 5]);
  });

  it('does NOT fire on a later edit of an already-won deal', async () => {
    const { opp } = await deal();
    await closeWon(opp.id);
    // The rep tweaks the description months after the close. Same current
    // stage on both sides — no transition.
    await verify.hooks.run('crm_opportunity', 'update', { id: opp.id, description: 'PO received' }, as(rep));
    expect(await deliveriesFor(opp.id), 'only the close itself').toHaveLength(1);
  });

  it('does NOT fire when the stage moves between two non-won values', async () => {
    const { opp } = await deal('proposal');
    await verify.hooks.run('crm_opportunity', 'update', { id: opp.id, stage: 'negotiation' }, as(rep));
    expect(await deliveriesFor(opp.id)).toHaveLength(0);
  });

  it('does NOT fire on a bulk update of an already-won deal', async () => {
    // A predicate update — one payload for every matched row, the shape of a
    // mass edit or the platform's own seed-ownership claim. One hand-off per
    // row of a bulk update is the failure the transition term prevents: the
    // engine binds each matched row's pre-image as `previous`, so a bulk edit
    // of a deal that is already won is not a transition and must not re-bill.
    const { opp } = await deal();
    await closeWon(opp.id);
    await predicateUpdate(verify, 'crm_opportunity', { description: 'Bulk note' }, { name: opp.name }, rep.token);
    expect(await deliveriesFor(opp.id), 'only the close itself').toHaveLength(1);
  });

  it('the transition term is what makes it once — remove it and the same edit re-bills', async () => {
    // REVERSE VERIFICATION, direction predicted first: with `previous.stage`
    // dropped, the condition degenerates to "is currently won", and the
    // description tweak above — which enqueued nothing — enqueues a SECOND
    // hand-off for a deal already handed off. That is the duplicate-order shape,
    // and it is also precisely what a declared `sys_webhook` on
    // `crm_opportunity` + `update` would do, since that surface can express
    // object and action and nothing else.
    //
    // The variant is registered beside the shipped flow through the platform's
    // own flow-authoring door (`PUT /meta/flow` into the test probe package, as the admin; `POST /automation` until 19.0.0-next.5) and removed
    // again through the same door (`DELETE /meta/flow/:name`; `DELETE /automation/:name` until 19.0.0-next.5), so the rep's save fires both.
    const { opp } = await deal();
    await closeWon(opp.id);
    expect(await deliveriesFor(opp.id)).toHaveLength(1);

    const admin = await verify.signIn();
    const valueEquality = structuredClone(BillingHandoffClosedWonFlow) as any;
    valueEquality.name = 'billing_handoff_closed_won_value_equality';
    valueEquality.nodes[0].config.condition = {
      dialect: 'cel',
      source: 'has(record.stage) && record.stage == "closed_won"',
    };
    valueEquality.variables.find((v: Rec) => v.name === 'billingEndpoint').defaultValue = ADDRESS;
    const registered = await saveProbeFlow(verify, admin, valueEquality);
    expect(registered.status, await registered.clone().text()).toBe(200);
    try {
      await verify.hooks.run('crm_opportunity', 'update', { id: opp.id, description: 'PO received' }, as(rep));
    } finally {
      const removed = await deleteProbeFlow(verify, admin, valueEquality.name);
      expect(removed.status).toBe(200);
    }
    expect(await deliveriesFor(opp.id), 'the edit re-billed a deal already handed off').toHaveLength(2);
    // Own budget (hotcrm#2943): the first probe save of the file installs the throwaway package, and the /meta save door is heavier than the retired POST /automation; on 19.0.0-next.5 this case took 2.0-2.3 s (1.3-1.6 s on next.3 through POST /automation) locally, at risk of 5 s on a loaded CI shard.
  }, 15_000);
});

/** The rep's deal, won, with a contract drafted on it by the manager and approved (Pending Signature). */
async function contractInApproval(opts: { withDeal?: boolean; billingFrequency?: string | null } = {}): Promise<Rec> {
  const { account, opp } = await deal();
  if (opts.withDeal !== false) await closeWon(opp.id);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Cara', last_name: `Signer ${k}`, email: `cara${k}@flow-billing-handoff.test`,
    crm_account: account.id, owner_id: rep.id,
  }]);
  const contract = await verify.hooks.run('crm_contract', 'insert', {
    crm_account: account.id,
    crm_contact: contact!.id,
    ...(opts.withDeal === false ? {} : { crm_opportunity: opp.id }),
    status: 'draft',
    contract_type: 'subscription',
    start_date: '2026-09-01',
    end_date: '2027-08-31',
    name: 'Fixture Contract', contract_term_months: 12,
    contract_value: 250000,
    // `null` leaves it out: a contract has no default frequency (hotcrm#2947).
    ...(opts.billingFrequency === null ? {} : { billing_frequency: opts.billingFrequency ?? 'monthly' }),
    payment_terms: 'net_30',
    auto_renewal: true,
  }, as(manager));
  // Approved: Pending Signature, as `contract_approval` leaves it (#3086).
  // Put on the driver, so no approval request opens and no lock is left: the
  // approval itself is `contract-approval.test.ts`'s subject. A contract with
  // no frequency could not be submitted any more
  // (`in_approval_needs_billing_frequency`); the driver stores one as an
  // earlier contract may be stored.
  await approveContract(verify, contract.id);
  // Activated requires the signed copy (#2317). It is filed at the DRIVER, past
  // the hooks: the upload's own Signed Date fill (`contract_signed_copy_date`)
  // would otherwise date the contract here, and the cases below pin the date
  // the ACTIVATING write stamps (#2325).
  const ql = verify.kernel.getService<Rec>('objectql');
  await ql.getDriverForObject('crm_contract').update('crm_contract', contract.id, { signed_copy: await committedFile(verify, manager.id) });
  return { ...contract, account, opp };
}

const activate = (contractId: string) =>
  verify.hooks.run('crm_contract', 'update', { id: contractId, status: 'activated', signed_date: '2026-08-31' }, as(manager));

describe('billing hand-off — contract activation (#600)', () => {
  beforeAll(enterBothAddresses);

  it('enqueues one delivery on the transition into `activated`', async () => {
    const contract = await contractInApproval();
    await activate(contract.id);

    const deliveries = await deliveriesFor(contract.id);
    expect(deliveries).toHaveLength(1);
    const d = deliveries[0]!;
    expect(d.source).toBe('flow');
    expect(d.url).toBe(ADDRESS);
    expect(d.label).toBe('flow:send_contract_activated_handoff');
    // The flow that sent it, by its run history on the engine.
    const [run] = await flowRuns(verify, 'billing_handoff_contract_activated', contract.id);
    expect(run?.status, 'billing_handoff_contract_activated left no completed run for the contract').toBe('completed');

    const body = d.payload;
    expect(body.event).toBe(BILLING_HANDOFF_EVENT.contractActivated);
    // The two fields #600 names as having no consumer today. This is the
    // consumer: they are what the billing system needs to raise the schedule
    // HotCRM deliberately does not model.
    expect(body.contract).toMatchObject({
      id: contract.id,
      contract_number: contract.contract_number,
      status: 'activated',
      contract_value: 250000,
      billing_frequency: 'monthly',
      payment_terms: 'net_30',
      account_id: contract.account.id,
      opportunity_id: contract.opp.id,
    });
    expect(body.account).toMatchObject({ id: contract.account.id, name: contract.account.name });
    const items = await verify.rows('crm_opportunity_line_item', { crm_opportunity: contract.opp.id });
    expect(body.line_items.map((r: Rec) => r.id).sort()).toEqual(items.map((r) => r.id).sort());
    expect(body.line_items).toHaveLength(2);
  });

  it('the originating deal\'s line items go out in its line order (#3129)', async () => {
    const contract = await contractInApproval();
    await moreLines(contract.opp.id);
    await activate(contract.id);
    const [d] = await deliveriesFor(contract.id);
    expect(d!.payload.line_items.map((r: Rec) => r.line_number)).toEqual([1, 2, 3, 4, 5]);
  });

  it('`activated`, not `active` — the value the card named does not exist', async () => {
    // `crm_contract.status` options are draft / in_approval / pending_signature /
    // activated / expired / terminated. A flow written against `active` would be inert
    // forever — and the real engine does not even let a contract carry it: the
    // save is refused before any flow could see it.
    const contract = await contractInApproval();
    // Since #3086 a person's status write that is no button's move is refused
    // first, by `contract_approval_status`.
    await expect(
      verify.hooks.run('crm_contract', 'update', { id: contract.id, status: 'active' }, as(manager)),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(await deliveriesFor(contract.id)).toHaveLength(0);
  });

  it('still hands off a contract with no originating deal, with an empty item list', async () => {
    // `crm_opportunity` is OPTIONAL on a contract, and a filter token that
    // resolves to nothing makes `get_record` REFUSE the step (an absent
    // condition widens a query, it does not narrow it) — which would take the
    // whole run, and the hand-off, down with it. The guarded edge skips the
    // read; the declared `defaultValue: []` is what keeps `line_items` present
    // in the body, so a receiver can tell "no items" from "key missing".
    const direct = await contractInApproval({ withDeal: false });
    await activate(direct.id);

    const deliveries = await deliveriesFor(direct.id);
    expect(deliveries).toHaveLength(1);
    const body = deliveries[0]!.payload;
    expect(body.line_items).toEqual([]);
    expect(body.contract.id).toBe(direct.id);
    expect([body.owning_company, body.seller_company], 'no company here').toEqual([null, null]);
  });

  it('refuses to activate a contract with no frequency chosen, so the hand-off is never sent `billing_frequency: null` (hotcrm#2966)', async () => {
    // A contract has no default Billing Frequency since hotcrm#2947. The save
    // that activates one without it is refused (`activated_needs_billing_frequency`),
    // so no hand-off is sent; once a frequency is chosen, the activation saves
    // and the hand-off carries it.
    const contract = await contractInApproval({ billingFrequency: null });
    expect((await verify.rows('crm_contract', { id: contract.id }))[0]!.billing_frequency ?? null, 'fixture: no frequency').toBeNull();
    const err = await activate(contract.id).then(() => null, (e: Rec) => e);
    expect(err, 'the activation was accepted').toBeTruthy();
    expect(err!.code).toBe('VALIDATION_FAILED');
    expect(String(err!.message)).toContain(ruleMessage('activated_needs_billing_frequency'));
    // The same save over REST: the ADR-0112 envelope, 400 VALIDATION_FAILED.
    const res = await verify.apiAs(manager.token, 'PATCH', `/data/crm_contract/${contract.id}`, { status: 'activated' });
    const body = JSON.stringify(await res.json());
    expect(res.status, body).toBe(400);
    expect(body).toContain('VALIDATION_FAILED');
    expect(body).toContain(ruleMessage('activated_needs_billing_frequency'));
    expect((await verify.rows('crm_contract', { id: contract.id }))[0]!.status).toBe('pending_signature');
    expect(await deliveriesFor(contract.id), 'a refused activation handed off').toHaveLength(0);

    // Pending Signature locks the terms (#3086, `readonlyWhen` drops the write
    // from any caller): the frequency is filled in beneath the engine, as a
    // contract that predates the submission rule is corrected.
    await verify.kernel.getService<Rec>('objectql').getDriverForObject('crm_contract')
      .update('crm_contract', contract.id, { billing_frequency: 'quarterly' });
    await activate(contract.id);
    const deliveries = await deliveriesFor(contract.id);
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]!.payload.contract).toMatchObject({ id: contract.id, billing_frequency: 'quarterly', payment_terms: 'net_30' });
  });

  it('refuses a bulk update (by predicate) that moves a contract with no frequency into Activated (hotcrm#2966)', async () => {
    // A bulk update is judged row by row: ObjectQL reads the prior rows for a
    // script rule and hands each its own `previous` (19.0.0-next.5), so the
    // transition gate holds there too.
    const contract = await contractInApproval({ billingFrequency: null });
    const err = await predicateUpdate(verify, 'crm_contract', { status: 'activated' }, { id: contract.id }, manager.token)
      .then(() => null, (e: Rec) => e);
    expect(err, 'the bulk activation was accepted').toBeTruthy();
    expect(err!.code).toBe('VALIDATION_FAILED');
    expect(String(err!.message)).toContain(ruleMessage('activated_needs_billing_frequency'));
    expect((await verify.rows('crm_contract', { id: contract.id }))[0]!.status).toBe('pending_signature');
    expect(await deliveriesFor(contract.id)).toHaveLength(0);
  });

  it('leaves a contract activated with no frequency before the rule alone: its edits save, it is terminated, nothing is handed off again', async () => {
    // Activated at the driver, past the rule, as a contract activated before
    // hotcrm#2966 is stored.
    const contract = await contractInApproval({ billingFrequency: null });
    const ql = verify.kernel.getService<Rec>('objectql');
    await ql.getDriverForObject('crm_contract').update('crm_contract', contract.id, { status: 'activated', signed_date: '2026-08-31' });
    // Description, as Special Terms lock on activation (hotcrm#3220).
    await verify.hooks.run('crm_contract', 'update', { id: contract.id, description: 'Amended Schedule A' }, as(manager));
    const [edited] = await verify.rows('crm_contract', { id: contract.id });
    expect({ status: edited!.status, description: edited!.description, frequency: edited!.billing_frequency ?? null })
      .toEqual({ status: 'activated', description: 'Amended Schedule A', frequency: null });
    await verify.hooks.run('crm_contract', 'update', { id: contract.id, status: 'terminated', status_change_reason: 'Ended.' }, { as: await verify.signIn() });
    expect((await verify.rows('crm_contract', { id: contract.id }))[0]!.status).toBe('terminated');
    expect(await deliveriesFor(contract.id)).toHaveLength(0);
  });

  it('does NOT fire on a later edit of an already-activated contract', async () => {
    const contract = await contractInApproval();
    await activate(contract.id);
    // Description, as Special Terms lock on activation (hotcrm#3220).
    await verify.hooks.run('crm_contract', 'update', { id: contract.id, description: 'Amended Schedule A' }, as(manager));
    expect((await verify.rows('crm_contract', { id: contract.id }))[0]!.description).toBe('Amended Schedule A');
    expect(await deliveriesFor(contract.id), 'only the activation itself').toHaveLength(1);
  });

  // #2325. The stamp is what lets a manager activate without typing a Signed
  // Date, which is the common path — so the hand-off must carry the stamped
  // date, not the null the activating write was saved with. It does only if the
  // stamp rides on that write (`beforeUpdate`): the flow is bound to the
  // activating write's after-update and reads `signed_date` off that record, so
  // a stamp written by a second, later write reaches the database and never the
  // billing system.
  it('carries the stamped signed_date when the activation types none (#2325)', async () => {
    const contract = await contractInApproval();
    await verify.hooks.run('crm_contract', 'update', { id: contract.id, status: 'activated' }, as(manager));

    const deliveries = await deliveriesFor(contract.id);
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]!.payload.contract.signed_date, 'billing was sent no signature date').toBe(today());
    const [stored] = await verify.rows('crm_contract', { id: contract.id });
    expect(stored!.signed_date, 'the record and the hand-off disagree').toBe(today());
  });

  it('keeps a typed signed_date, in the record and in the hand-off (#2325)', async () => {
    const contract = await contractInApproval();
    await activate(contract.id);

    const [stored] = await verify.rows('crm_contract', { id: contract.id });
    expect(stored!.signed_date).toBe('2026-08-31');
    const deliveries = await deliveriesFor(contract.id);
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]!.payload.contract.signed_date).toBe('2026-08-31');
  });
});

/** Two companies, and what arrives: `test/seller-not-owning-company.test.ts`. */
describe('billing hand-off — an organization of one company (hotcrm#3068)', () => {
  beforeAll(enterBothAddresses);

  it('names that company as the owning company, and no seller', async () => {
    const { tenantId } = await verify.contextFor(rep.token);
    const [company] = await verify.seed('sys_business_unit', [{ name: 'Only Co', kind: 'company', active: true, organization_id: tenantId }]);
    for (const who of [rep, manager]) {
      await verify.seed('sys_business_unit_member', [{ business_unit_id: company!.id, user_id: who.id, is_primary: true }]);
    }
    // Its company profile is not filled in yet.
    const only = { id: company!.id, name: 'Only Co', legal_name: null, tax_id: null };
    const contract = await contractInApproval();
    await activate(contract.id);
    const [won] = await deliveriesFor(contract.opp.id);
    const [activated] = await deliveriesFor(contract.id);
    expect(won!.payload.owning_company).toEqual(only);
    expect(won!.payload).not.toHaveProperty('seller_company');
    expect([activated!.payload.owning_company, activated!.payload.seller_company]).toEqual([only, null]);
  });
});

describe('billing hand-off — the declaration itself (#600)', () => {
  const http = (flow: any, id: string) => flow.nodes.find((n: any) => n.id === id);

  it('both deliveries are durable — this is the whole reliability claim', () => {
    // `durable: true` is what routes the call through `sys_http_delivery`
    // (retry with backoff, dead-letter, admin redeliver). Drop it and the node
    // still "works": it fires an inline fetch and drops the event on the floor
    // when the receiver is down. Nothing else in the repo would go red.
    for (const [flow, id] of [
      [BillingHandoffClosedWonFlow, 'send_closed_won_handoff'],
      [BillingHandoffContractActivatedFlow, 'send_contract_activated_handoff'],
    ] as const) {
      const node = http(flow, id);
      expect(node.config.durable, `${flow.name} must enqueue, not call inline`).toBe(true);
      expect(node.config.method).toBe('POST');
      expect(typeof node.config.timeoutMs).toBe('number');
    }
  });

  it('both line-item reads project the billing fields and bind an array', () => {
    // Asserted as metadata: the projection is the app's declaration of what a
    // receiver is sent. `limit > 1` is load-bearing: at 1 or absent, `get_record` calls `findOne`
    // and `line_items` becomes a single object.
    for (const flow of [BillingHandoffClosedWonFlow, BillingHandoffContractActivatedFlow]) {
      const node = http(flow, 'load_line_items');
      expect(node.config.limit).toBeGreaterThan(1);
      expect(node.config.outputVariable).toBe('billingLineItems');
      expect(node.config.fields).toEqual(
        expect.arrayContaining(['quantity', 'unit_price', 'discount', 'total_price']),
      );
    }
  });

  it('both flows declare `billingLineItems` with an empty default', () => {
    for (const flow of [BillingHandoffClosedWonFlow, BillingHandoffContractActivatedFlow]) {
      const v = (flow.variables ?? []).find((x: any) => x.name === 'billingLineItems') as any;
      expect(v, `${flow.name} must bind billingLineItems`).toBeDefined();
      expect(v.defaultValue).toEqual([]);
    }
  });
});

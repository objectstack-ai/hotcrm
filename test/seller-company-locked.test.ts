// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import {
  EAST, SOUTH, bootSellerSuite, create, finance, group, newContract, newOrder, newQuote, newRequest, ok, printed, ref, rep, row, sellerOf, send,
  siblingOrder, signedCopy, storedAs, verify, type Rec,
} from './helpers/seller-company';
import { approveContract, saveProbeFlow, systemInsert, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * A seller that is locked (hotcrm#3066): a contract past Draft, an invoice
 * request past its submission, an order past Draft, a signed document. No
 * writer changes it, and nothing an attempt sends reaches the signed copy: a
 * person of each kind, the system, a hook's or a flow's own write.
 */

let admin: Person;
beforeAll(async () => {
  await bootSellerSuite('seller-locked.test');
  const token = await verify.signIn();
  admin = { token, id: String((await verify.contextFor(token)).userId) } as Person;
}, 180_000);

const refusal = (body: Rec): unknown => body.error?.code ?? body.code;

/** Save a flow that runs as the system and writes `fields` on the records `filter` finds, and run it. */
const systemFlow = async (name: string, objectName: string, filter: Rec, fields: Rec): Promise<void> => {
  const res = await saveProbeFlow(verify, admin.token, {
    name, label: 'Probe', type: 'autolaunched', status: 'active', runAs: 'system',
    nodes: [
      { id: 'start', type: 'start', label: 'Start' },
      { id: 'write', type: 'update_record', label: 'Write', config: { objectName, filter, fields } },
      { id: 'end', type: 'end', label: 'End' },
    ],
    edges: [{ id: 'e1', source: 'start', target: 'write' }, { id: 'e2', source: 'write', target: 'end' }],
  } as never);
  expect(res.status, await res.clone().text()).toBe(200);
  const run = await verify.kernel.getService<Rec>('automation').execute(name, { params: {} }) as Rec;
  expect(run.success, JSON.stringify(run)).toBe(true);
};

describe('a contract past Draft', () => {
  it('waiting for its signature: a change is refused as of its other terms, beside the signed copy too', async () => {
    for (const who of [rep, admin]) {
      const id = await newContract();
      await approveContract(verify, id);
      for (const doc of [{}, { signed_copy: await signedCopy(who) }]) {
        const res = await send(who, 'PATCH', `crm_contract/${id}`, { ...doc, seller_company: group.south.id });
        expect([res.status, refusal(res.body)], JSON.stringify(res.body)).toEqual([409, 'RECORD_LOCKED']);
      }
      expect(await row('crm_contract', id)).toMatchObject({ status: 'pending_signature', seller_company: group.east.id });
      // The stored seller sent back with the signed copy is no change.
      await ok(who, 'PATCH', `crm_contract/${id}`, { signed_copy: await signedCopy(who), seller_company: group.east.id });
      expect(await row('crm_contract', id)).toMatchObject({ status: 'activated', seller_signed_name: EAST.name, seller_signed_tax_id: EAST.tax });
    }
  });

  it('⛔ another seller sent with the signed copy by the system signs nothing: the name is the seller\'s that is stored', async () => {
    const id = await newContract();
    await approveContract(verify, id);
    await systemUpdate(verify, 'crm_contract', { id, signed_copy: await signedCopy(), seller_company: group.south.id });
    const stored = await row('crm_contract', id);
    expect(ref(stored.seller_company)).toBe(group.east.id);
    expect(stored).toMatchObject({ status: 'activated', seller_signed_name: EAST.name, seller_signed_tax_id: EAST.tax });
  });

  it('activated: neither an administrator nor the system changes the seller or the signed copy', async () => {
    const id = await newContract();
    await approveContract(verify, id);
    await ok(rep, 'PATCH', `crm_contract/${id}`, { signed_copy: await signedCopy() });
    await send(admin, 'PATCH', `crm_contract/${id}`, { seller_company: group.south.id });
    // The top unit too: it is dropped with the write, not refused as a choice.
    for (const seller_company of [group.south.id, group.top.id]) await systemUpdate(verify, 'crm_contract', { id, seller_company });
    expect(await sellerOf('crm_contract', id)).toBe(group.east.id);
    expect(await printed(rep, 'crm_contract', id)).toEqual(EAST);
  });

  // The behaviour as it stands (hotcrm#3220): the seller's own `readonlyWhen`
  // is its lock on an Activated or Expired contract, so a person's change of it
  // is dropped and the save answers 200, while the twelve terms and signing
  // facts of `contract_form_and_change` are refused with 409 by name. Whether
  // the seller joins that list is the maintainer's open question; if it does,
  // this pin turns into a 409 case. An administrator: a sales rep may not
  // edit a contract past Draft at all.
  it.each(['activated', 'expired'])('%s: an administrator\'s change of the seller is dropped, not refused', async (status) => {
    const id = await newContract();
    await approveContract(verify, id);
    await ok(rep, 'PATCH', `crm_contract/${id}`, { signed_copy: await signedCopy() });
    if (status === 'expired') await storedAs('crm_contract', id, { status: 'expired' });
    await ok(admin, 'PATCH', `crm_contract/${id}`, { seller_company: group.south.id });
    expect(await row('crm_contract', id)).toMatchObject({ status });
    expect(await sellerOf('crm_contract', id)).toBe(group.east.id);
    expect(await printed(rep, 'crm_contract', id)).toEqual(EAST);
  });

  it('the save that submits a Draft may name its seller, and the approver reads that one', async () => {
    const id = await newContract();
    await ok(rep, 'PATCH', `crm_contract/${id}`, { status: 'in_approval', seller_company: group.south.id });
    expect(await row('crm_contract', id)).toMatchObject({ status: 'in_approval', seller_company: group.south.id });
    // In Approval the approval holds the whole record.
    expect((await send(rep, 'PATCH', `crm_contract/${id}`, { seller_company: group.east.id })).status).toBeGreaterThanOrEqual(400);
    expect(await sellerOf('crm_contract', id)).toBe(group.south.id);
  });
});

describe('a contract signed before it had a seller field', () => {
  const old = async (): Promise<string> => {
    const id = await newContract();
    await storedAs('crm_contract', id, { status: 'activated', seller_company: null });
    return id;
  };

  it('is not filled by a later save, and an administrator may name who sold it, once', async () => {
    const id = await old();
    await ok(admin, 'PATCH', `crm_contract/${id}`, { description: 'Filed.' });
    expect(await sellerOf('crm_contract', id)).toBeNull();
    await ok(admin, 'PATCH', `crm_contract/${id}`, { seller_company: group.south.id });
    expect(await printed(rep, 'crm_contract', id)).toEqual(SOUTH);
    await send(admin, 'PATCH', `crm_contract/${id}`, { seller_company: group.east.id });
    expect(await sellerOf('crm_contract', id)).toBe(group.south.id);
  });

  it('with a copy of who signed it, none is added', async () => {
    const id = await old();
    await storedAs('crm_contract', id, { seller_signed_name: '海辰集团' });
    await ok(admin, 'PATCH', `crm_contract/${id}`, { seller_company: group.south.id });
    expect(await sellerOf('crm_contract', id)).toBeNull();
    expect(await printed(rep, 'crm_contract', id)).toEqual({ name: '海辰集团', tax: null });
  });
});

describe('an invoice request past its submission', () => {
  const submitted = async (seller: unknown = group.south.id): Promise<{ id: string; other: string; order: string }> => {
    const order = await newOrder({ seller_company: group.south.id, subtotal: 100_000 });
    const other = await siblingOrder(order, { subtotal: 100_000 });
    for (const sold of [order, other]) await storedAs('crm_sales_order', sold, { status: 'confirmed' });
    const id = await newRequest({ crm_sales_order: order });
    await create(rep, 'crm_invoice_request_line', { crm_invoice_request: id, item_name: 'Licence', quantity: 1, unit_price: 1_130, tax_rate: 13 });
    await storedAs('crm_invoice_request', id, { status: 'to_invoice', seller_company: seller });
    return { id, other, order };
  };

  it('⛔ an order the platform drops brings no other seller, whoever sends it', async () => {
    const { id, other, order } = await submitted();
    for (const who of [rep, finance, admin]) {
      await send(who, 'PATCH', `crm_invoice_request/${id}`, { crm_sales_order: other });
      await send(who, 'PATCH', `crm_invoice_request/${id}`, { seller_company: group.east.id });
      const stored = await row('crm_invoice_request', id);
      expect([ref(stored.crm_sales_order), ref(stored.seller_company)]).toEqual([order, group.south.id]);
    }
    await systemUpdate(verify, 'crm_invoice_request', { id, crm_sales_order: other, seller_company: group.east.id });
    expect(await sellerOf('crm_invoice_request', id)).toBe(group.south.id);
  });

  it('the save that submits it keeps its order, and so the order\'s seller; a seller named there is taken', async () => {
    const { id, other, order } = await submitted();
    await storedAs('crm_invoice_request', id, { status: 'draft' });
    await ok(rep, 'PATCH', `crm_invoice_request/${id}`, { status: 'in_approval', crm_sales_order: other });
    const stored = await row('crm_invoice_request', id);
    expect([stored.status, ref(stored.crm_sales_order), ref(stored.seller_company)]).toEqual(['in_approval', order, group.south.id]);
    const second = await submitted();
    await storedAs('crm_invoice_request', second.id, { status: 'draft' });
    await ok(rep, 'PATCH', `crm_invoice_request/${second.id}`, { status: 'in_approval', seller_company: group.east.id });
    expect(await sellerOf('crm_invoice_request', second.id)).toBe(group.east.id);
  });

  it('one that has none yet takes its order\'s, not the one a person sends', async () => {
    const { id } = await submitted(null);
    await send(finance, 'PATCH', `crm_invoice_request/${id}`, { seller_company: group.east.id });
    expect(await sellerOf('crm_invoice_request', id)).toBe(group.south.id);
  });
});

describe('an accepted quote', () => {
  it('⛔ keeps its seller beside the signed name, against the system and a flow too', async () => {
    const id = await newQuote();
    // The accepting write may still name the seller, and that one signs.
    await systemUpdate(verify, 'crm_quote', { id, status: 'accepted', signed_copy: await signedCopy(), seller_company: group.south.id });
    expect(await row('crm_quote', id)).toMatchObject({ seller_company: group.south.id, seller_signed_name: SOUTH.name, seller_signed_tax_id: SOUTH.tax });
    await systemUpdate(verify, 'crm_quote', { id, seller_company: group.east.id });
    expect(await sellerOf('crm_quote', id)).toBe(group.south.id);

    await systemFlow('probe_reseller', 'crm_quote', { id }, { seller_company: group.east.id });
    expect(await sellerOf('crm_quote', id)).toBe(group.south.id);
    expect(await printed(rep, 'crm_quote', id)).toEqual(SOUTH);
  });
});

describe('a document of no company, signed by the organization', () => {
  // A quote and a contract of the head office, each signed by the write that signs it.
  const signed = async (object: 'crm_quote' | 'crm_contract'): Promise<string> => {
    const id = object === 'crm_quote' ? await newQuote() : await newContract();
    await storedAs(object, id, { owning_company_id: null, seller_company: null });
    if (object === 'crm_contract') await approveContract(verify, id);
    await systemUpdate(verify, object, { id, signed_copy: await signedCopy(), ...(object === 'crm_quote' ? { status: 'accepted' } : {}) });
    return id;
  };

  it.each(['crm_contract', 'crm_quote'] as const)('⛔ %s: takes no seller, from the system, a flow, one update by filter or an administrator', async (object) => {
    const name = (await verify.rows('sys_organization', { id: group.organizationId }))[0]!.name;
    const id = await signed(object);
    const unsold = async (writer: string): Promise<void> => {
      expect(await row(object, id), writer).toMatchObject({
        status: object === 'crm_quote' ? 'accepted' : 'activated', seller_company: null, seller_signed_name: name, seller_signed_tax_id: null,
      });
    };
    await unsold('signed');
    const seller_company = group.south.id;
    // The top unit too: it is dropped with the write, not refused as a choice.
    for (const unit of [seller_company, group.top.id]) await systemUpdate(verify, object, { id, seller_company: unit });
    await unsold('the system');
    await systemFlow(`probe_unsold_${object}`, object, { id }, { seller_company });
    await unsold('a flow');
    await verify.kernel.getService<Rec>('objectql').update(object, { seller_company }, {
      where: { id: { $in: [id, await signed(object)] } }, multi: true, context: { isSystem: true },
    });
    await unsold('one update by filter');
    await send(admin, 'PATCH', `${object}/${id}`, { seller_company });
    await unsold('an administrator');
    expect(await printed(admin, object, id)).toEqual({ name, tax: null });
  });
});

describe('an order past Draft', () => {
  it('keeps its seller with its amount: a person\'s change is refused, the system\'s is taken', async () => {
    const draft = await newOrder();
    const crm_account = ref((await row('crm_sales_order', draft)).crm_account);
    for (const status of ['in_approval', 'confirmed', 'completed', 'cancelled']) {
      const order = await systemInsert(verify, 'crm_sales_order', {
        name: `Locked ${status}`, crm_account, status: 'draft', owner_id: rep.id, owning_company_id: group.east.id,
      });
      const id = String(order.id);
      await storedAs('crm_sales_order', id, { status });
      for (const who of [rep, admin]) {
        const res = await send(who, 'PATCH', `crm_sales_order/${id}`, { seller_company: group.south.id });
        expect([res.status, refusal(res.body)], JSON.stringify(res.body)).toEqual([409, 'RECORD_LOCKED']);
        expect(JSON.stringify(res.body)).toContain('seller company');
      }
      expect(await sellerOf('crm_sales_order', id)).toBe(group.east.id);
      await systemUpdate(verify, 'crm_sales_order', { id, seller_company: group.south.id });
      expect(await sellerOf('crm_sales_order', id)).toBe(group.south.id);
    }
    await ok(rep, 'PATCH', `crm_sales_order/${draft}`, { seller_company: group.south.id });
    // The seller sent back unchanged, as a form does, is no change.
    await storedAs('crm_sales_order', draft, { status: 'confirmed' });
    await ok(rep, 'PATCH', `crm_sales_order/${draft}`, { seller_company: group.south.id, description: 'Shipped from the south.' });
  });

  it('so does a Draft whose order contract is In Approval', async () => {
    const order = await newOrder();
    const crm_account = ref((await row('crm_sales_order', order)).crm_account);
    const [contact] = await verify.rows('crm_contact', { crm_account });
    const contract = await systemInsert(verify, 'crm_contract', {
      name: 'Order contract', crm_account, crm_contact: contact!.id, billing_frequency: 'monthly', contract_form: 'order', crm_sales_order: order,
      contract_type: 'subscription', contract_value: 1_000, start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12, owner_id: rep.id,
    });
    await storedAs('crm_sales_order', order, { crm_contract: contract.id });
    await storedAs('crm_contract', String(contract.id), { status: 'in_approval' });
    const res = await send(rep, 'PATCH', `crm_sales_order/${order}`, { seller_company: group.south.id });
    expect([res.status, refusal(res.body)], JSON.stringify(res.body)).toEqual([409, 'RECORD_LOCKED']);
  });
});

describe('an import that updates records', () => {
  const imported = async (object: string, id: string, doc: Rec): Promise<Rec> => {
    const res = await verify.apiAs(admin.token, 'POST', `/data/${object}/import`, {
      format: 'json', writeMode: 'update', matchFields: ['id'], rows: [{ id, ...doc }],
    });
    const body = (await res.json()) as Rec;
    expect(res.status, JSON.stringify(body)).toBe(200);
    return (body.results as Rec[])[0]!;
  };

  it('changes an open seller and none that is locked', async () => {
    const open = await newOrder();
    expect(await imported('crm_sales_order', open, { seller_company: group.south.id })).toMatchObject({ ok: true });
    expect(await sellerOf('crm_sales_order', open)).toBe(group.south.id);

    await storedAs('crm_sales_order', open, { status: 'confirmed' });
    const contract = await newContract();
    await approveContract(verify, contract);
    // An order's amount is held against an import as its seller is.
    expect(await imported('crm_sales_order', open, { subtotal: 99 })).toMatchObject({ ok: false });
    for (const [object, id] of [['crm_sales_order', open], ['crm_contract', contract]] as const) {
      const before = await sellerOf(object, id);
      const other = before === group.south.id ? group.east.id : group.south.id;
      expect(await imported(object, id, { seller_company: other }), object).toMatchObject({ ok: false });
      expect(await sellerOf(object, id), object).toBe(before);
    }

    // A signed document and a submitted request drop the change instead.
    await ok(rep, 'PATCH', `crm_contract/${contract}`, { signed_copy: await signedCopy() });
    await imported('crm_contract', contract, { seller_company: group.south.id });
    expect(await printed(rep, 'crm_contract', contract)).toEqual(EAST);
    expect(await sellerOf('crm_contract', contract)).toBe(group.east.id);
    const request = await newRequest({ crm_sales_order: open });
    await storedAs('crm_invoice_request', request, { status: 'to_invoice' });
    await imported('crm_invoice_request', request, { seller_company: group.east.id });
    expect(await sellerOf('crm_invoice_request', request)).toBe(group.south.id);
  });
});

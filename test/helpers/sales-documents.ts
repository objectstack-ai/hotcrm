// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { VerifyStack } from '@objectstack/verify';
import type { Person } from './verify-stack';

/**
 * Quotes, orders and contracts for the suites of hotcrm#3069 part C
 * (`test/3069-*.test.ts`), written by the system under one account, and what a
 * person is answered for them over REST.
 */

export type Rec = Record<string, any>;
/** The three sales documents, in an order that deletes none that another names. */
export const DOCUMENTS = ['crm_quote', 'crm_sales_order', 'crm_contract'] as const;
export type SalesDocument = (typeof DOCUMENTS)[number];
export type DocumentSet = Record<SalesDocument, string>;

/** What a form sends to create each document, with no owner named. */
export const typed = (object: SalesDocument, account: string, contact: string, name = 'Typed'): Rec => ({
  crm_quote: { name, crm_account: account, status: 'draft', expiration_date: '2030-01-01' },
  crm_sales_order: { name, crm_account: account, crm_contact: contact, order_date: '2026-12-01', subtotal: 100 },
  crm_contract: {
    name, crm_account: account, crm_contact: contact, contract_type: 'subscription', contract_value: 12_000,
    start_date: '2026-01-01', end_date: '2029-12-31', contract_term_months: 48,
  },
})[object];

export function salesDocuments(stack: () => VerifyStack) {
  let n = 0;
  const one = async (object: string, doc: Rec): Promise<string> => String((await stack().seed(object, [doc]))[0]!.id);
  const row = async (object: string, id: string): Promise<Rec | undefined> => (await stack().rows(object, { id }))[0] as Rec | undefined;
  const send = async (who: Person | string, method: string, path: string, body?: Rec): Promise<{ status: number; body: Rec }> => {
    const res = await stack().apiAs(typeof who === 'string' ? who : who.token, method, path, body);
    const text = await res.text();
    return { status: res.status, body: text ? (JSON.parse(text) as Rec) : {} };
  };
  /** A prospect of no territory: no sharing rule matches it. */
  const account = (owner?: Person): Promise<string> =>
    one('crm_account', { name: `Customer ${++n}`, type: 'prospect', ...(owner ? { owner_id: owner.id } : {}) });
  const contact = (of: string): Promise<string> =>
    one('crm_contact', { first_name: 'Con', last_name: `Tact ${++n}`, email: `con-${n}@documents.test`, crm_account: of });
  const document = async (object: SalesDocument, of: string, owner?: Person, extra: Rec = {}): Promise<string> =>
    one(object, { ...typed(object, of, await contact(of), `Document ${++n}`), ...(owner ? { owner_id: owner.id } : {}), ...extra });
  const documents = async (of: string, owner?: Person): Promise<DocumentSet> => {
    const made = {} as DocumentSet;
    for (const object of DOCUMENTS) made[object] = await document(object, of, owner);
    return made;
  };
  /** Past the approval and the guards: the state is the premise, not the subject. */
  const force = async (object: string, id: string, values: Rec): Promise<void> => {
    await (stack().kernel.getService<Rec>('objectql').getDriverForObject(object) as Rec).update(object, id, values);
  };
  /** (R)ead, (E)dit, (T)ransfer, (D)elete: what `who` may do with a record. */
  const letters = async (who: Person, object: string, id: string, verbs = 'RETD', edit: Rec = { name: 'Edited' }): Promise<string> => {
    let got = '';
    for (const verb of verbs) {
      const [method, body] = ({ R: ['GET'], E: ['PATCH', edit], T: ['PATCH', { owner_id: who.id }], D: ['DELETE'] } as Record<string, [string, Rec?]>)[verb]!;
      got += (await send(who, method, `/data/${object}/${id}`, body)).status < 300 ? verb : '-';
    }
    return got;
  };
  /** The same for each of the three documents. */
  const reach = async (who: Person, set: DocumentSet, verbs = 'RETD'): Promise<string[]> => {
    const got = [];
    for (const object of DOCUMENTS) got.push(await letters(who, object, set[object], verbs));
    return got;
  };
  const share = (object: string, id: string, by: Person | string, to: Person, accessLevel: 'read' | 'edit') =>
    send(by, 'POST', `/data/${object}/${id}/shares`, { recipientType: 'user', recipientId: to.id, accessLevel });
  const owners = async (set: DocumentSet): Promise<unknown[]> => {
    const got = [];
    for (const object of DOCUMENTS) got.push((await row(object, set[object]))?.owner_id ?? null);
    return got;
  };
  return { one, row, send, account, contact, document, documents, force, letters, reach, share, owners };
}

// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { guarded } from '../../sales/flows/_guarded-iteration';
type Flow = Automation.Flow;
type FlowNode = Flow['nodes'][number];

/**
 * An order's plan steps, invoice requests, invoices and payments follow its
 * owner (hotcrm#3069, the maintainer's ruling of 2026-12-29: 「谁的订单谁看」).
 *
 * `../objects/_owner-from-source.ts` gives a row the owner of its order, else
 * of its contract, else of the customer, when the row is saved. This file is
 * the other half: the document itself gets a new owner, by Change Owner on it
 * or by any other write. Three flows, one per document, each moving only the rows that
 * document decides for:
 *
 * - **the order**: every row that names it;
 * - **the contract**: the rows that name it and no order. A row of an order
 *   under the contract is the order's;
 * - **the customer**: the invoices and payments that name neither. A plan step
 *   and an invoice request always name one.
 *
 * Why it is shaped this way:
 *
 * - Flows, not hooks: the order, the contract and the customer are the app
 *   package's objects, and a module may not hook another package's object
 *   (ADR-0130 R4; `./sales-order-contract-fill.flow.ts` is the same shape).
 * - `runAs: 'system'` (AGENTS.md rule 9): a sales manager who hands an order
 *   over may not edit invoices, and the move is this app's rule, not their
 *   edit. It writes one column, on rows found by the document inside its
 *   organization (rule 10). It runs after the new owner of the document is
 *   saved, so nothing about an invoice can refuse the hand-over.
 * - One statement per object (`multi: true`), however many rows there are: 500
 *   invoices are one write. A stored row that breaks a rule of today refuses
 *   any update, and would hold back every other row of the statement with it;
 *   so a refused statement is done again row by row, and only the refused rows
 *   keep their owner. The run history names them. A statement of more than the
 *   platform's 10,000 rows is refused too, and then the first 10,000 move.
 *   The person who hands over waits for it, and row by row is slow: with 600
 *   invoices and 600 payments, seconds become over ten.
 * - The document is read back, so of two changes in a row the later one wins.
 *   A document that LOSES its owner moves nothing: its rows keep their last
 *   owner until it gets a new one. A row that names an order nobody owns took
 *   its owner from the contract or the customer when it was saved, and does not
 *   follow those: it names the order, and the two filters below leave it out.
 * - The company of a row stays: an update never moves it.
 */
const OBJECTS = {
  crm_billing_milestone: { key: 'steps', label: 'Payment Plans' },
  crm_invoice_request: { key: 'requests', label: 'Invoice Requests' },
  crm_invoice: { key: 'invoices', label: 'Invoices' },
  crm_payment: { key: 'payments', label: 'Payments' },
} as const;
type FollowerObject = keyof typeof OBJECTS;

const follow = (opts: {
  name: string;
  label: string;
  description: string;
  /** The document whose owner changed. */
  document: string;
  documentLabel: string;
  /** The rows it decides for, by the documents they name. */
  rows: Record<string, unknown>;
  objects: FollowerObject[];
}): Flow => {
  const moves = opts.objects.map((object): FlowNode => {
    const { key, label } = OBJECTS[object];
    // The organization pin (rule 10): the document's own organization.
    const filter = { ...opts.rows, organization_id: cel`record.organization_id` };
    // ⛔ One column. Anything else written here would be written with the
    // elevated context.
    const fields = { owner_id: cel`vars.storedDocument.owner_id` };
    return {
      id: `guard_${key}`,
      type: 'try_catch',
      label: `${label} Follow`,
      config: {
        try: {
          nodes: [{ id: `move_${key}`, type: 'update_record', label: `Move ${label}`, config: { objectName: object, filter, multi: true, fields } }],
        },
        catch: {
          nodes: [
            { id: `find_${key}`, type: 'get_record', label: `Find the ${label}`, config: { objectName: object, filter, fields: ['id'], limit: 10_000, outputVariable: 'followerRows' } },
            {
              id: `loop_${key}`,
              type: 'loop',
              label: `For Each of the ${label}`,
              config: {
                collection: cel`vars.followerRows`,
                iteratorVariable: 'followerRow',
                body: guarded(`${key}_row`, {
                  nodes: [{ id: `move_${key}_row`, type: 'update_record', label: 'Move One', config: { objectName: object, filter: { id: cel`followerRow.id` }, fields } }],
                }),
              },
            },
          ],
          edges: [{ id: `f_${key}`, source: `find_${key}`, target: `loop_${key}`, type: 'default' }],
        },
      },
    };
  });
  const HAS_OWNER = P`has(vars.storedDocument) && vars.storedDocument != null && has(vars.storedDocument.owner_id) && vars.storedDocument.owner_id != null && vars.storedDocument.owner_id != ""`;
  const NO_OWNER = P`!has(vars.storedDocument) || vars.storedDocument == null || !has(vars.storedDocument.owner_id) || vars.storedDocument.owner_id == null || vars.storedDocument.owner_id == ""`;
  const chain = [...moves.map((n) => n.id), 'end'];
  return {
    name: opts.name,
    label: opts.label,
    description: opts.description,
    type: 'record_change',
    status: 'active',
    // Elevated on purpose (see the header): the person who changes the owner
    // may not edit invoices or payments. The one write is `owner_id`, on rows
    // found by the document inside its organization.
    runAs: 'system',
    variables: [],
    nodes: [
      {
        id: 'start',
        type: 'start',
        label: `Start (the ${opts.documentLabel} got a new owner)`,
        config: {
          objectName: opts.document,
          triggerType: 'record-after-update',
          condition: P`has(record.owner_id) && record.owner_id != null && record.owner_id != "" && (!has(previous.owner_id) || previous.owner_id == null || string(previous.owner_id) != string(record.owner_id))`,
        },
      },
      {
        id: 'get_document',
        type: 'get_record',
        label: `Read the ${opts.documentLabel} Back`,
        config: {
          objectName: opts.document,
          filter: { id: cel`record.id`, organization_id: cel`record.organization_id` },
          fields: ['id', 'owner_id'],
          outputVariable: 'storedDocument',
        },
      },
      ...moves,
      { id: 'end', type: 'end', label: 'End' },
    ],
    edges: [
      { id: 'e1', source: 'start', target: 'get_document', type: 'default' },
      { id: 'e2', source: 'get_document', target: chain[0]!, type: 'conditional', label: 'Has an owner', condition: HAS_OWNER },
      { id: 'e3', source: 'get_document', target: 'end', type: 'conditional', label: 'Lost it again', condition: NO_OWNER },
      ...chain.slice(1).map((target, i) => ({ id: `m${i + 1}`, source: chain[i]!, target, type: 'default' as const })),
    ],
  };
};

export const SalesOrderOwnerFollowFlow: Flow = follow({
  name: 'sales_order_owner_follow',
  label: 'Update Owner from Order',
  description: "When an order gets a new owner, its payment plans, invoice requests, invoices and payments get the same owner.",
  document: 'crm_sales_order',
  documentLabel: 'Order',
  rows: { crm_sales_order: cel`record.id` },
  objects: ['crm_billing_milestone', 'crm_invoice_request', 'crm_invoice', 'crm_payment'],
});

export const ContractOwnerFollowFlow: Flow = follow({
  name: 'contract_owner_follow',
  label: 'Update Owner from Contract',
  description: "When a contract gets a new owner, the payment plans, invoice requests, invoices and payments that name it and no order get the same owner. Those of an order under the contract stay with the order's owner.",
  document: 'crm_contract',
  documentLabel: 'Contract',
  rows: { crm_contract: cel`record.id`, crm_sales_order: null },
  objects: ['crm_billing_milestone', 'crm_invoice_request', 'crm_invoice', 'crm_payment'],
});

export const AccountOwnerFollowFlow: Flow = follow({
  name: 'account_owner_follow',
  label: 'Update Owner from Account',
  description: 'When an account gets a new owner, its invoices and payments that name neither an order nor a contract get the same owner.',
  document: 'crm_account',
  documentLabel: 'Account',
  rows: { crm_account: cel`record.id`, crm_sales_order: null, crm_contract: null },
  objects: ['crm_invoice', 'crm_payment'],
});

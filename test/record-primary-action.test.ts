// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { ExpressionEngine } from '@objectstack/formula';
import stack, { type AnyRec } from './helpers/composed-stack';

/**
 * One primary action per object, the rest in ⋯ (#2720 item 3).
 *
 * Every object that places actions on its record page declares
 * `actionLayout.record` (`@objectstack/spec` 19): `pinned` names the record
 * header's button, and every action it does not name is drawn in the header's
 * ⋯ menu. Before this the header drew the first few placed actions as buttons
 * in declaration order, so a deal carried Generate Quote, Log a Call and Log a
 * Meeting side by side, and a case three buttons.
 *
 * What is pinned:
 *
 *  - WHICH action is each object's button, as one table, so a change to it is
 *    a decision someone makes here, and an object that starts placing actions
 *    on its record page without choosing one turns this red;
 *  - ONE AT A TIME: where the button depends on the record's status (a quote,
 *    an order, an expense report), `pinned` names the step out of each status,
 *    and no status offers two of them. Each action's own `visible` is
 *    evaluated over every option of the object's status, for a reader holding
 *    every grant, so a predicate that starts to overlap another turns this red;
 *  - the LISTED EXCEPTIONS, written down here and beside their declarations:
 *    Helpful and Not Helpful (`src/service/objects/knowledge_article.object.ts`)
 *    answer one question, and both stay buttons so neither answer is one click
 *    further away than the other; a large deal's Submit for Approval beside
 *    Generate Quote (`src/sales/objects/opportunity.object.ts`, hotcrm#3206),
 *    because a draft quote may be made while the deal waits.
 */

const objects = (stack.objects ?? []) as AnyRec[];
const actions = ((stack as AnyRec).actions ?? []) as AnyRec[];

/** Each object's record-scope arrangement, as declared. */
const PRIMARY: Record<string, AnyRec> = {
  crm_account: { pinned: ['log_call'] },
  crm_contact: { pinned: ['send_email'] },
  crm_contract: { pinned: ['submit_contract_approval', 'print_contract'] },
  crm_contract_change: { pinned: [], more: ['void_contract_change'] },
  crm_lead: { pinned: ['convert_lead'], more: ['qualify_lead', 'schedule_followup'] },
  // Submit for Approval first: the deal's next step once it reaches the large-deal line (hotcrm#3206).
  crm_opportunity: { pinned: ['submit_opportunity_approval', 'generate_quote'] },
  crm_sales_order: { pinned: ['confirm_sales_order', 'submit_sales_order_approval', 'complete_sales_order'] },
  crm_task: { pinned: ['complete_task'] },
  crm_case: { pinned: ['close_case'] },
  crm_knowledge_article: { pinned: ['mark_article_helpful', 'mark_article_not_helpful'] },
  crm_price_book: { pinned: ['add_price_book_products'] },
  crm_quote: { pinned: ['submit_quote_for_review', 'mark_quote_presented', 'accept_quote'] },
  crm_campaign: { pinned: ['enroll_leads'] },
  crm_campaign_member: { pinned: ['mark_responded'] },
  crm_expense: { pinned: ['submit_for_reimbursement'] },
  crm_expense_report: { pinned: ['submit_expense_report', 'mark_expense_report_paid'] },
  crm_expense_request: { pinned: ['submit_expense_request'] },
  crm_timesheet: { pinned: ['submit_timesheet'] },
  crm_project: { pinned: ['prepare_billing'] },
  crm_billing_milestone: { pinned: ['record_payment'] },
  crm_invoice_request: { pinned: ['submit_invoice_request', 'register_invoice'] },
  crm_invoice: { pinned: ['request_red_reversal', 'register_red_reversal'], more: ['void_invoice'] },
};

/** The objects allowed more than one button at once, and why (see the header). */
const TWO_BUTTONS: Record<string, string> = {
  crm_knowledge_article: 'Helpful and Not Helpful answer one question',
  // hotcrm#3206: Submit for Approval shows only on a large deal not yet
  // approved for its Amount; Generate Quote stays beside it, because a draft
  // quote may be made while the deal waits (its review waits for the approval).
  crm_opportunity: 'Submit for Approval shows only while a large deal waits for it; a draft quote may still be made',
};

/** An action the record page draws: placed at `record` or `record_page`. */
const onRecordPage = (a: AnyRec): boolean =>
  (a.locations ?? []).some((l: string) => l === 'record' || l === 'record_page');

const actionOf = (objectName: string, name: string): AnyRec => {
  const found = actions.find((a) => a.objectName === objectName && a.name === name);
  if (!found) throw new Error(`no ${objectName}.${name} action registered`);
  return found;
};

/** Every grant on every object: the predicate's record half is what is under test. */
const ALL_GRANTS = Object.fromEntries(objects.map((o) => [o.name, {
  allowRead: true, allowCreate: true, allowEdit: true, allowDelete: true,
}]));
const READER = { id: 'u1', positions: ['crm_finance_controller'] };

const offered = (action: AnyRec, status: string, extra: AnyRec = {}): boolean => {
  const result = ExpressionEngine.evaluate<boolean>(action.visible, {
    user: READER, record: { status, owner_id: READER.id, requested_by: READER.id, ...extra }, permissions: ALL_GRANTS as never,
  });
  expect(result.ok, `${action.name}.visible did not evaluate: ${JSON.stringify(result)}`).toBe(true);
  return (result as AnyRec).value === true;
};

describe('each object declares its record header button', () => {
  it('the declared arrangements are exactly the table, over every object whose record page places actions', () => {
    const declared = Object.fromEntries(objects
      .filter((o) => o.actionLayout?.record || actions.some((a) => a.objectName === o.name && onRecordPage(a)))
      .map((o) => [o.name, o.actionLayout?.record ?? null]));
    expect(declared).toEqual(PRIMARY);
  });

  it.each(Object.entries(PRIMARY))('%s: every name it arranges is its own action, drawn on its record page', (objectName, arm) => {
    for (const name of [...arm.pinned, ...(arm.more ?? [])]) {
      expect(onRecordPage(actionOf(objectName, name)), `${objectName}.${name} is not on the record page`).toBe(true);
    }
  });

  it('only the listed exception pins more than one button without a status to tell them apart', () => {
    const multi = Object.entries(PRIMARY).filter(([, arm]) => arm.pinned.length > 1).map(([name]) => name);
    const unexplained = multi.filter((name) => !TWO_BUTTONS[name]
      && !(objects.find((o) => o.name === name)?.fields?.status?.options));
    expect(unexplained).toEqual([]);
  });
});

/** The record shapes, beside the status, that pick a header button (hotcrm#3090). */
const SHAPES: Record<string, AnyRec[]> = {
  crm_sales_order: [{}, { crm_contract: 'c1' }, { approved_amount: 100, total_price: 90 }, { approved_amount: 100, total_price: 120 }],
};

describe('where the button follows the status, the header shows one at a time', () => {
  const chains = Object.entries(PRIMARY).filter(([name, arm]) => arm.pinned.length > 1 && !TWO_BUTTONS[name]);

  it('the status-driven buttons are the contract, the quote, the order, the expense report, the invoice request and the invoice', () => {
    expect(chains.map(([name]) => name).sort()).toEqual(['crm_contract', 'crm_expense_report', 'crm_invoice', 'crm_invoice_request', 'crm_quote', 'crm_sales_order']);
  });

  it.each(chains)('%s: no status offers two of its pinned actions, and each is offered on some status', (objectName, arm) => {
    const statuses = ((objects.find((o) => o.name === objectName)!.fields.status.options) as AnyRec[]).map((o) => String(o.value));
    const pinned = (arm.pinned as string[]).map((name) => actionOf(objectName, name));
    // Beside the status, one more fact picks the button on an order: whether
    // it names a contract (Confirm Order submits an order with none for
    // approval, hotcrm#3090). Every shape is judged on every status.
    const shapes: AnyRec[] = SHAPES[objectName] ?? [{}];
    for (const status of statuses) {
      for (const shape of shapes) {
        const shown = pinned.filter((a) => offered(a, status, shape)).map((a) => a.name);
        expect(shown.length, `${objectName} status ${status} ${JSON.stringify(shape)} offers ${shown.join(', ')}`).toBeLessThanOrEqual(1);
      }
    }
    for (const a of pinned) {
      expect(statuses.some((status) => shapes.some((shape) => offered(a, status, shape))), `${objectName}.${a.name} is offered on no status`).toBe(true);
    }
  });
});

/**
 * The contract's header by status (hotcrm#3198): the next step is the button,
 * and Print Contract is a button only once the contract is approved. On Draft
 * and In Approval the same print is `print_contract_in_menu`, in ⋯, because
 * `pinned` names actions, not statuses (`src/sales/actions/contract.actions.ts`).
 * Every record-page action of the contract is judged on every status, for a
 * reader holding every grant; the platform's own entries (Edit, Delete, the
 * approval's Recall) are not authored here and are not listed.
 */
describe('the contract header pins its next step by status (hotcrm#3198)', () => {
  const HEADER: Record<string, { button: string[]; more: string[] }> = {
    draft: { button: ['submit_contract_approval'], more: ['print_contract_in_menu', 'terminate_contract'] },
    in_approval: { button: [], more: ['print_contract_in_menu'] },
    pending_signature: { button: ['print_contract'], more: ['contract_back_to_draft', 'terminate_contract'] },
    activated: { button: ['print_contract'], more: ['change_contract', 'terminate_contract'] },
    expired: { button: ['print_contract'], more: [] },
    terminated: { button: ['print_contract'], more: [] },
  };
  const contract = objects.find((o) => o.name === 'crm_contract')!;
  const pinned = new Set<string>(contract.actionLayout.record.pinned);
  // The administrator's Set Status reads positions, not the status: it is in
  // ⋯ on every status for an administrator and on none for anyone else.
  const authored = actions.filter((a) => a.objectName === 'crm_contract' && onRecordPage(a) && a.name !== 'set_contract_status');

  it('covers every status of the contract', () => {
    const statuses = (contract.fields.status.options as AnyRec[]).map((o) => String(o.value));
    expect(Object.keys(HEADER).sort()).toEqual(statuses.sort());
  });

  it.each(Object.entries(HEADER))('%s: the button and the ⋯ menu', (status, expected) => {
    // A framework agreement: Change is `change_contract`; an order contract's
    // is `change_order_contract`, the same slot.
    const shown = authored.filter((a) => a.visible === undefined || offered(a, status, { contract_form: 'framework' }));
    expect({
      button: shown.filter((a) => pinned.has(a.name)).map((a) => a.name),
      more: shown.filter((a) => !pinned.has(a.name)).map((a) => a.name),
    }).toEqual(expected);
  });
});

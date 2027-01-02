// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers/repo-root';
import { allHooks } from '../objectstack.composition';
import { CrmFlows as flows } from './helpers/src-roster';

/**
 * Runtime-coverage guard.
 *
 * The gap this closes is the one that let 20 of 24 hooks and 17 of 20 flows
 * ship with no runtime test at all: nothing anywhere failed when a new hook or
 * flow arrived untested. `os validate` proves a hook is WIRED; the
 * metadata-contract suites prove it is SHAPED correctly; only a runtime test
 * proves it BEHAVES.
 *
 * Line coverage cannot enforce this on its own. A flow file is an object
 * literal, so importing it scores 100% whether or not any test ever executes
 * the flow — which is exactly why `vitest.config.ts` scopes v8 coverage to the
 * hook handlers and defers flow coverage to this structural check.
 *
 * The rule: every registered hook name and every registered flow name must
 * appear somewhere in a runtime test file. That is a deliberately low bar —
 * naming a flow is not the same as testing it well — but it is a bar that
 * cannot be cleared by accident, and it makes a new untested hook or flow fail
 * CI on the PR that adds it.
 */

/** Test files that execute real handler/flow code (as opposed to reading metadata). */
const RUNTIME_TEST_FILES = [
  // hotcrm#3069 — `contact_delete_unseen`: work of another company keeps the
  // contact it names, asked as the other company's manager.
  '3069-sales-documents-two-companies.test.ts',
  // hotcrm#3069 — `invoice_number_unique_unseen`, `invoice_source_unseen`,
  // `payment_source_unseen`, `invoice_named_source_open`,
  // `invoice_request_named_source_open` and `invoice_request_billing_reminder`:
  // what another company holds still counts, and is named to nobody.
  '3069-billing-two-companies.test.ts',
  // hotcrm#3069 — `quote_named_account_approval`: an account named in the save
  // that accepts the quote, one the writer reads and one they cannot open.
  '3069-unread-account-approval.test.ts',
  'hooks-runtime.test.ts',
  'hooks-runtime-sales.test.ts',
  'hooks-runtime-service.test.ts',
  'flow-conversion.test.ts',
  'flow-quote.test.ts',
  'flow-followup.test.ts',
  'flow-scheduled.test.ts',
  'flow-record-change.test.ts',
  'flow-case-actions.test.ts',
  'flow-campaign-enrollment.test.ts',
  // #597 — the campaign_member hooks (response lockstep, the opt-out
  // round-trip, and the live metric refresh) run their real handlers here
  // rather than in hooks-runtime-service.test.ts, because the same file also
  // carries the metadata half of the trim they pair with.
  'campaign-member-lifecycle.test.ts',
  // #600 — the two outbound billing hand-off flows, driven through the real
  // engine and the real builtin `http` executor's durable branch.
  'flow-billing-handoff.test.ts',
  // #2751 — the quote discount approval (`quote_discount_approval`), driven
  // through the action door and the approvals door. Named here once the
  // retired print flow's suite, which also named it, left (#2943).
  'quote-discount-approval.test.ts',
  // hotcrm#3206 — the manual Large Deal Approval and the approved deal with a
  // quote moving to Proposal (`opportunity_approved_advance`), driven through
  // the action door and the approvals door.
  'opportunity-manual-approval.test.ts',
  // hotcrm#3207, #3208 — the quote approval by discount against the list
  // price and by the excess over the opportunity's approved amount
  // (`quote_approval_status`), driven through the data door and the approvals door.
  'quote-approval.test.ts',
  // hotcrm#3209 — Print Status and the opportunity's approval reaching it
  // (`quote_print_status_sync`), driven through the data door and the approvals door.
  'quote-print-approval.test.ts',
  // #2558 — an accepted quote's order (`quote_accepted_order`), the switchable
  // contract draft (`quote_accepted_contract_draft`) and the order's Draft
  // Contract (`sales_order_draft_contract` and its system callee), each driven
  // on the booted app.
  'quote-accepted-order.test.ts',
  'quote-accepted-flow-switch.test.ts',
  'sales-order-draft-contract.test.ts',
  // #2435 — a forecast's title follows a rename of its owner: the
  // `forecast_owner_name` hook and the `forecast_owner_rename` flow on the user
  // record, run against the booted app in one file.
  'forecast-owner-title.test.ts',
  // #2317 — filing a contract's signed copy dates the signature
  // (`contract_signed_copy_date`), beside the two signed-copy gates it serves.
  'contract-signed-copy.test.ts',
  // #2980 — the account approval reminder (`account_approval_reminder`): the
  // sweep run on the booted app over back-dated pending, fresh and decided requests.
  'account-approval-reminder.test.ts',
  // hotcrm#2981 — the account-approval gate on the deal steps
  // (`quote_account_approval`, `sales_order_account_approval`,
  // `contract_account_approval`): every door, for
  // a Pending, a Rejected, an Approved and an empty account, on the booted app.
  'account-approval-deal-gate.test.ts',
  // hotcrm#3256 — one accepted quote per opportunity (`quote_one_accepted`):
  // the second acceptance, a Closed Lost deal, and what the rule leaves alone.
  'quote-one-accepted.test.ts',
  // hotcrm#3069 — accepting a quote on a colleague's deal (`quote_on_accepted`),
  // or after a colleague's quote one cannot open (`quote_one_accepted_unseen`).
  '3069-accept-on-unowned-deal.test.ts',
  // #2804 — the contract form and Change (`contract_form_and_change`): the
  // order contract's draft follow, the person locks, both Change actions and
  // the backfill rule, driven on the booted app.
  'contract-form-change.test.ts',
  // hotcrm#2875 — `contract_delete_guard`: a person's delete of an Activated
  // or Expired contract refused, administrators included, beside the statuses
  // still deleted, the system delete and the account's cascade.
  'contract-delete-guard.test.ts',
  // hotcrm#2947 — Record Payment on a payment plan step
  // (`billing_milestone_record_payment`): the offer, the prefill, the payment
  // it records and the permission refusal, driven on the booted app.
  'o2c-record-payment.test.ts',
  // #3056 — Request Invoice on a payment plan step
  // (`billing_milestone_request_invoice`): the offer, the draft request and
  // its line, and the refusals, driven on the booted app.
  'o2c-plan-request-invoice.test.ts',
  // #592 — the activity model's own runtime file: both `crm_event` hooks, the
  // parity check that keeps the duplicated bubble body from drifting, and the
  // readonly-strip regression proof against a real engine.
  'activity-recency.test.ts',
  // #596 — case intake assignment. Same precedent as the line above: a feature
  // whose runtime evidence is one story (the transfer-gate measurement, the
  // assigned and pool-empty paths, the strip-then-assign ordering, and the
  // triage view that makes the no-op visible) gets its own runtime file rather
  // than being scattered across the by-domain ones.
  'case-assignment.test.ts',
  // #601 — the knowledge loop. Same precedent as the two lines above: each of
  // these files carries one feature's runtime evidence together with the
  // metadata half it only makes sense beside. `knowledge-feedback` runs the
  // vote actions under the real sandbox and the recount hook against a real
  // store; `knowledge-deflection` runs the close-case flow through the real
  // automation engine, the normalisation hook, and the shipped deflection
  // measures through the real analytics executor on both drivers.
  'knowledge-feedback.test.ts',
  'knowledge-deflection.test.ts',
  // #2395 — the ownership queues. Same precedent as the lines above: the
  // behaviour under test is what the PLATFORM does with the app's declared
  // queues and assignment rules (routing on insert, the queue's read path, the
  // claim through the transfer gate), so only a boot of the real stack can ask
  // it, and the evidence lives beside the declarations it measures.
  'ownership-queues.test.ts',
  // #1180 — the `do_not_call` guards on `crm_task` and `crm_event`. Same
  // precedent as the feature files above: one field's enforcement is one story,
  // and it is only legible with both halves side by side — the refusals AND the
  // deliberate non-refusals (`log_call`, a completed Call task, a held Call
  // event) that draw the line between preventing a call and hiding one. Both
  // hooks run their SHIPPED lowered bodies through the real QuickJS runner
  // there, not their handlers.
  'do-not-call-enforcement.test.ts',
  // REQ-0009 phases 2–3 (#2318) — a quote prices from its price book:
  // `quote_price_book` (the default book, the refusals), the quote-line price
  // fill reading the book, `product_standard_price` keeping the standard
  // book whole, and the Add Products screen flow, run as the console runs it.
  'quote-price-book.test.ts',
  // hotcrm#3175 — the lines of one save handed to every hook of a new quote
  // line at once, through the REST door with the hooks' shipped bodies, and
  // the hooks that keep each rule for a line changed later.
  'quote-lines-batch.test.ts',
  // REQ-0010 stage 1 (#2555) — the sales order's four hooks (line lock,
  // derived header figures, line fill, line number, subtotal roll-up), run
  // against the booted app beside the model and grants they serve.
  'sales-order.test.ts',
  'flow-price-book-add-products.test.ts',
  // REQ-0007 phase 1a (#2315) — Order to Cash's five hooks and the plan
  // figures they keep beside the summaries, on the booted app.
  'o2c-collection-plan.test.ts',
  'o2c-receivables.test.ts',
  // hotcrm#3069 — a plan step, an invoice request, an invoice and a payment
  // belong to the owner of their order or contract, and follow it.
  'o2c-owner-follows-source.test.ts',
  // hotcrm#2724 — `sales_order_contract_fill`, the order's contract set
  // later and passed to its rows, on the booted app.
  'o2c-order-contract-later.test.ts',
  // hotcrm#2806 — the confirmed order's payment plan step
  // (`sales_order_confirmed_plan_step`) and the lone step following the order's
  // total (`sales_order_amount_plan_step`), on the booted app.
  'o2c-parallel-figures.test.ts',
  // hotcrm#2830 — `invoice_number_unique`, the duplicate issued invoice number
  // refused, run as finance on the booted app.
  'hooks-runtime-o2c.test.ts',
  // hotcrm#3052 — the billing info's Default and Disabled hooks and the
  // invoice's derived kind, run as the rep and finance on the booted app.
  'o2c-billing-info-invoice-medium.test.ts',
  // hotcrm#3054 — the invoice request's billing, status, account-approval
  // and line hooks, and the billing info's refresh of the request's check,
  // run as the rep and finance on the booted app.
  'o2c-invoice-request.test.ts',
  // hotcrm#3086 — the contract approval (`contract_approval`: who approves at
  // each level, rejection and recall) and `contract_approval_status`: the
  // buttons' moves, Set Status, the locked terms and activation on the signed copy.
  'contract-approval.test.ts',
  // hotcrm#3090 — the order approval (`sales_order_approval`: who approves at
  // each level, rejection, recall, changing an approved order) and
  // `sales_order_approval_status`: no confirm without it, a Draft on create.
  'sales-order-approval.test.ts',
  'seller-company.test.ts',
  'seller-company-locked.test.ts',
  // hotcrm#3088 — who is told through the contract approval: the platform's
  // request and outcome notices, `contract_signature_due` and `contract_activated_notice`.
  'contract-approval-notices.test.ts',
  // #3055 — the invoice quota: the submit check, the hold and release, and
  // the Quota Check refreshed by the requests and invoices that move it.
  'o2c-invoice-quota.test.ts',
  // #3057 — the three-level approval (`invoice_request_approval`, skipped
  // levels, rejection and recall) and Register Invoice: the per-rate lines,
  // the cap, and the request's status following its registered invoices.
  'o2c-invoice-approval-register.test.ts',
  // #3060 — who is told (the approval's notices and `invoice_registered_notice`),
  // the account's quota, and who may enter invoices.
  'o2c-invoice-visibility-notify.test.ts',
  // #3059 — whole-invoice red reversal: the request, its three-level
  // approval, Register Red Reversal and the figures that follow.
  'o2c-invoice-red-reversal.test.ts',
  // #3077 — who is told about a red reversal request (the approval's notices
  // and `invoice_reversal_registered_notice`), and the silent recall.
  'o2c-reversal-notices.test.ts',
  // hotcrm#2556 — the expense module's guard and its two approvals, run as
  // the spender, the manager and finance, and with each module disabled.
  // hotcrm#2939, hotcrm#3214 — a deleted billing-run step derives the
  // order's generated step again (`billing_step_derive_remainder`), on the
  // steps an install that billed with Project Delivery still holds.
  'o2c-billing-step-delete.test.ts',
  'expense-module.test.ts',
  // hotcrm#2580 — a report read against its travel request: the amounts on
  // both, and the last paid report closing the request.
  'expense-report-request.test.ts',
  // hotcrm#2578, hotcrm#2581 — the travel request's guards and its approval,
  // run as the traveler and the manager. Listed at hotcrm#2575: until then the
  // approval's names were met only by the expense module's flow roster in
  // `expense-module.test.ts`, a list of names rather than a run.
  'expense-request.test.ts',
  // REQ-0005 — the lead conversion approval gate. Same precedent as the feature
  // files above, and the same reason: the gate is authored on four surfaces
  // (the field default, `convert_lead.visible`, `lead_conversion`'s
  // `decision_approval` edges and the `beforeUpdate` refusal) that have to
  // agree about what OFF means, and the evidence is only legible with all four
  // side by side. `lead_conversion_approval`'s own runtime evidence is its
  // start condition driven through the real engine there.
  'account-approval-gate.test.ts',
  // #2979 — `account_resubmit_approval`: a rejected account resubmitted through
  // the action door, decided by a real manager, and the refused shapes.
  'account-approval-resubmit.test.ts',
  'opportunity-account-capability-gate.test.ts',
  'lead-conversion-approval-gate.test.ts',
  // REQ-0006 — the status-change gate: its start condition, both approval
  // branches, the `opportunity_lifecycle` refusal and the user-less run.
  'opportunity-status-change-approval-gate.test.ts',
  // REQ-0006 step 11 — the 立项 gate: its start condition, both approval
  // branches, the `opportunity_lifecycle` refusal, the two-gate interaction
  // matrix and the user-less run.
  'opportunity-qualification-approval-gate.test.ts',
  // #1828 — the `line_number` assigner on both line items. Same precedent: its
  // evidence is an ENGINE fact (a hook-written readonly key survives the
  // non-system strip, a caller-supplied one does not) measured on a real
  // ObjectQL with the strip's own control beside it, plus the lowered body.
  'line-item-line-number.test.ts',
  // #2077 — the closed-deal line freeze: the refusals, the open-deal and
  // system-write controls, and the lowered body.
  'opportunity-line-freeze.test.ts',
  // #2086 — the line items' `product_title`: the line-side writer on both
  // objects (in-process and the lowered body) and `product_title_mirror`, the
  // rename writer on `crm_product`.
  'line-item-product-title.test.ts',
  // #2073 item 3 — `case_close_escalation_task`: both doors that close an
  // escalated case (Close Case and the owner's own edit), for the agent who
  // keeps it and the manager it is handed to, and the tasks the close must
  // leave alone.
  'escalation-task-on-close.test.ts',
  // #2313 — the two price-book hooks (one standard book, one entry per
  // product per book) and who may write the books, one feature's runtime
  // evidence in one file, as the lines above.
  'price-book-hooks.test.ts',
  // #2344 — `campaign_member_enrollment_gate`: the direct doors against the
  // flow door over every campaign status, the system-write and no-move
  // controls, the moving edits, and the lowered body.
  'campaign-member-direct-create-gates.test.ts',
  // #2371 row 6 — `contract_drafted_notice`: a quote accepted on the booted
  // app drafts a contract and the accepting rep gets one inbox notice; a
  // contract written by hand gets none.
  'contract-drafted-notice.test.ts',
  // #2498 — `campaign_member_unique`: a second membership for the same lead or
  // contact refused on the direct doors, a moving edit and a system write,
  // translated for a zh-CN caller, beside the flow door's skip.
  'campaign-member-unique.test.ts',
  // #2802 — `event_attendee_unique`: a second attendee row for the same
  // contact, lead or user refused on the direct door, a moving edit and a
  // system write, translated for a zh-CN caller; an edit that keeps the person
  // and an External attendee are not refused.
  'event-attendee-unique.test.ts',
  // #3069 — `billing_owner_fill`: plan steps, requests, invoices and payments
  // nobody owns get the owner of their order, contract or customer, run as the
  // schedule runs it; an owner that is there is kept, and a re-run is a no-op.
  '3069-billing-owner-fill.test.ts',
  // #2945 — `won_net_amount_backfill`: deals won before the release take their
  // accepted quote's net once, run as the schedule runs it; a deal with two
  // accepted quotes and an open deal are left alone, and a re-run is a no-op.
  'won-net-amount.test.ts',
  // #2809 — the change order: `contract_change_open`, `contract_change_progress`
  // and `contract_change_effect`, the `contract_change_approval` flow and
  // `contract_change_applied_notice`, through the REST door and the approval.
  'contract-change-approval.test.ts',
  // #3094 — the change order's quota and `contract_change_below_ordered`, and
  // `contract_value_plan_step`, the contract's own plan following an applied
  // change, through the REST door and the approval.
  'contract-change-quota.test.ts',
  // #3146 — an invoice request submitted only on a deal that stands, and
  // `sales_order_status_request_check` marking the Order Check when the order
  // goes back to Draft or is cancelled, on the booted app.
  'o2c-invoice-request-deal-status.test.ts',
  // #3141 — voiding a paper invoice: the `void_invoice` action through
  // `invoice_void`, and `invoice_void_guard`'s month, reason and stays-voided
  // rules, as Accounts Receivable, the Finance Controller and a rep.
  'o2c-invoice-void.test.ts',
];

/**
 * Flows knowingly still without a runtime test.
 *
 * This list may only ever SHRINK. Adding to it is a conscious admission, not a
 * shortcut — and a stale entry (a flow that has since gained coverage) fails
 * the suite too, so it cannot rot.
 */
const PENDING_FLOWS = new Set<string>([
  // Empty, and the "no stale entries" case below is what emptied it. The last
  // entry was `case_csat_followup`, pending because it spanned a 24h `wait`
  // node — #684 showed the part that needed proving was reachable without
  // timer-resume support, and #1428 then retired the flow outright along with
  // the two fields it existed to collect.
]);

const testSource = (() => {
  const dir = join(REPO_ROOT, 'test');
  const present = new Set(readdirSync(dir));
  const missing = RUNTIME_TEST_FILES.filter((f) => !present.has(f));
  if (missing.length) {
    throw new Error(
      `runtime-coverage guard is stale: ${missing.join(', ')} no longer exist(s). ` +
        'Update RUNTIME_TEST_FILES — a guard reading files that are gone checks nothing.',
    );
  }
  // Comments are stripped before matching. Several of these files DISCUSS
  // flows they do not exercise (the loop-nested-condition defect note names
  // three), and a name that appears only in prose is not coverage.
  return RUNTIME_TEST_FILES.map((f) => readFileSync(join(dir, f), 'utf8'))
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
})();

const hookNames = allHooks.map((h) => h.name).filter(Boolean) as string[];
const flowNames = Object.values(flows as Record<string, unknown>)
  .filter((f): f is { name: string } =>
    typeof f === 'object' && f !== null && typeof (f as { name?: unknown }).name === 'string')
  .map((f) => f.name);

describe('runtime coverage', () => {
  it('sees a non-trivial set of hooks and flows', () => {
    // Guards the guard: if the barrels ever stop exporting, the assertions
    // below would pass vacuously.
    expect(hookNames.length, 'no hooks discovered').toBeGreaterThanOrEqual(20);
    expect(flowNames.length, 'no flows discovered').toBeGreaterThanOrEqual(20);
  });

  it('every registered hook is named in a runtime test', () => {
    const untested = hookNames.filter((name) => !testSource.includes(name));
    expect(
      untested,
      `hooks with no runtime test:\n  ${untested.join('\n  ')}\n` +
        'Add cases to test/hooks-runtime-*.test.ts — `os validate` only proves the hook is wired.',
    ).toEqual([]);
  });

  it('every registered flow is named in a runtime test', () => {
    const untested = flowNames
      .filter((name) => !PENDING_FLOWS.has(name))
      .filter((name) => !testSource.includes(name));
    expect(
      untested,
      `flows with no runtime test:\n  ${untested.join('\n  ')}\n` +
        'Add cases to test/flow-*.test.ts, or add the flow to PENDING_FLOWS with a reason.',
    ).toEqual([]);
  });

  it('the pending list contains no stale entries', () => {
    const stale = [...PENDING_FLOWS].filter((name) => testSource.includes(name));
    expect(
      stale,
      `these flows now HAVE runtime tests — remove them from PENDING_FLOWS: ${stale.join(', ')}`,
    ).toEqual([]);
  });

  it('the pending list only names flows that exist', () => {
    const ghosts = [...PENDING_FLOWS].filter((name) => !flowNames.includes(name));
    expect(ghosts, `PENDING_FLOWS names non-existent flow(s): ${ghosts.join(', ')}`).toEqual([]);
  });
});

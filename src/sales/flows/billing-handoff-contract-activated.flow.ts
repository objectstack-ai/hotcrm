// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
type Flow = Automation.Flow;

import {
  BILLING_ENDPOINT_URL,
  BILLING_HANDOFF_EVENT,
  BILLING_HANDOFF_LINE_ITEM_LIMIT,
  BILLING_HANDOFF_SIGNING_SECRET,
  BILLING_HANDOFF_TIMEOUT_MS,
  LINE_ITEM_FIELDS,
  handoffAddressEdges,
  billingBody,
  billingEndpointVariable,
  checkHandoffAddressNode,
  loadAccountNode,
  loadCompanyNode,
} from './_billing-endpoint';

/**
 * ═══ Billing hand-off — where HotCRM's revenue scope ends ══════════════════
 *
 * HotCRM owns lead → contract. Its core packages do **not** model Orders,
 * Invoices or Payments (maintainer decision, 2026-08-02, as revised by
 * REQ-0007): billing is an external system's job. The revision adds a window,
 * not a book — the Order to Cash module (`src/o2c/`) shows sales the
 * collection plan and the invoices and payments finance enters or imports;
 * it issues nothing and sends nothing. What the CRM owes the billing system is
 * still a reliable hand-off, and these two flows are it:
 *
 *   - `billing_handoff_closed_won`          — an opportunity ENTERS `closed_won`
 *     (`src/sales/flows/billing-handoff-closed-won.flow.ts`)
 *   - `billing_handoff_contract_activated`  — a contract ENTERS `activated`
 *     (this file; `crm_contract` is the app package's object since
 *     `module-split-plan.md` item 11)
 *
 * Each POSTs one JSON document — the record, its account, and its line items —
 * to the address in its `billingEndpoint` variable, and does nothing while that
 * is blank (`_billing-endpoint.ts`), through the platform's **durable HTTP
 * outbox**: the `http` node with `durable: true` calls
 * `messaging.enqueueHttp({ source: 'flow', … })`, which persists a
 * `sys_http_delivery` row that the HTTP dispatcher drains with retry, backoff
 * and dead-lettering, signing the body with HMAC-SHA256 when a secret is set.
 * Nothing here is custom plumbing; it is the platform's own outbound-callout
 * verb, on the same outbox the declarative `webhooks` surface uses.
 *
 * ## ⛔ Do not re-express these as declared `webhooks`
 *
 * Measured on 17.0.0-rc.6 and again on 19.0.0, that surface cannot express
 * either event: a webhook has no condition and no body; its `triggers` are
 * `create / update / delete / bulk_*` with no transition form; and the
 * auto-enqueuer matches on object + trigger alone and delivers a fixed
 * `DataEvent` envelope carrying neither the account nor the line items. A
 * `sys_webhook` row named for closed-won would fire on *every* opportunity edit
 * — a declaration that lies about itself, in the app other people copy.
 * The screen is also only there on a deployment that runs the `webhooks` and
 * `realtime` capabilities, which installing this package does not turn on.
 *
 * The address and the secret are entered in Studio on this flow, with no
 * rebuild; where each is kept is written once, in `_billing-endpoint.ts`.
 *
 * ## Exactly once per transition, not once per edit
 *
 * ⛔ Both start conditions must test the TRANSITION
 * (`record.x == v && previous.x != v`), never the current value. This is the
 * idiom `opportunity_won_alert` uses on this very object: without the
 * `previous.*` term, every later edit of a won deal — a seed-ownership
 * claim, an approval stamp, a description tweak — re-fires the flow. For a
 * congratulations notification that is noise; for a billing hand-off it is a
 * duplicate order. `previous.*` is guarded FAIL-CLOSED (`has(previous.x) &&`)
 * for the same reason it is there: when the engine cannot see the prior value
 * it cannot see a transition either, and must not claim one. The shape that
 * covers is a bulk `updateMany`, where ObjectQL reads no prior row and
 * `previous` arrives null — one hand-off per row of a bulk update is exactly
 * what nobody wants.
 *
 * Delivery itself is **at-least-once**: the outbox retries a failed attempt,
 * and every attempt of one enqueued row carries the same `X-Objectstack-Delivery`
 * id. Receivers dedupe on that header.
 *
 * ## Totality
 *
 * Every `record.*` / `previous.*` read below carries a `has(...)` guard — the
 * house rule `test/flow-condition-totality.test.ts` enforces, because a flow
 * condition that aborts fails the whole run rather than yielding `false`.
 */

/**
 * ── Event 2: contract enters `activated` ───────────────────────────────────
 *
 * NB the value is `activated`. `crm_contract.status` has no `active` member —
 * the options are `draft / in_approval / activated / expired / terminated`,
 * governed by the `contract_status_progression` state machine.
 */
export const BillingHandoffContractActivatedFlow: Flow = {
  name: 'billing_handoff_contract_activated',
  label: 'Billing Hand-off: Contract Activated',
  description:
    'On the transition into activated: POST the contract, its owning and seller companies, its account and the originating deal’s line items to the address in the billingEndpoint variable via the durable HTTP outbox. Does nothing while that variable is blank.',
  type: 'record_change',
  status: 'active',
  // Contracts are activated by machinery as well as by hand — `contract.hook.ts`
  // stamps the account promotion and signed date on that same transition, and
  // the renewal sweep runs `runAs: 'system'`. A system write carries no trigger
  // user, so under the default `runAs: 'user'` this flow's reads would be
  // refused on exactly those runs and the hand-off would disappear without a
  // failed step. Elevation also guarantees the payload is the whole contract,
  // not an RLS-narrowed view of it.
  runAs: 'system',
  variables: [
    billingEndpointVariable(),
    // Bound with a default because the line-item read below is CONDITIONAL: a
    // contract need not have an originating opportunity. Without the default,
    // the skipped path leaves `billingLineItems` unbound and the payload key
    // vanishes — so a receiver could not tell "no items" from "not sent".
    { name: 'billingLineItems', type: 'collection', isInput: false, isOutput: false, defaultValue: [] },
  ],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (contract updated)',
      config: {
        objectName: 'crm_contract',
        triggerType: 'record-after-update',
        condition: P`has(record.status) && record.status == "activated"
          && has(previous.status) && previous.status != "activated"`,
      },
    },
    checkHandoffAddressNode(),
    loadAccountNode(),
    loadCompanyNode('owning_company'),
    loadCompanyNode('seller_company'),
    {
      id: 'load_line_items',
      type: 'get_record',
      label: 'Load Originating Deal’s Line Items',
      config: {
        objectName: 'crm_opportunity_line_item',
        // Contracts carry no line items of their own; what was sold sits on the
        // opportunity the contract came from. Reached only via the guarded edge
        // below, because `crm_opportunity` is OPTIONAL on a contract and a
        // filter operand that evaluates to null makes `get_record` refuse the
        // step (an absent condition widens a query rather than narrowing it).
        filter: { crm_opportunity: cel`record.crm_opportunity` },
        fields: LINE_ITEM_FIELDS,
        // The deal's line order; `id` decides between equal numbers (#3129).
        sort: [{ field: 'line_number', order: 'asc' }, { field: 'id', order: 'asc' }],
        limit: BILLING_HANDOFF_LINE_ITEM_LIMIT,
        outputVariable: 'billingLineItems',
      },
    },
    {
      id: 'send_contract_activated_handoff',
      type: 'http',
      label: 'Enqueue Billing Hand-off',
      config: {
        url: BILLING_ENDPOINT_URL,
        method: 'POST',
        durable: true,
        timeoutMs: BILLING_HANDOFF_TIMEOUT_MS,
        signingSecret: BILLING_HANDOFF_SIGNING_SECRET,
        // One envelope building the whole payload (see `billingBody`). This
        // flow is the consumer of `billing_frequency` and `payment_terms`: they
        // are what the billing system needs to raise the schedule HotCRM
        // deliberately does not model.
        body: billingBody(BILLING_HANDOFF_EVENT.contractActivated, 'contract', [
          'id', 'contract_number', 'status', 'contract_type', 'start_date', 'end_date', 'contract_term_months',
          'contract_value', 'billing_frequency', 'payment_terms', 'auto_renewal', 'signed_date',
          ['account_id', 'crm_account'], ['opportunity_id', 'crm_opportunity'], 'owner_id',
        ], ['owning_company', 'seller_company']),
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'check_handoff_address', type: 'default' },
    ...handoffAddressEdges(),
    { id: 'e_company', source: 'load_account', target: 'load_owning_company', type: 'default' },
    { id: 'e_seller', source: 'load_owning_company', target: 'load_seller_company', type: 'default' },
    // The two edges below are COMPLEMENTARY CONDITIONALS on a plain data node:
    // they partition on one field, `record.crm_opportunity`, so exactly one of
    // them holds on every run and the flow takes exactly one path to the
    // hand-off. The cut is written whole on the two edges, guards and all, and
    // needs no gateway node in front of it.
    //
    // This is a choice of form, not an engine constraint (#2228). On 18.0.0 a
    // `decision` with no `config.conditions` reports no branch label, and the
    // engine evaluates its conditioned out-edges, taking an `isDefault: true`
    // sibling only when none of them held — the form `campaign_enrollment`'s
    // `check_campaign_open` uses. An older comment here said such a decision
    // reported the `default` label and that an `isDefault` sibling would
    // swallow the branch; that was the engine before objectstack#4414, and
    // the 18.0.0 decision executor's own comment says it no longer does.
    {
      id: 'e2',
      source: 'load_seller_company',
      target: 'load_line_items',
      type: 'conditional',
      label: 'Has originating deal',
      condition: P`has(record.crm_opportunity) && record.crm_opportunity != null`,
    },
    {
      id: 'e3',
      source: 'load_seller_company',
      target: 'send_contract_activated_handoff',
      type: 'conditional',
      label: 'No originating deal',
      condition: P`!has(record.crm_opportunity) || record.crm_opportunity == null`,
    },
    { id: 'e4', source: 'load_line_items', target: 'send_contract_activated_handoff', type: 'default' },
    { id: 'e5', source: 'send_contract_activated_handoff', target: 'end', type: 'default' },
  ],
};

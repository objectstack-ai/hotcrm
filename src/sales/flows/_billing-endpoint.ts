// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel, expression } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';

/**
 * Billing hand-off contract — the ONE place the outbound address and the shape
 * of what is sent to it live.
 *
 * HotCRM's revenue scope ends at the signed contract (maintainer decision,
 * 2026-08-02, as revised by REQ-0007): the core packages model no Order /
 * Invoice / Payment objects. The Order to Cash module (`src/o2c/`) is a window
 * onto finance's invoices and payments, entered or imported by finance, never
 * a book or a sender. What the CRM owes the billing system is a **reliable
 * hand-off** — two outbound events, delivered on the platform's durable HTTP
 * outbox.
 *
 * ## Off until an address is entered (hotcrm#3116)
 *
 * The package ships no address. Each flow reads the address from its
 * `billingEndpoint` variable, and its first step ends the run when that is
 * blank: nothing is read and no delivery is queued. This reverses the earlier
 * choice, an example address whose failed deliveries stood as a visible
 * reminder: a customer who installs the built package could not tell that
 * reminder from a fault, and had asked for neither.
 *
 * ## Where a platform administrator enters it, with no rebuild
 *
 * In Studio, on the flow itself, with the platform's `manage_metadata` right,
 * which this app's own `system_admin` profile does not hold. A change to an installed package's flow is
 * saved as a declared override in the package's `.custom` pair (ADR-0146) and
 * runs in the package's place from the next event on:
 *
 *   - the address is the default value of the `billingEndpoint` variable;
 *   - the secret is the `signingSecret` of the `http` step. The metadata save
 *     door takes it out of the definition and keeps it in the platform's
 *     write-only, encrypted flow credential store (`sys_flow_credential`), so
 *     no read, export, history or run log returns it, and the `http` step reads
 *     it only to sign;
 *   - emptying the address, or removing the override, turns the event off
 *     (removing it goes back to the built address where a build sets one).
 *
 * ⛔ Do not move either value to a field, a setting or an environment read of
 * this app's own. A flow reads a `Field.secret()` as its mask, an app package
 * cannot declare a settings page, and a flow definition is served to every
 * signed-in user, so a secret anywhere but `signingSecret` is
 * either unusable or readable. Measured on 19.0.0 (hotcrm#3116).
 *
 * ## Setting them for a deployment that builds its own copy
 *
 * Both values are also read from the environment at BUILD time, and
 * `objectstack build` bakes them into the compiled artifact as the flows' own
 * values, which an override in Studio replaces:
 *
 *   HOTCRM_BILLING_ENDPOINT=https://billing.acme.com/hotcrm/events \
 *   HOTCRM_BILLING_SIGNING_SECRET=… \
 *   pnpm build
 *
 * Studio is the recommended place for the secret, there too: it can be changed
 * without a rebuild. The secret is deliberately NOT defaulted to a literal: a committed HMAC key
 * in a public app is worse than an unsigned delivery, and an unsigned delivery
 * is at least visible (no `X-Objectstack-Signature` header on the request)
 * rather than silently trusted.
 */

/** Where both hand-off events are POSTed unless an administrator enters another address; blank means off. */
export const BILLING_HANDOFF_ENDPOINT = process.env.HOTCRM_BILLING_ENDPOINT?.trim() ?? '';

/**
 * HMAC-SHA256 secret for the `X-Objectstack-Signature` header.
 *
 * `undefined` when unset — the messaging sender only signs when a secret is
 * present, and an empty string would read as "signed" to an author while
 * producing no header at all.
 */
export const BILLING_HANDOFF_SIGNING_SECRET: string | undefined =
  process.env.HOTCRM_BILLING_SIGNING_SECRET?.trim() || undefined;

/**
 * The variable an administrator edits. Not an input: no caller supplies it, so
 * the value is always the one the flow in force declares.
 */
export const billingEndpointVariable = (): NonNullable<Automation.Flow['variables']>[number] => ({
  name: 'billingEndpoint', type: 'text', isInput: false, isOutput: false, defaultValue: BILLING_HANDOFF_ENDPOINT,
});

/** The `http` step's `url`: a text slot over {@link billingEndpointVariable}. */
export const BILLING_ENDPOINT_URL = '{{ billingEndpoint }}';

/** The first step of both flows; its edges are {@link handoffAddressEdges}. */
export const checkHandoffAddressNode = (): Automation.Flow['nodes'][number] => ({
  id: 'check_handoff_address',
  type: 'decision',
  label: 'Billing System Address Entered?',
});

/** Address entered: read and send. None: the run ends, with nothing read or queued. */
export const handoffAddressEdges = (): Automation.Flow['edges'] => [
  { id: 'e_address', source: 'check_handoff_address', target: 'load_account', type: 'conditional', label: 'Yes', condition: P`has(vars.billingEndpoint) && trim(vars.billingEndpoint) != ""` },
  { id: 'e_no_address', source: 'check_handoff_address', target: 'end', type: 'default', label: 'No', isDefault: true },
];

/** Per-request timeout handed to the outbox sender (ms). */
export const BILLING_HANDOFF_TIMEOUT_MS = 30_000;

/**
 * Event names carried in the payload's `event` field.
 *
 * The receiver routes on this, so the strings are part of the contract with the
 * billing system — changing one is a breaking change for the consumer, not a
 * rename.
 */
export const BILLING_HANDOFF_EVENT = {
  opportunityClosedWon: 'crm.opportunity.closed_won',
  contractActivated: 'crm.contract.activated',
} as const;

/**
 * Payload contract version — bumped when the body shape changes shape.
 * 2 (hotcrm#3068): `owning_company` in both events, `seller_company` in
 * `contract_activated`. Nothing that 1 carried was changed or removed.
 */
export const BILLING_HANDOFF_PAYLOAD_VERSION = 2;

/** Line items read per hand-off. Deals in this app top out well below it. */
export const BILLING_HANDOFF_LINE_ITEM_LIMIT = 200;

/*
 * ─── The payload halves both hand-off events share ─────────────────────────
 *
 * These sat in `billing-handoff.flow.ts` while both flows lived in one file.
 * The ADR-0130 layout puts a flow with its trigger object, so the two events
 * are two files — `src/sales/flows/billing-handoff-closed-won.flow.ts` on
 * `crm_opportunity` and `src/sales/flows/billing-handoff-contract-activated.flow.ts`
 * on `crm_contract`. Both objects are the app package's since the contract
 * moved here from revenue (`module-split-plan.md` item 11), so both flows read
 * this file from their own directory. The shared half lives HERE rather than
 * being copied into each: it is the same contract with the same receiver, and
 * two copies of a contract is how a receiver ends up with two shapes.
 */

/** Account fields the billing system needs to open a customer. */
export const ACCOUNT_FIELDS = [
  'id',
  'name',
  'account_number',
  'billing_address',
  'billing_country',
  'phone',
  'website',
];

/** Line-item fields that price a hand-off. `total_price` is the line total, stored with the line since hotcrm#2952 (empty on a line saved before it until `os migrate stored-expressions` runs, `docs/MAINTENANCE.md` §3.7). */
export const LINE_ITEM_FIELDS = [
  'id',
  'line_number',
  'crm_product',
  'description',
  'quantity',
  'list_price',
  'unit_price',
  'discount',
  'total_price',
];

/** An optional column of the account row, read as `null` where the row lacks it. */
const accountField = (field: string) => `has(billingAccount.${field}) ? billingAccount.${field} : null`;

/**
 * The account block, shared by both payloads: a CEL map literal over the
 * `billingAccount` row {@link loadAccountNode} binds, spliced into each body by
 * {@link billingBody}.
 *
 * Authored field-by-field rather than passing the row whole: this object IS the
 * contract with the billing system, so it must not silently grow a column the
 * day someone adds a field to `crm_account`.
 *
 * `name` is required and `account_number` an autonumber, so both are read
 * bare. The other four are optional, and a sparse driver (memory, mongodb)
 * hands back a column the row was never written with ABSENT, which CEL refuses,
 * so each is guarded to `null`. The 17.x template dropped such a key from the
 * JSON instead; on the SQL drivers the column is always present and the two
 * agree.
 */
export const ACCOUNT_BLOCK =
  `{'id': billingAccount.id, 'name': billingAccount.name, 'account_number': billingAccount.account_number, ` +
  `'billing_address': ${accountField('billing_address')}, 'billing_country': ${accountField('billing_country')}, ` +
  `'phone': ${accountField('phone')}, 'website': ${accountField('website')}}`;

/** What each event says of a company: its unit and that unit's company profile (objectstack#44078). */
export const COMPANY_FIELDS = ['id', 'name', 'legal_name', 'tax_id'];

/**
 * The company references a hand-off carries, by payload key. A contract has
 * both. ⛔ An opportunity has no seller, and the payload does not guess one.
 */
const COMPANIES = {
  owning_company: { field: 'owning_company_id', variable: 'billingOwningCompany', label: 'Load Owning Company' },
  seller_company: { field: 'seller_company', variable: 'billingSellerCompany', label: 'Load Seller Company' },
} as const;
export type BillingCompany = keyof typeof COMPANIES;

/** A reference of the record, or a blank that matches nothing. */
const orBlank = (field: string) => `has(record.${field}) && record.${field} != null ? record.${field} : ""`;

/**
 * Read one company of the triggering record. Both references are optional (one
 * company, or none, fills no seller), and a null operand makes `get_record`
 * refuse the step, so an empty one is sent as a blank: nothing matches, and the
 * message goes out with that company `null`. The flows run as system, so the
 * read is pinned to the record's organization (AGENTS.md rule 10).
 */
export const loadCompanyNode = (company: BillingCompany): Automation.FlowNode => ({
  id: `load_${company}`,
  type: 'get_record',
  label: COMPANIES[company].label,
  config: {
    objectName: 'sys_business_unit',
    filter: {
      id: expression(orBlank(COMPANIES[company].field)),
      organization_id: expression(orBlank('organization_id')),
    },
    fields: COMPANY_FIELDS,
    outputVariable: COMPANIES[company].variable,
  },
});

/**
 * One company block: `null` where {@link loadCompanyNode} found none. `name` is
 * required on a unit; the two others are guarded as {@link accountField} is.
 * ⚠️ Keep it short: an expression holds 256 nodes at most, and a longer body
 * is refused at boot, where the flow then never runs.
 */
const companyBlock = (company: BillingCompany): string => {
  const row = COMPANIES[company].variable;
  const optional = ['legal_name', 'tax_id'].map((name) => `'${name}': has(${row}.${name}) ? ${row}.${name} : null`);
  return `${row} == null ? dyn(null) : dyn({'id': ${row}.id, 'name': ${row}.name, ${optional.join(', ')}})`;
};

/**
 * The http `body` of both hand-offs: ONE CEL value envelope building the whole
 * payload. `key` names the record's own block, and `fields` lists what it
 * carries, read straight off the triggering `record`: a field under its own
 * name, or `[key, field]` where the payload names it differently. `record` is
 * the record-change trigger's, which hands the run every declared field (null
 * where unset), so these reads take no guard. `companies` are the
 * {@link loadCompanyNode} reads the flow makes first.
 *
 * Since 18.0.0-next.0 an http body is one value, evaluated once before the
 * call, so the durable outbox enqueues exactly what an inline call would send.
 * A `{…}` token in a nested string is refused there, and an envelope nested in
 * a literal object would be sent as the object it spells — so the payload is
 * built by one envelope, not by a literal with envelopes inside it. CEL holds a
 * map's values to one type, so each literal and each nested map is wrapped in
 * `dyn()`. `billingLineItems` is a variable read and already dynamic.
 */
export const billingBody = (event: string, key: string, fields: (string | [string, string])[], companies: BillingCompany[]) =>
  expression(
    `{'event': dyn('${event}'), 'version': dyn(${BILLING_HANDOFF_PAYLOAD_VERSION}), ` +
      `'occurred_at': dyn(isoDatetime(now())), ` +
      `'${key}': dyn({${fields.map((f) => (typeof f === 'string' ? [f, f] : f)).map(([k, f]) => `'${k}': record.${f}`).join(', ')}}), ` +
      `${companies.map((company) => `'${company}': ${companyBlock(company)}, `).join('')}` +
      `'account': dyn(${ACCOUNT_BLOCK}), 'line_items': billingLineItems}`,
  );

/**
 * Read the account named by the triggering record.
 *
 * `crm_account` is `required` + `storage.notNull` on both `crm_opportunity` and
 * `crm_contract`, so the value is always there on a real row. Left UNGUARDED on
 * purpose: if it were ever absent, the envelope fails the run loudly in Studio's
 * Flow Runs page. For a required field that is the right failure — a silent skip
 * would drop a hand-off with no trace.
 */
export const loadAccountNode = (): Automation.FlowNode => ({
  id: 'load_account',
  type: 'get_record',
  label: 'Load Account',
  config: {
    objectName: 'crm_account',
    filter: { id: cel`record.crm_account` },
    fields: ACCOUNT_FIELDS,
    // No `limit`: `get_record` calls `findOne` below 2 and binds the single row
    // itself, which is what the account block's `billingAccount.FIELD` reads need.
    outputVariable: 'billingAccount',
  },
});

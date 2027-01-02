// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * Sales seeds — accounts, contacts, leads and opportunities.
 *
 * Split out of the former monolithic `src/data/index.ts` (#635). Seed doctrine
 * lives in `./_shared.ts`.
 *
 * `OPPORTUNITY_LINES` stays here, with the deals it prices: `dealValue()`
 * derives every opportunity's `amount` from it. The line-item ROWS it also
 * feeds are `crm_opportunity_line_item`, a revenue object, so they are seeded
 * from `src/revenue/data/opportunity-line-item.seed.ts`, which reads this
 * table along the revenue -> sales edge.
 */
import { defineSeed } from '@objectstack/spec/data';
import { cel } from '@objectstack/spec';
import { Account } from '../objects/account.object';
import { Contact } from '../objects/contact.object';
import { Lead } from '../objects/lead.object';
import { Opportunity } from '../objects/opportunity.object';
import { celDaysAgo, linesTotal, type LineSpec } from './_shared';
import { SEED_EN_LOCALES } from './_locale';

// ─── Accounts ─────────────────────────────────────────────────────────
//
// `billing_address` is load-bearing demo data, not decoration (#638). The two
// territory sharing rules filter on `crm_account.billing_country` — the flat
// projection `account_protection` derives from `billing_address.country` — so
// an account with no address belongs to no territory. Until now not one seeded
// account carried an address, which meant #621 shipped two territory rules
// that installed correctly and then matched zero records: Setup listed two
// territories with nothing behind them.
//
// The nine accounts partition deliberately across all THREE outcomes the rules
// can produce, so a demo shows the split instead of asserting it:
//
//   north_america_territory  territory == "na"     → 6  (5 × US, 1 × CA)
//   europe_territory         territory == "emea"   → 2  (DE, UK)
//   neither territory        territory == "other"  → 1  (SG)
//
// The rules match `territory`, a declared select the hook classifies the
// address country into (#639) — no rule compares a country string any more.
// `country` still carries the 2-LETTER CODE here: seed addresses keep to ISO
// 3166-1 alpha-2 as a data-quality convention, and the spelling table in
// `src/sales/objects/_territory.ts` exists for what USERS type, not for what this
// file authors.
//
// `UK` on the London account is the one deliberate exception, and it is now
// load-bearing rather than merely historical: `UK` is an ACCEPTED SPELLING of
// `GB` in that table, so this row is the stock-data proof that the alias path
// works end to end. Correcting it to `GB` would delete that coverage — and the
// eviction #639 was worried about cannot happen, because both spellings are
// `emea`.
//
// `billing_country` and `territory` are both deliberately NOT authored here.
// Hooks DO run over seed writes (#617, corrected in `./_shared.ts`), so both
// are computed at seed time; the field is `readonly` and hook-owned, and a
// hand-copied value would be a second source of truth for something
// `account_protection` already maintains — the exact drift the doctrine block
// exists to prevent. `test/territory-seed-coverage.test.ts` pins the dependency
// from the other side: every seeded address must carry a country the
// projection can turn into the territory bucket claimed above.
//
// Phone numbers moved with the addresses: a Munich account answering a Denver
// number is the kind of incoherence an evaluator notices before the feature.
//
// `office_location` moved with them too, and it is what Accounts by Location
// plots (#2060 item 15, A-13): the map view's `locationField`, a
// `Field.location` stored as `{ lat, lng }`. Each account is pinned at its
// billing address's building. Every row used to leave it blank, so the map
// drew nothing and reported "9 records with missing or invalid coordinates
// excluded". `test/account-seed-locations.test.ts` holds every row to the
// field's value shape. Insert-once (below) means a database seeded before this
// keeps its blank locations; only a fresh one gets the pins.
//
// ─── `last_activity_date`: the churn clock, and who is allowed to set it ───
//
// The three "Quiet 30 / 60 / 90+ Days" tiles on the Sales Activity dashboard,
// `at_risk_accounts` and `customer_churn_signals` all window this one column,
// so the demo needs a real DISTRIBUTION across the three bands — not the
// cluster inside a fortnight it used to be, which left every churn surface
// empty while the data looked populated (#671).
//
// Authoring it here is legitimate, and the boundary is worth stating because it
// is NOT the `billing_country` case three paragraphs up (doctrine rule 3 in
// `./_shared.ts`). `billing_country` is `readonly` and DERIVED — the hook
// recomputes it from `billing_address` on every write that carries one, so a
// seeded copy would be a second source of truth for a value nothing else owns.
// `last_activity_date` is neither: #592 removed the `readonly` flag precisely
// so hooks could write it, and no hook derives it from anything on the account.
// It is a HISTORICAL fact — "when did anyone last speak to this customer" — and
// authoring history into a field whose writers only ever stamp the current date
// is doctrine rule 1, the same licence `stage_entry_date` and the case seeds'
// `created_at` already use.
//
// What the writers DO impose is a constraint on the events seeded beside these
// rows, and it decides the whole layout below. Lifecycle hooks run over seed
// writes (#617), and two of them stamp TODAY on an account:
//
//   · `event_activity_bubble` — on any `held` event, walking up from its
//     contact / opportunity / case (`src/sales/objects/event.hook.ts`);
//   · `task_activity_bubble`  — on any task seeded already completed.
//
// Neither reads the activity's own timestamp: a `held` meeting seeded 45 days
// ago still stamps the day the demo was seeded. So an account may carry an
// authored age ONLY if nothing in the seed book bubbles to it; otherwise the
// authored value is overwritten at seed time and the demo shows something
// nobody wrote (doctrine rule 2). Hence the three-way split:
//
//   today()   Acme, Wayne, Vertex, Stark — every account something in the seed
//             book bubbles to. Acme / Wayne / Vertex carry `held` events;
//             Stark carries the completed welcome-package task, which has
//             bubbled since long before this issue (its authored `daysAgo(5)`
//             was being silently overwritten). Authored as today because that
//             is exactly what the bubble writes, so the value is right whether
//             or not hooks fire.
//   6–8 days  Lattice, Globex — recency from channels this seed book does not
//             model (an email thread, a signature). They carry only `planned`
//             and `cancelled` events, neither of which bubbles.
//   41/72/104 Northwind, Initech, Apex — one per churn band. Nothing held
//             reaches them; each carries a BOOKED re-engagement meeting
//             instead, which is #592's whole point: a meeting on the calendar
//             is not an interaction that happened, and only `held` moves the
//             clock. Internal pipeline motion (a `stage_entry_date`) is not
//             customer contact either, which is why a stagnating deal can sit
//             on a silent account — that pairing is what the stagnation sweep
//             and the churn tiles are each looking at from one side.
//
// `test/activity-seed-coverage.test.ts` recomputes the bubble's reachability
// from the seeds themselves and fails if a held event ever reaches one of the
// three quiet accounts, so the split above cannot rot into a comment.
//
// ─── `health_score`: the churn signal a HUMAN asserts ─────────────────────
//
// Four options ship (`healthy` / `watching` / `at_risk` / `churning`) and the
// churn report's first panel, `csm_flagged_accounts`, selects the worst two.
// That panel is the ONLY one on the report with no time window, so the
// population it exists for is an account being worked right now and still
// flagged. The seed book has to contain one, or the demo renders a panel that
// merely restates the 60-day window stacked below it (#1414). Hence a
// deliberate split, the same shape as the territory and activity partitions
// above:
//
//   Initech  `at_risk`  + 72 days quiet — flagged AND derived. It lands in
//            this panel and in `at_risk_accounts`; the report's own header
//            says the two blocks are allowed to overlap.
//   Stark    `at_risk`  + clock at today(), and NOT a customer — flagged
//            and NOT derived, the account no windowed panel can see, which
//            makes the set difference FLAGGED \ QUIET60 non-empty. Also the
//            row the panel's `rows: ['type']` grouping exists for (#1647).
//            While every flagged account was a `customer` the grouping
//            rendered a single row and could demonstrate nothing; the grid view
//            `crm_account.at_risk_accounts` filters `type == 'customer'`
//            before anything else, so a flagged PARTNER is a row the report
//            block can show and that grid cannot.
//
// The other customers stay `healthy` on purpose: a severity every record
// carries demonstrates nothing. Wayne carried `churning` beside the book's
// largest open deal until #2432 row 8 read it as a contradiction, so no seeded
// account is `churning`; a flag has to agree with the records it sits on.
//
// The three PROSPECTS carry no `health_score` at all, and that blank is a
// stated choice rather than an oversight: the column is what a CSM asserts
// about a RELATIONSHIP, and nobody has been in the room with an account that
// was never won. The criterion `$in [at_risk, churning]` does not match an
// absent value, so a blank row is outside the panel either way — it says
// "nobody has assessed this", which is exactly true of a prospect.
//
// ─── `approval_status`: every seeded account is already signed off ─────
//
// Each row below states `approval_status: 'approved'`, and it has to. On a real
// insert the column is born blank and `account_approval` submits it (REQ-0003;
// the request's mirror writes `pending`, #2067). A seed row never reaches that
// flow: the platform writes every seed row with `skipTriggers`
// (`SEED_WRITE_EXECUTION_CONTEXT`, `@objectstack/spec`), because a seed is
// established END-STATE data, not a user event. Left unstated, a row would
// claim no sign-off at all; under the former `pending` default it read
// `pending` with no request behind it, the console showed "Locked for
// approval" and disabled Edit, and no admin could edit a seeded account
// (#2042). These accounts carry deals, contracts and cases; they are past
// their sign-off, so the row says so.
// ⛔ Do not "fix" it with an `approved` field default instead: that switches
// the gate off for every account a user creates.
//
// INSERT-ONCE (`mode: 'ignore'`, #2139): an account is the rep's to keep
// current (its phone, address, tier, health score), and under `upsert` every
// boot wrote the seeded value back over each edited field. The mechanism and
// the price are written once, beside `leads` below.
export const accounts = defineSeed(Account, {
  mode: 'ignore',
  locale: SEED_EN_LOCALES,
  externalId: 'name',
  records: [
    {
      name: 'Acme Corporation',
      approval_status: 'approved',
      type: 'customer',
      customer_since: cel`daysAgo(540)`,
      industry: 'technology',
      annual_revenue: 5000000,
      number_of_employees: 250,
      phone: '+1-415-555-0100',
      billing_address: { street: '500 Howard Street, Suite 400', city: 'San Francisco', state: 'CA', postalCode: '94105', country: 'US' },
      office_location: { lat: 37.7887, lng: -122.3966 },
      website: 'https://acme.example.com',
      tier: 'enterprise',
      segment: 'growth',
      health_score: 'healthy',
      // Held: workshop, demo, calls and an onsite visit — see `service.seed.ts`.
      last_activity_date: cel`today()`,
      // The ARR line below used to read "signed Q1 2025 renewal" while the
      // deal it describes closes `daysAgo(15)` — a fixed calendar quarter on a
      // relative-date record, wrong in both the quarter and the year (#1692).
      // The label is not re-derived here either: that date belongs to
      // `Acme Annual Renewal 2025` (`close_date`) and to its contract
      // (`signed_date`, `revenue.seed.ts`), and computing a copy in this module
      // means re-stating that record's own offset — a second source of truth
      // for a value two records already own. Same ruling as the `next_step`
      // block below (#1660): no date goes back into this prose, absolute OR
      // relative. What stays true however the renewal is dated is that it IS
      // signed: the deal is `closed_won` and its contract `activated`.
      description: `**Strategic Customer · Enterprise Tier**

Acme Corporation is a Series-C robotics & industrial automation
company that switched from a competitor 18 months ago. They run
HotCRM as their system of record for sales + service across
three regional teams (NA, EMEA, APAC).

**Relationship**
- Primary economic buyer: Jordan Park (CTO) — values our open
  architecture and AI roadmap.
- Day-to-day champion: John Smith (VP Engineering) — owns the
  technical evaluation and integration questions.
- Procurement: handled by Lisa Kim — prefers annual contracts,
  net-30 terms.

**Current state**
- ARR: $220K (signed renewal). Up 22% YoY.
- 1 open enterprise opportunity ($150K platform upgrade) in proposal
  stage, 1 service ticket open (login issues), 1 billing dispute
  awaiting customer response.
- AI agent governance became a hard requirement for that upgrade
  after their internal compliance review, so the workshop now on
  the calendar is the gate on signature.

**Red flags**
- Lost the $75K Marketing Cloud add-on on timing — their marketing
  org is locked into a 2-year HubSpot contract, and the buying
  window opens when that contract renews.
- Login issues ticket is already past its SLA clock — needs eyes
  today.`,
    },
    {
      name: 'Globex Industries',
      approval_status: 'approved',
      type: 'prospect',
      industry: 'manufacturing',
      annual_revenue: 12000000,
      number_of_employees: 800,
      phone: '+1-312-555-0200',
      billing_address: { street: '233 South Wacker Drive', city: 'Chicago', state: 'IL', postalCode: '60606', country: 'US' },
      office_location: { lat: 41.8789, lng: -87.6359 },
      website: 'https://globex.example.com',
      tier: 'enterprise',
      segment: 'net_new',
      // Only a booked demo and a cancelled review — neither bubbles, so this
      // 8-day age survives the seed load and stays inside every churn window.
      last_activity_date: cel`daysAgo(8)`,
    },
    {
      name: 'Initech Solutions',
      approval_status: 'approved',
      type: 'customer',
      customer_since: cel`daysAgo(405)`,
      industry: 'finance',
      annual_revenue: 3500000,
      number_of_employees: 150,
      phone: '+1-212-555-0300',
      billing_address: { street: '1 Liberty Plaza, 23rd Floor', city: 'New York', state: 'NY', postalCode: '10006', country: 'US' },
      office_location: { lat: 40.7094, lng: -74.011 },
      website: 'https://initech.example.com',
      tier: 'mid_market',
      segment: 'at_risk',
      health_score: 'at_risk',
      // QUIET 60+ — the `at_risk` segment and health score, with a clock that
      // finally agrees with them: ten weeks of silence. A no-show call 55 days
      // ago was the last attempt; the re-engagement call on the calendar is
      // `planned`, so it moves nothing.
      last_activity_date: cel`daysAgo(72)`,
    },
    {
      name: 'Stark Medical',
      approval_status: 'approved',
      type: 'partner',
      industry: 'healthcare',
      annual_revenue: 8000000,
      number_of_employees: 400,
      // The one Canadian account: still inside north_america_territory, and the
      // reason that rule's `$in` list is not a single-country list in disguise.
      phone: '+1-416-555-0400',
      billing_address: { street: '181 Bay Street, Suite 2200', city: 'Toronto', state: 'ON', postalCode: 'M5J 2T3', country: 'CA' },
      office_location: { lat: 43.6469, lng: -79.3787 },
      website: 'https://starkmed.example.com',
      tier: 'mid_market',
      segment: 'stable',
      // `at_risk` rather than `churning`, and the distinction is the reason
      // this row can exist at all: a partner whose pilot was WON and whose
      // expansion then died on a capital freeze can be at risk, but it was
      // never a subscription that could churn. The records say it — `Stark
      // Expansion (Lost)` closed `no_budget` 60 days ago and the partnership
      // contract is still in legal review — and the panel's criterion admits
      // both values, so the honest severity is also the one that flags.
      //
      // Diverging from `segment: 'stable'` is deliberate: `segment` is how
      // the book classifies the account, `health_score` is what a person
      // asserts about it. The clock stays at today(), so this row is outside
      // every windowed panel on that report: it reaches
      // `csm_flagged_accounts` and no other block.
      health_score: 'at_risk',
      // The completed 'Send welcome package' task bubbles here on every seed
      // load, so this has ALWAYS resolved to today — the previous `daysAgo(5)`
      // was authored and then overwritten before anyone could read it.
      last_activity_date: cel`today()`,
    },
    {
      name: 'Wayne Enterprises',
      approval_status: 'approved',
      type: 'customer',
      customer_since: cel`daysAgo(95)`,
      industry: 'technology',
      annual_revenue: 25000000,
      number_of_employees: 2000,
      phone: '+1-650-555-0500',
      billing_address: { street: '3000 Hanover Street', city: 'Palo Alto', state: 'CA', postalCode: '94304', country: 'US' },
      office_location: { lat: 37.4125, lng: -122.1476 },
      website: 'https://wayne.example.com',
      tier: 'strategic',
      segment: 'growth',
      // HEALTHY, as every record on it says: the largest open deal in the
      // book is in negotiation, a contract is in approval, an operations
      // rollout closed four days ago and three meetings were held this month.
      // It was seeded `churning` until #2432 row 8, as the flagged account no
      // windowed panel can see (#1414); a churning account holding the book's
      // biggest live deal read as a contradiction, not as a CSM's judgement.
      // Stark Medical (`at_risk`, worked today) is that account now.
      health_score: 'healthy',
      // Held: negotiation meeting, security-addendum call, governance webinar.
      last_activity_date: cel`today()`,
    },
    {
      name: 'Northwind Energy',
      approval_status: 'approved',
      type: 'prospect',
      industry: 'energy',
      annual_revenue: 18000000,
      number_of_employees: 1100,
      // europe_territory, half 1: DE.
      phone: '+49-89-5550-0600',
      billing_address: { street: 'Leopoldstrasse 21', city: 'Munich', state: 'BY', postalCode: '80802', country: 'DE' },
      office_location: { lat: 48.1567, lng: 11.5847 },
      website: 'https://northwind.example.com',
      tier: 'enterprise',
      segment: 'net_new',
      // QUIET 30+ — the field-service pilot was lost 80 days ago and the grid
      // program has not been worked since. The discovery workshop is booked,
      // not held.
      last_activity_date: cel`daysAgo(41)`,
      description: 'A regional energy provider evaluating a unified operations and customer-data platform.',
    },
    {
      name: 'Vertex Analytics',
      approval_status: 'approved',
      type: 'customer',
      customer_since: cel`daysAgo(6)`,
      industry: 'software',
      annual_revenue: 9500000,
      number_of_employees: 420,
      phone: '+1-512-555-0700',
      billing_address: { street: '600 Congress Avenue, Floor 14', city: 'Austin', state: 'TX', postalCode: '78701', country: 'US' },
      office_location: { lat: 30.2687, lng: -97.7428 },
      website: 'https://vertex.example.com',
      tier: 'enterprise',
      segment: 'growth',
      health_score: 'healthy',
      // Held: rollout meeting, analytics demo, committee call, retrospective.
      last_activity_date: cel`today()`,
      description: 'An analytics SaaS customer expanding usage from the data team to its revenue organization.',
    },
    {
      name: 'Lattice Education',
      approval_status: 'approved',
      type: 'customer',
      customer_since: cel`daysAgo(6)`,
      industry: 'education',
      annual_revenue: 6800000,
      number_of_employees: 320,
      // europe_territory, half 2 — and the alias fixture. `UK` is not ISO
      // 3166-1 alpha-2 (`GB` is); it is an ACCEPTED SPELLING in
      // `src/sales/objects/_territory.ts`, so this row proves on stock data that a
      // legacy spelling still lands in `emea` (#639). No `state`: an address
      // without a subdivision is a normal shape, and only `country` is read.
      phone: '+44-20-7946-0800',
      billing_address: { street: '20 Fenchurch Street', city: 'London', postalCode: 'EC3M 3BY', country: 'UK' },
      office_location: { lat: 51.5113, lng: -0.0836 },
      website: 'https://lattice.example.com',
      tier: 'mid_market',
      segment: 'stable',
      health_score: 'healthy',
      // Signed the analytics expansion six days ago; the renewal review is
      // booked, not held, so nothing bubbles and this age stands.
      last_activity_date: cel`daysAgo(6)`,
      description: 'A higher-education technology company consolidating admissions, student-success and alumni workflows.',
    },
    {
      name: 'Apex Logistics',
      approval_status: 'approved',
      type: 'prospect',
      industry: 'logistics',
      annual_revenue: 22000000,
      number_of_employees: 1400,
      // `territory == "other"` on purpose: without a record that matches
      // neither rule, "the rules partition the accounts" is unfalsifiable —
      // a match-all regression would look identical to a working one. `SG` is
      // a real country the staffed territories do not cover, which is exactly
      // what `other` is for (#639) — it is a stated classification here, not a
      // blank.
      phone: '+65-6555-0900',
      billing_address: { street: '10 Marina Boulevard, #30-01', city: 'Singapore', postalCode: '018983', country: 'SG' },
      office_location: { lat: 1.2797, lng: 103.8543 },
      website: 'https://apexlogistics.example.com',
      tier: 'enterprise',
      segment: 'net_new',
      // QUIET 90+ — a lost compliance deal 110 days ago and a data-hub
      // evaluation that has been silent for a quarter. Only a booked
      // re-engagement call.
      last_activity_date: cel`daysAgo(104)`,
      description: 'A fast-growing logistics provider assessing a modern data hub for its operations and commercial teams.',
    },
  ]
});

// ─── Contacts ─────────────────────────────────────────────────────────
// INSERT-ONCE (`mode: 'ignore'`, #2139): which contact is an account's primary
// is the rep's call (Mark as Primary). Under `upsert` the next boot wrote
// `is_primary: true` back on the seeded contact, and the one-primary rule
// (`contact_primary_per_account`) then cleared the rep's choice.
export const contacts = defineSeed(Contact, {
  mode: 'ignore',
  locale: SEED_EN_LOCALES,
  externalId: 'email',
  records: [
    {
      salutation: 'mr',
      first_name: 'John',
      last_name: 'Smith',
      email: 'john.smith@acme.example.com',
      phone: '+1-415-555-0101',
      title: 'VP of Engineering',
      department: 'engineering',
      crm_account: 'Acme Corporation',
      is_primary: true,
    },
    {
      salutation: 'ms',
      first_name: 'Sarah',
      last_name: 'Johnson',
      email: 'sarah.j@globex.example.com',
      phone: '+1-312-555-0201',
      title: 'Chief Procurement Officer',
      department: 'executive',
      crm_account: 'Globex Industries',
      is_primary: true,
    },
    {
      salutation: 'dr',
      first_name: 'Michael',
      last_name: 'Chen',
      email: 'mchen@initech.example.com',
      phone: '+1-212-555-0301',
      title: 'Director of Operations',
      department: 'operations',
      crm_account: 'Initech Solutions',
      is_primary: true,
    },
    {
      salutation: 'ms',
      first_name: 'Emily',
      last_name: 'Davis',
      email: 'emily.d@starkmed.example.com',
      phone: '+1-617-555-0401',
      title: 'Head of Partnerships',
      department: 'sales',
      crm_account: 'Stark Medical',
      is_primary: true,
    },
    {
      salutation: 'mr',
      first_name: 'Robert',
      last_name: 'Wilson',
      email: 'rwilson@wayne.example.com',
      phone: '+1-650-555-0501',
      title: 'CTO',
      department: 'engineering',
      crm_account: 'Wayne Enterprises',
      is_primary: true,
    },
    {
      salutation: 'ms',
      first_name: 'Olivia',
      last_name: 'Chen',
      email: 'olivia.chen@northwind.example.com',
      phone: '+1-303-555-0601',
      title: 'VP of Digital Operations',
      department: 'operations',
      crm_account: 'Northwind Energy',
      is_primary: true,
    },
    {
      salutation: 'mr',
      first_name: 'Ethan',
      last_name: 'Brooks',
      email: 'ethan.brooks@vertex.example.com',
      phone: '+1-512-555-0701',
      title: 'Chief Revenue Officer',
      department: 'executive',
      crm_account: 'Vertex Analytics',
      is_primary: true,
    },
    {
      salutation: 'ms',
      first_name: 'Priya',
      last_name: 'Shah',
      email: 'priya.shah@lattice.example.com',
      phone: '+1-617-555-0801',
      title: 'VP of Student Success',
      department: 'operations',
      crm_account: 'Lattice Education',
      is_primary: true,
    },
    {
      salutation: 'mr',
      first_name: 'Marcus',
      last_name: 'Reed',
      email: 'marcus.reed@apexlogistics.example.com',
      phone: '+1-404-555-0901',
      title: 'Director of Commercial Systems',
      department: 'operations',
      crm_account: 'Apex Logistics',
      is_primary: true,
    },
  ]
});

// ─── Leads ────────────────────────────────────────────────────────────
/**
 * Disqualification reasons for the generated `unqualified` demo leads, paired
 * with the note that explains them.
 *
 * `crm_lead.disqualification_reason_required` rejects an unqualified lead that
 * carries no reason, so every seeded unqualified row must supply one — the rows
 * used to carry a budget-flavoured note and no reason at all. Rotated over four
 * values so the demo's disqualification breakdown has more than one bar, and
 * the note always matches the reason it sits next to.
 */
const DISQUALIFICATION_REASONS = [
  { reason: 'no_budget',     note: 'No budget approved for this fiscal year — revisit next planning cycle.' },
  { reason: 'not_a_fit',     note: 'Requirements sit outside what the product covers today.' },
  { reason: 'wrong_persona', note: 'Contact has no say in the buying decision and no path to an owner.' },
  { reason: 'unreachable',   note: 'Six touches across email and phone over four weeks, no response.' },
] as const;

// INSERT-ONCE (`mode: 'ignore'`), like every dataset whose records a person
// works (#2134, #2139); this note is the one full account of why. A
// lead's `status` is the rep's to move, and Convert Lead moves it to
// `converted` together with `is_converted` and the `converted_*` links. Under
// `upsert` the platform re-applies this dataset on every boot (the loader's
// "seed replay" on a dev-server restart) as a system write, comparing only the
// fields declared here: a seeded lead the rep had converted differed on
// `status`, so the replay wrote the seeded value back and left the conversion
// columns it does not declare alone. The lead then read `is_converted: true`
// with its path at its seeded stage, Convert Lead hidden and nothing on the
// page saying it was converted. The converted-lead lock in `lead.hook.ts`
// does not stop it, by design: the replay is a system write.
//
// `ignore` inserts a lead the database lacks and never writes over one it
// holds, so a seeded lead is the rep's from its first boot on. The price, paid
// knowingly: the relative dates below (`next_followup_date`,
// `last_contacted_date`) keep the values of the boot that inserted them, and a
// later edit to a record here reaches only a database that does not hold that
// lead yet. Pinned across a real restart in `test/lead-seed-replay.test.ts`;
// the other insert-once datasets in `test/seed-replay-user-edits.test.ts`.
export const leads = defineSeed(Lead, {
  mode: 'ignore',
  locale: SEED_EN_LOCALES,
  externalId: 'email',
  records: [
    {
      first_name: 'Alice',
      last_name: 'Martinez',
      company: 'NextGen Retail',
      email: 'alice@nextgenretail.example.com',
      phone: '+1-503-555-0600',
      status: 'new',
      lead_source: 'web',
      industry: 'retail',
      rating: 3,
      next_followup_date: cel`daysFromNow(2)`,
      need_type: 'new_implementation',
      estimated_amount: 48000,
    },
    {
      first_name: 'David',
      last_name: 'Kim',
      company: 'EduTech Labs',
      email: 'dkim@edutechlabs.example.com',
      phone: '+1-408-555-0700',
      status: 'contacted',
      lead_source: 'referral',
      industry: 'education',
      rating: 4,
      next_followup_date: cel`daysFromNow(1)`,
      need_type: 'replacement',
      estimated_amount: 36000,
      // A seeded `held` event names this lead, and `event_activity_bubble`
      // stamps `last_contacted_date` with the SEED MOMENT rather than the
      // event's own timestamp — so an authored age here would be overwritten
      // the instant it was written (doctrine rule 2 in `./_shared.ts`). Day
      // granularity is the honest match: the seed writes today's UTC midnight,
      // the bubble writes today's instant, and both render as "today".
      last_contacted_date: cel`today()`,
    },
    {
      first_name: 'Lisa',
      last_name: 'Thompson',
      company: 'CloudFirst Inc',
      email: 'lisa.t@cloudfirst.example.com',
      phone: '+1-206-555-0800',
      status: 'qualified',
      lead_source: 'event',
      industry: 'technology',
      // WHOLE stars only. `lead.hook.ts` rounds its computed score to an
      // integer because "half values rendered inconsistently in the star
      // widget", and the hook leaves an explicitly seeded number alone — so a
      // seeded 4.5 was the one rating in the system the contract could never
      // produce, and it rendered as the broken half-star it was meant to
      // prevent (#591).
      rating: 5,
      next_followup_date: cel`daysFromNow(0)`,
      need_type: 'new_implementation',
      estimated_amount: 120000,
      // Same as David Kim above: a `held` qualification call names this lead.
      last_contacted_date: cel`today()`,
    },
    // ─── Generated demo leads — spread across 6 months for monthly-bucket reports
    // (`LeadInflowByMonthSourceReport`). Each `last_contacted_date` lives in a
    // distinct month / source pair so the matrix has multiple cells populated.
    ...[
      { fn: 'Noah',    ln: 'Patel',    co: 'Vertex Analytics',     src: 'web',         ind: 'technology',   age: 7   },
      { fn: 'Maya',    ln: 'Singh',    co: 'BluePeak Logistics',   src: 'referral',    ind: 'logistics',    age: 14  },
      { fn: 'Owen',    ln: 'Becker',   co: 'Northwind Energy',     src: 'event',       ind: 'energy',       age: 21  },
      { fn: 'Sara',    ln: 'Lopez',    co: 'Helios Solar',         src: 'partner',     ind: 'energy',       age: 28  },
      { fn: 'Leo',     ln: 'Vance',    co: 'CleanCart',            src: 'web',         ind: 'retail',       age: 38  },
      { fn: 'Iris',    ln: 'Okafor',   co: 'PulseHealth',          src: 'cold_call',   ind: 'healthcare',   age: 45  },
      { fn: 'Ravi',    ln: 'Mehta',    co: 'Foundry Robotics',     src: 'event',       ind: 'manufacturing',age: 52  },
      { fn: 'Tess',    ln: 'Brown',    co: 'Lattice Education',    src: 'referral',    ind: 'education',    age: 67  },
      { fn: 'Marco',   ln: 'Ricci',    co: 'Aurora Travel',        src: 'advertisement', ind: 'hospitality',       age: 74  },
      { fn: 'Pia',     ln: 'Anand',    co: 'Citrine Finance',      src: 'partner',     ind: 'finance', age: 81 },
      { fn: 'Jonas',   ln: 'Holt',     co: 'Polar Cargo',          src: 'web',         ind: 'logistics',    age: 95  },
      { fn: 'Anya',    ln: 'Volkov',   co: 'RedOak Realty',        src: 'cold_call',   ind: 'real_estate',  age: 102 },
      { fn: 'Theo',    ln: 'Park',     co: 'Skyline Media',        src: 'advertisement', ind: 'media',        age: 116 },
      { fn: 'Wren',    ln: 'Garcia',   co: 'Maple Bakery Group',   src: 'event',       ind: 'retail', age: 123 },
      { fn: 'Hugo',    ln: 'Dubois',   co: 'Nimbus Aerospace',     src: 'referral',    ind: 'manufacturing',age: 138 },
      { fn: 'Lena',    ln: 'Fischer',  co: 'Granite Insurance',    src: 'partner',     ind: 'finance', age: 145 },
      { fn: 'Kai',     ln: 'Watanabe', co: 'Coral Reef Hotels',    src: 'web',         ind: 'hospitality',       age: 162 },
      { fn: 'Mira',    ln: 'Costa',    co: 'Atlas Construction',   src: 'cold_call',   ind: 'other', age: 175 },
    ].map((l, i) => {
      const domain = `${l.co.toLowerCase().replace(/\s+/g, '')}.example.com`;
      const status = (['new', 'contacted', 'qualified', 'unqualified'] as const)[i % 4];
      return {
        first_name: l.fn,
        last_name: l.ln,
        company: l.co,
        email: `${l.fn.toLowerCase()}.${l.ln.toLowerCase()}@${domain}`,
        phone: `+1-555-01${String(i).padStart(2, '0')}-${String(1000 + i * 7)}`,
        status,
        lead_source: l.src,
        industry: l.ind,
        rating: 1 + ((i * 7) % 5),
        last_contacted_date: celDaysAgo(l.age),
        // What the prospect wants and what it is worth (REQ-0005 acceptance 1),
        // the two columns All Leads shows after the source: blank on every
        // row, they read as a dead column (#2432 row 5). The description
        // below says each one is replacing spreadsheets, so the need is a
        // first CRM or a replacement, alternating.
        need_type: (['replacement', 'new_implementation'] as const)[i % 2],
        estimated_amount: 12_000 + ((i * 9_000) % 150_000),
        // The qualification fields were left blank on every generated lead, so
        // the detail page's Contact / Lead Detail / Description sections had
        // nothing to render (they also drop whatever the highlights strip
        // already shows, so all four collapsed to nothing) and the demo read
        // like a half-finished import.
        title: (['VP Operations', 'Head of IT', 'Director of Sales', 'COO', 'Procurement Lead'] as const)[i % 5],
        mobile: `+1-555-02${String(i).padStart(2, '0')}-${String(2000 + i * 3)}`,
        website: `https://${domain}`,
        annual_revenue: 2_000_000 + ((i * 3_700_000) % 90_000_000),
        number_of_employees: 25 + ((i * 137) % 4_800),
        description:
          `Inbound via ${l.src.replace(/_/g, ' ')}. Evaluating a CRM to replace spreadsheets ` +
          `across their ${l.ind.replace(/_/g, ' ')} operation.`,
        ...(status === 'unqualified'
          ? {
              disqualification_reason: DISQUALIFICATION_REASONS[(i >> 2) % DISQUALIFICATION_REASONS.length].reason,
              notes: DISQUALIFICATION_REASONS[(i >> 2) % DISQUALIFICATION_REASONS.length].note,
            }
          : {}),
      };
    }),
  ]
});

// ─── Line items: the one source of truth for deal value ───────────────
/**
 * Opportunity line items, keyed by the opportunity's name (its seed
 * externalId). Every seeded deal is itemised — before #591 not one was, so the
 * Products related list was empty on every opportunity in the demo and the CPQ
 * story had nothing to show.
 *
 * These sums are AUTHORITATIVE: each opportunity's `amount` below is computed
 * from its lines by `dealValue()` rather than typed in, which is the same
 * answer `opportunity_amount_rollup` computes when a rep touches a line. There
 * is therefore no seeded parent total that a first line-item edit can silently
 * rewrite — the acceptance condition of #591 holds by construction rather than
 * by anyone re-checking the arithmetic.
 *
 * Deriving rather than delegating is deliberate. Letting the rollup own the
 * number would make every seeded `amount` depend on whether hooks fire over
 * seed writes — which the doctrine block above says they do not and a boot log
 * says they do (#617) — and on that hook surviving its own write call (#616).
 * A derived literal is correct under every one of those combinations: if the
 * rollup runs it recomputes the same figure, and if it never runs the figure
 * was already right.
 */
export const OPPORTUNITY_LINES: Record<string, readonly LineSpec[]> = {
  'Acme Platform Upgrade': [
    { product: 'ObjectStack Platform', quantity: 2, unit_price: 50000, discount: 10, description: 'Enterprise edition — NA + EMEA production tenants (multi-year discount).' },
    { product: 'Premium Support', quantity: 1, unit_price: 25000, description: '24×7 premium support with a named TAM.' },
    { product: 'AI Agent Seat (Annual)', quantity: 35, unit_price: 1000, description: 'Agent seats for the Ops organization.' },
  ],
  'Globex Manufacturing Suite': [
    { product: 'ObjectStack Platform', quantity: 1, unit_price: 50000, description: 'Enterprise edition — one shared tenant serving all six manufacturing sites.' },
    { product: 'Admin Training Workshop', quantity: 4, unit_price: 6000, description: 'Four workshop days, one per regional plant cluster.' },
    { product: 'Standard Support', quantity: 1, unit_price: 9000, description: 'Business-hours support for the first year.' },
    { product: 'AI Agent Seat (Annual)', quantity: 12, unit_price: 1000, description: 'Agent seats for the plant operations leads.' },
  ],
  'Wayne Enterprise License': [
    { product: 'ObjectStack Platform', quantity: 20, unit_price: 50000, discount: 15, description: 'Enterprise-wide license, volume discount at 20 tenants.' },
    { product: 'Premium Support', quantity: 4, unit_price: 25000, description: 'Premium support across four business units.' },
    { product: 'AI Agent Seat (Annual)', quantity: 250, unit_price: 1000, description: 'Agent seats for the global revenue organization.' },
  ],
  'Initech Cloud Migration': [
    { product: 'Data Migration Services', quantity: 1, unit_price: 35000, description: 'Migration off the legacy on-premise CRM.' },
    { product: 'Cloud Hosting (Annual)', quantity: 2, unit_price: 12000, description: 'Managed hosting, primary + DR region.' },
    { product: 'Standard Support', quantity: 1, unit_price: 9000, description: 'Business-hours support for the first year.' },
    { product: 'AI Agent Seat (Annual)', quantity: 12, unit_price: 1000, description: 'Agent seats for the service desk.' },
  ],
  'Acme Annual Renewal 2025': [
    { product: 'ObjectStack Platform', quantity: 3, unit_price: 50000, description: 'Renewal of the three production tenants.' },
    { product: 'Premium Support', quantity: 1, unit_price: 25000, description: 'Premium support renewal.' },
    { product: 'AI Agent Seat (Annual)', quantity: 45, unit_price: 1000, description: 'Seat expansion driven by the new EMEA team.' },
  ],
  'Stark Medical Pilot': [
    { product: 'ObjectStack Platform', quantity: 2, unit_price: 50000, description: 'Pilot tenants for two clinical service lines.' },
    { product: 'Standard Support', quantity: 1, unit_price: 9000, description: 'Standard support during the pilot.' },
    { product: 'Admin Training Workshop', quantity: 6, unit_price: 6000, description: 'Six workshop days for the clinical operations admins.' },
  ],
  'Wayne Q1 Expansion': [
    { product: 'ObjectStack Platform', quantity: 6, unit_price: 50000, description: 'Expansion into six additional subsidiaries.' },
    { product: 'Premium Support', quantity: 2, unit_price: 25000, description: 'Premium support for the expanded footprint.' },
    { product: 'AI Agent Seat (Annual)', quantity: 30, unit_price: 1000, description: 'Agent seats for the expansion teams.' },
  ],
  'Globex Training Package': [
    { product: 'Admin Training Workshop', quantity: 10, unit_price: 6000, description: 'Ten workshop days across the plant admin community.' },
    { product: 'AI Agent Seat (Annual)', quantity: 5, unit_price: 1000, description: 'Agent seats for the training sandbox.' },
  ],
  'Initech Phase 1': [
    { product: 'Implementation Services', quantity: 1, unit_price: 75000, description: 'Phase 1 implementation: accounts, contacts, pipeline.' },
    { product: 'Standard Support', quantity: 1, unit_price: 9000, description: 'Standard support for phase 1.' },
    { product: 'AI Agent Seat (Annual)', quantity: 6, unit_price: 1000, description: 'Agent seats for the phase-1 pilot group.' },
  ],
  'Acme Add-on (Lost)': [
    { product: 'Analytics Add-on', quantity: 2, unit_price: 22000, description: 'Marketing analytics for two business units.' },
    { product: 'Integration Connector Pack', quantity: 1, unit_price: 16000, description: 'Marketing-automation connector pack.' },
    { product: 'Sandbox Environment (Annual)', quantity: 2, unit_price: 7500, description: 'Two sandboxes for the marketing build-out.' },
  ],
  'Stark Expansion (Lost)': [
    { product: 'ObjectStack Platform', quantity: 2, unit_price: 50000, description: 'Two additional clinical tenants.' },
    { product: 'Field Service Mobile', quantity: 1, unit_price: 14000, description: 'Field service mobile for the device-servicing team.' },
    { product: 'AI Agent Seat (Annual)', quantity: 6, unit_price: 1000, description: 'Agent seats for the service coordinators.' },
  ],
  'Globex Line Expansion (Lost)': [
    { product: 'ObjectStack Platform', quantity: 2, unit_price: 50000, description: 'Two further production-line tenants.' },
    { product: 'Integration Connector Pack', quantity: 1, unit_price: 16000, description: 'Connector pack for the line-control systems.' },
    { product: 'AI Agent Seat (Annual)', quantity: 8, unit_price: 1000, description: 'Agent seats for the line supervisors.' },
  ],
  'Northwind Field Service Pilot (Lost)': [
    { product: 'Field Service Mobile', quantity: 1, unit_price: 14000, description: 'Field-service mobile for the metering crews.' },
    { product: 'Standard Support', quantity: 1, unit_price: 9000, description: 'Business-hours support during the pilot.' },
    { product: 'AI Agent Seat (Annual)', quantity: 10, unit_price: 1000, description: 'Agent seats for the dispatch desk.' },
  ],
  'Apex Compliance Reporting (Lost)': [
    { product: 'Analytics Add-on', quantity: 1, unit_price: 22000, description: 'Regulatory reporting pack for fleet compliance.' },
    { product: 'Sandbox Environment (Annual)', quantity: 1, unit_price: 7500, description: 'Sandbox for the compliance rule build-out.' },
    { product: 'AI Agent Seat (Annual)', quantity: 6, unit_price: 1000, description: 'Agent seats for the compliance analysts.' },
  ],
  'Northwind Grid Modernization': [
    { product: 'ObjectStack Platform', quantity: 1, unit_price: 50000, description: 'Enterprise edition for grid, field and customer operations.' },
    { product: 'Field Service Mobile', quantity: 1, unit_price: 14000, description: 'Field-service mobile for the grid maintenance crews.' },
    { product: 'Sandbox Environment (Annual)', quantity: 1, unit_price: 7500, description: 'Sandbox for the operational-data assessment.' },
    { product: 'AI Agent Seat (Annual)', quantity: 15, unit_price: 1000, description: 'Agent seats for the control-room pilot.' },
  ],
  'Lattice Student Success Platform': [
    { product: 'ObjectStack Platform (SMB Edition)', quantity: 2, unit_price: 18000, description: 'Student-success tenants for the two pilot colleges.' },
    { product: 'Admin Training Workshop', quantity: 2, unit_price: 6000, description: 'Two workshop days for the student-success advisers.' },
    { product: 'AI Agent Seat (Annual)', quantity: 5, unit_price: 1000, description: 'Agent seats for the advising team.' },
  ],
  'Vertex Analytics Expansion': [
    { product: 'Analytics Add-on', quantity: 2, unit_price: 22000, description: 'Analytics for the sales and marketing teams.' },
    { product: 'Premium Support', quantity: 1, unit_price: 25000, description: 'Premium support for the expanded footprint.' },
    { product: 'AI Agent Seat (Annual)', quantity: 10, unit_price: 1000, description: 'Agent seats for the revenue operations team.' },
  ],
  'Apex Logistics Data Hub': [
    { product: 'ObjectStack Platform', quantity: 1, unit_price: 50000, description: 'Data-hub tenant shared by commercial, operations and finance.' },
    { product: 'Data Migration Services', quantity: 1, unit_price: 35000, description: 'Consolidation of four fragmented commercial systems.' },
    { product: 'AI Agent Seat (Annual)', quantity: 8, unit_price: 1000, description: 'Agent seats for the commercial operations team.' },
  ],
  'Lattice Education Renewal': [
    { product: 'ObjectStack Platform', quantity: 1, unit_price: 50000, description: 'Renewal of the institution-wide tenant.' },
    { product: 'Analytics Add-on', quantity: 1, unit_price: 22000, description: 'Expanded analytics package for the renewal term.' },
    { product: 'AI Agent Seat (Annual)', quantity: 15, unit_price: 1000, description: 'Student-success automation seats.' },
  ],
  'Vertex Enterprise Rollout': [
    { product: 'ObjectStack Platform', quantity: 1, unit_price: 50000, discount: 20, description: 'Phase-one tenant for the first region, with data-residency controls (multi-phase commitment discount).' },
    { product: 'Data Migration Services', quantity: 1, unit_price: 35000, description: 'Phase-one migration of the regional revenue data.' },
    { product: 'Standard Support', quantity: 1, unit_price: 9000, description: 'Business-hours support for phase one.' },
    { product: 'AI Agent Seat (Annual)', quantity: 10, unit_price: 1000, description: 'Agent seats for the first rollout wave.' },
  ],
  // Campaign-attributed wins — see the campaign metrics note below.
  'Lattice Analytics Expansion': [
    { product: 'Analytics Add-on', quantity: 2, unit_price: 22000, description: 'Analytics for admissions and alumni engagement.' },
    { product: 'Admin Training Workshop', quantity: 1, unit_price: 6000, description: 'Analytics enablement day for the institutional-research team.' },
    { product: 'AI Agent Seat (Annual)', quantity: 20, unit_price: 1000, description: 'Agent seats for the admissions team.' },
  ],
  'Wayne Operations Module Rollout': [
    { product: 'ObjectStack Platform', quantity: 2, unit_price: 50000, description: 'Operations tenants for two manufacturing divisions.' },
    { product: 'Standard Support', quantity: 1, unit_price: 9000, description: 'Standard support for the operations rollout.' },
    { product: 'AI Agent Seat (Annual)', quantity: 11, unit_price: 1000, description: 'Agent seats for the operations planners.' },
  ],
  'Vertex Developer Platform Adoption': [
    { product: 'ObjectStack Platform', quantity: 3, unit_price: 50000, description: 'Developer platform tenants for three product teams.' },
    { product: 'Integration Connector Pack', quantity: 1, unit_price: 16000, description: 'Connector pack for the internal data warehouse.' },
    { product: 'Analytics Add-on', quantity: 1, unit_price: 22000, description: 'Product-usage analytics for the platform team.' },
    { product: 'AI Agent Seat (Annual)', quantity: 12, unit_price: 1000, description: 'Agent seats for the developer-experience team.' },
  ],
};

/**
 * `amount` + `expected_revenue` for a seeded deal, both derived from its line
 * items. `expected_revenue` uses opportunity.hook.ts's own expression
 * (`Math.round(amount * probability) / 100`) so the two agree to the cent.
 */
const dealValue = (opportunityName: string, probability: number) => {
  const lines = OPPORTUNITY_LINES[opportunityName];
  if (!lines) throw new Error(`Seed error: no line items authored for opportunity "${opportunityName}"`);
  const amount = linesTotal(lines);
  return { amount, expected_revenue: Math.round(amount * probability) / 100 };
};

// ─── Opportunities ────────────────────────────────────────────────────
// `probability`, `forecast_category` and `expected_revenue` are derived from
// `stage` by opportunity.hook.ts (STAGE_PROBABILITY / STAGE_FORECAST). Hooks
// don't run over seeds, so every row below carries the exact values the hook
// would compute — anything else gets silently rewritten on the first user
// edit (#490).
//
// `stage_entry_date` follows the same rule: the hook stamps it on every insert
// and stage change, so a seeded deal without one is a shape real data never
// has — and it is what the stagnation sweep filters on and what the
// `days_in_stage` FORMULA counts from, so it replaces the old hardcoded
// `days_in_stage` numbers (#489). Open deals carry an age that spans the
// 14-day stale threshold in both directions; settled deals entered their
// closed stage on their close date.
//
// INSERT-ONCE (`mode: 'ignore'`, #2139): a deal's stage, amount and close date
// are the rep's to move. Under `upsert` the next boot wrote the seeded stage
// back over a moved deal, a move `opportunity_stage_progression` forbids (seed
// writes skip it). Mechanism and price: beside `leads` above.
export const opportunities = defineSeed(Opportunity, {
  mode: 'ignore',
  locale: SEED_EN_LOCALES,
  externalId: 'name',
  records: [
    {
      name: 'Acme Platform Upgrade',
      crm_account: 'Acme Corporation',
      ...dealValue('Acme Platform Upgrade', 60),
      stage: 'proposal',
      probability: 60,
      close_date: cel`daysFromNow(30)`,
      type: 'existing_upgrade',
      forecast_category: 'commit',
      lead_source: 'web',
      stage_entry_date: celDaysAgo(12),
      description: `Upgrade from Standard to Enterprise edition for the
NA + EMEA teams. Drivers: (1) AI agent governance becomes a hard
requirement after their internal compliance review, (2) advanced
analytics seats for the Ops org, (3) priority support SLA.`,
      // This sentence used to DATE the workshop itself ("the week of
      // close_date - 14d" => daysFromNow(16)) while the seeded event had it at
      // daysFromNow(6) and a seeded task chased it at daysFromNow(7) — three
      // records, three answers (#1660). The date now lives in exactly ONE
      // place, the `crm_event` row in service.seed.ts, and this prose states
      // only what stays true however that event is scheduled: it is booked,
      // and its invitation has gone out (the attendee builder clamps
      // `invited_date` at daysAgo(0), so a planned event's invite is never in
      // the future). Re-dating the event therefore cannot strand this line.
      // Do not put a date back here, absolute OR relative: a second copy is
      // a second thing to drift.
      next_step: `Send the revised proposal (Enterprise edition, 18-month term, 12% multi-year discount) to Jordan Park by EOW. The AI governance workshop with their compliance team is already booked and the invitation is out.`,
    },
    {
      name: 'Globex Manufacturing Suite',
      crm_account: 'Globex Industries',
      ...dealValue('Globex Manufacturing Suite', 25),
      stage: 'qualification',
      probability: 25,
      close_date: cel`daysFromNow(60)`,
      type: 'new_business',
      forecast_category: 'pipeline',
      lead_source: 'referral',
      stage_entry_date: celDaysAgo(45),
    },
    {
      name: 'Wayne Enterprise License',
      crm_account: 'Wayne Enterprises',
      ...dealValue('Wayne Enterprise License', 80),
      stage: 'negotiation',
      probability: 80,
      close_date: cel`daysFromNow(14)`,
      type: 'new_business',
      forecast_category: 'commit',
      lead_source: 'partner',
      stage_entry_date: celDaysAgo(7),
    },
    {
      name: 'Initech Cloud Migration',
      crm_account: 'Initech Solutions',
      ...dealValue('Initech Cloud Migration', 40),
      stage: 'needs_analysis',
      probability: 40,
      close_date: cel`daysFromNow(45)`,
      type: 'existing_upgrade',
      forecast_category: 'best_case',
      lead_source: 'event',
      stage_entry_date: celDaysAgo(38),
    },
    // ─── Closed Won deals (powers KPIs & revenue trends) ────────────────
    {
      name: 'Acme Annual Renewal 2025',
      crm_account: 'Acme Corporation',
      ...dealValue('Acme Annual Renewal 2025', 100),
      stage: 'closed_won',
      probability: 100,
      close_date: cel`daysAgo(15)`,
      stage_entry_date: cel`daysAgo(15)`,
      type: 'existing_renewal',
      forecast_category: 'closed',
      lead_source: 'partner',
      win_reason: 'relationship',
      // Its Large Deal Approval, granted at the amount it was won at (#3271).
      // 220,000 is over `LARGE_DEAL_AMOUNT`, and a real deal of that size is
      // won only once approved; without these two the demo's one Accepted
      // quote read Print Status "quote_unapproved" on a fresh install and
      // never offered Print Quote (an Accepted quote is frozen, so no later
      // approval reaches it). The two fields the quote's print judgement
      // reads (`quote.approval.hook.ts`), nothing more: no approval request
      // is seeded. Wayne Enterprise License (open, 1,200,000) and Acme
      // Platform Upgrade (open, 150,000) stay unapproved ON PURPOSE, the
      // demo's pending and expired cases; their quotes read
      // "opportunity_unapproved".
      approval_status: 'approved',
      approved_amount: 220000,
      description: `Annual renewal of the Acme Standard subscription, signed two weeks ahead of the renewal date. 22% YoY uplift driven by seat expansion in the new EMEA team. Multi-year option declined this round — they want to see how the platform upgrade lands first.`,
    },
    {
      name: 'Stark Medical Pilot',
      crm_account: 'Stark Medical',
      ...dealValue('Stark Medical Pilot', 100),
      stage: 'closed_won',
      probability: 100,
      close_date: cel`daysAgo(50)`,
      stage_entry_date: cel`daysAgo(50)`,
      type: 'new_business',
      forecast_category: 'closed',
      lead_source: 'event',
      win_reason: 'best_fit',
    },
    {
      name: 'Wayne Q1 Expansion',
      crm_account: 'Wayne Enterprises',
      ...dealValue('Wayne Q1 Expansion', 100),
      stage: 'closed_won',
      probability: 100,
      close_date: cel`daysAgo(95)`,
      stage_entry_date: cel`daysAgo(95)`,
      type: 'existing_upgrade',
      forecast_category: 'closed',
      lead_source: 'web',
      win_reason: 'better_product',
    },
    {
      name: 'Globex Training Package',
      crm_account: 'Globex Industries',
      ...dealValue('Globex Training Package', 100),
      stage: 'closed_won',
      probability: 100,
      close_date: cel`daysAgo(140)`,
      stage_entry_date: cel`daysAgo(140)`,
      type: 'new_business',
      forecast_category: 'closed',
      lead_source: 'referral',
      win_reason: 'better_support',
    },
    {
      name: 'Initech Phase 1',
      crm_account: 'Initech Solutions',
      ...dealValue('Initech Phase 1', 100),
      stage: 'closed_won',
      probability: 100,
      close_date: cel`daysAgo(200)`,
      stage_entry_date: cel`daysAgo(200)`,
      type: 'new_business',
      forecast_category: 'closed',
      lead_source: 'web',
      win_reason: 'better_price',
    },
    // ─── Campaign-attributed wins ───────────────────────────────────────
    // `crm_campaign` is what `campaign_attribution_refresh` counts
    // (`num_opportunities` / `num_won_opportunities` / the summed
    // `actual_revenue`) — on every opportunity insert, update and delete, not
    // once at completion. Before #591 not one opportunity carried it, so those
    // three metrics were structurally zero and every campaign's seeded
    // `actual_revenue` was a number the hook would have overwritten on the
    // first attributed write.
    // These three wins are what make the marketing ROI numbers below TRUE.
    {
      name: 'Lattice Analytics Expansion',
      crm_account: 'Lattice Education',
      primary_contact: 'priya.shah@lattice.example.com',
      crm_campaign: 'Q3 Enterprise Email Nurture',
      ...dealValue('Lattice Analytics Expansion', 100),
      stage: 'closed_won',
      probability: 100,
      close_date: cel`daysAgo(6)`,
      stage_entry_date: cel`daysAgo(6)`,
      type: 'existing_expansion',
      forecast_category: 'closed',
      lead_source: 'email_campaign',
      win_reason: 'best_fit',
      description: 'Analytics package for admissions and alumni engagement, sourced from the enterprise nurture track.',
    },
    {
      name: 'Wayne Operations Module Rollout',
      crm_account: 'Wayne Enterprises',
      primary_contact: 'rwilson@wayne.example.com',
      crm_campaign: 'Operations Platform Launch',
      ...dealValue('Wayne Operations Module Rollout', 100),
      stage: 'closed_won',
      probability: 100,
      close_date: cel`daysAgo(4)`,
      stage_entry_date: cel`daysAgo(4)`,
      type: 'existing_upgrade',
      forecast_category: 'closed',
      lead_source: 'content',
      description: 'Operations module for two manufacturing divisions, closed off the operations-platform launch program.',
      win_reason: 'relationship',
    },
    {
      name: 'Vertex Developer Platform Adoption',
      crm_account: 'Vertex Analytics',
      primary_contact: 'ethan.brooks@vertex.example.com',
      crm_campaign: 'Developer Content Marketing Push',
      ...dealValue('Vertex Developer Platform Adoption', 100),
      stage: 'closed_won',
      probability: 100,
      close_date: cel`daysAgo(6)`,
      stage_entry_date: cel`daysAgo(6)`,
      type: 'existing_expansion',
      forecast_category: 'closed',
      lead_source: 'content',
      description: 'Three product teams adopted the developer platform after the technical content series.',
      win_reason: 'better_product',
    },
    // ─── Closed Lost deals (powers win-rate + loss-reason analytics) ────
    //
    // Five losses across five distinct `loss_reason` values, and every one of
    // them is now MANDATORY rather than decorative: `loss_reason` is
    // `requiredWhen` stage is `closed_lost` (#593), so a seeded lost deal
    // without one is rejected by the engine at seed time — the demo database
    // cannot boot with the empty column that made the loss-reason widget
    // unbuildable in the first place.
    //
    // Their `lead_source` values are chosen so that the sources carrying a loss
    // ALSO carry a win (`web`, `referral`, `content`), plus two sources that
    // only ever lost (`cold_call`, `advertisement`). That is what makes
    // `win_rate_by_lead_source` a real measurement instead of a column of
    // 100%s: three rows where both halves of the ratio move, and two rows that
    // show what an all-loss source looks like.
    {
      name: 'Acme Add-on (Lost)',
      crm_account: 'Acme Corporation',
      ...dealValue('Acme Add-on (Lost)', 0),
      stage: 'closed_lost',
      probability: 0,
      close_date: cel`daysAgo(25)`,
      stage_entry_date: cel`daysAgo(25)`,
      type: 'existing_upgrade',
      forecast_category: 'omitted',
      lead_source: 'cold_call',
      loss_reason: 'timing',
      loss_details: 'Marketing is locked into a 2-year HubSpot contract; the buying window opens when that renews.',
      // This line used to end "Revisit in Q3" — a hand-typed calendar quarter
      // on a record whose `close_date` is `daysAgo(25)`, so the quarter it told
      // a rep to wait for is the one the deal was already lost in, and it
      // contradicted this record's own `loss_details`: a 2-year lock does not
      // reopen inside the quarter the deal closed in (#1712). Same ruling as
      // the `next_step` block above (#1660): no date goes back into this prose,
      // absolute OR relative. The renewal is the anchor that stays true however
      // this record is dated — which is how `loss_details` and the account
      // description already state it.
      description: `Tried to bolt on the Marketing Cloud module via cold outbound. Lost because Acme's marketing org is already on a 2-year HubSpot contract. Revisit when that contract comes up for renewal — that is when the buying window opens.`,
    },
    {
      name: 'Stark Expansion (Lost)',
      crm_account: 'Stark Medical',
      ...dealValue('Stark Expansion (Lost)', 0),
      stage: 'closed_lost',
      probability: 0,
      close_date: cel`daysAgo(60)`,
      stage_entry_date: cel`daysAgo(60)`,
      type: 'new_business',
      forecast_category: 'omitted',
      lead_source: 'advertisement',
      loss_reason: 'no_budget',
      loss_details: 'Capital freeze on non-clinical systems for the rest of the fiscal year.',
    },
    {
      name: 'Globex Line Expansion (Lost)',
      crm_account: 'Globex Industries',
      ...dealValue('Globex Line Expansion (Lost)', 0),
      stage: 'closed_lost',
      probability: 0,
      close_date: cel`daysAgo(35)`,
      stage_entry_date: cel`daysAgo(35)`,
      type: 'existing_expansion',
      forecast_category: 'omitted',
      lead_source: 'referral',
      loss_reason: 'competitor',
      loss_details: 'Incumbent MES vendor bundled the two additional lines into an existing master agreement.',
      description: 'Expansion into two further production lines, lost to the incumbent MES vendor on bundling.',
    },
    {
      name: 'Northwind Field Service Pilot (Lost)',
      crm_account: 'Northwind Energy',
      ...dealValue('Northwind Field Service Pilot (Lost)', 0),
      stage: 'closed_lost',
      probability: 0,
      close_date: cel`daysAgo(80)`,
      stage_entry_date: cel`daysAgo(80)`,
      type: 'new_business',
      forecast_category: 'omitted',
      lead_source: 'web',
      loss_reason: 'price',
      loss_details: 'Per-technician pricing landed ~30% above the budget the operations director had approved.',
      description: 'Field-service pilot for the metering crews, lost on price against a cheaper point solution.',
    },
    {
      name: 'Apex Compliance Reporting (Lost)',
      crm_account: 'Apex Logistics',
      ...dealValue('Apex Compliance Reporting (Lost)', 0),
      stage: 'closed_lost',
      probability: 0,
      close_date: cel`daysAgo(110)`,
      stage_entry_date: cel`daysAgo(110)`,
      type: 'new_business',
      forecast_category: 'omitted',
      lead_source: 'content',
      loss_reason: 'features',
      loss_details: 'No native hours-of-service audit trail; the compliance team could not sign off without it.',
      description: 'Regulatory reporting pack for the fleet compliance team, lost on a missing audit-trail capability.',
    },
    // ─── Curated active pipeline ─────────────────────────────────────
    // Two cards in each active stage make the kanban immediately legible in
    // a customer demo. They also tell a coherent sales story instead of
    // overwhelming the board with anonymous generated rows.
    //
    // PRICED TO STAY DRAGGABLE (#1902). A seeded deal opens no approval (the
    // seed loader writes with `skipTriggers`), but an open deal at or above
    // `LARGE_DEAL_AMOUNT` enters `opportunity_approval` on its first write
    // after the seed (on a demo box, its owner's save in `pnpm demo:staff`),
    // and the approval nodes then hold the record with `lockRecord: true` — on
    // the board that card refuses every drag with `RECORD_LOCKED`. When nine
    // of the ten open deals sat over the line, the one board a demo opens
    // first was frozen. So exactly TWO open deals exhibit the approval flow,
    // one per tier, and both are in the block above: `Acme Platform Upgrade`
    // (manager review only, $100K–$500K) and `Wayne Enterprise License`
    // (manager, then director sign-off, over `HIGH_VALUE_DEAL_AMOUNT`). Every
    // deal in this block is priced under the line, so each active stage keeps
    // at least one card that moves. `test/seed-consistency.test.ts` pins the
    // two by name — re-pricing a deal here over $100K goes red there.
    {
      name: 'Northwind Grid Modernization',
      crm_account: 'Northwind Energy',
      primary_contact: 'olivia.chen@northwind.example.com',
      ...dealValue('Northwind Grid Modernization', 10),
      stage: 'prospecting',
      probability: 10,
      close_date: cel`daysFromNow(72)`,
      type: 'new_business',
      forecast_category: 'pipeline',
      lead_source: 'webinar',
      stage_entry_date: celDaysAgo(4),
      description: 'Northwind is assessing a unified grid-modernization program after an executive webinar.',
      next_step: 'Confirm discovery participants and agree the operational-data assessment scope.',
    },
    {
      name: 'Lattice Student Success Platform',
      crm_account: 'Lattice Education',
      primary_contact: 'priya.shah@lattice.example.com',
      crm_campaign: 'Developer Content Marketing Push',
      ...dealValue('Lattice Student Success Platform', 10),
      stage: 'prospecting',
      probability: 10,
      close_date: cel`daysFromNow(96)`,
      type: 'new_business',
      forecast_category: 'pipeline',
      lead_source: 'content',
      stage_entry_date: celDaysAgo(11),
      description: 'A new student-success initiative sourced from the higher-education content series.',
      next_step: 'Invite the operations sponsor to the discovery workshop.',
    },
    {
      name: 'Vertex Analytics Expansion',
      crm_account: 'Vertex Analytics',
      primary_contact: 'ethan.brooks@vertex.example.com',
      ...dealValue('Vertex Analytics Expansion', 25),
      stage: 'qualification',
      probability: 25,
      close_date: cel`daysFromNow(52)`,
      type: 'existing_expansion',
      forecast_category: 'pipeline',
      lead_source: 'partner',
      stage_entry_date: celDaysAgo(8),
      description: 'Vertex wants to extend the platform from its data team to the full revenue organization.',
      next_step: 'Validate the buying committee, budget owner and expansion timeline.',
    },
    {
      name: 'Apex Logistics Data Hub',
      crm_account: 'Apex Logistics',
      primary_contact: 'marcus.reed@apexlogistics.example.com',
      ...dealValue('Apex Logistics Data Hub', 40),
      stage: 'needs_analysis',
      probability: 40,
      close_date: cel`daysFromNow(38)`,
      type: 'new_business',
      forecast_category: 'best_case',
      lead_source: 'partner',
      stage_entry_date: celDaysAgo(18),
      description: 'Apex is mapping its fragmented commercial systems before committing to a data-hub program.',
      next_step: 'Complete the architecture workshop and quantify the integration backlog.',
    },
    {
      name: 'Lattice Education Renewal',
      crm_account: 'Lattice Education',
      primary_contact: 'priya.shah@lattice.example.com',
      crm_campaign: 'Q3 Enterprise Email Nurture',
      ...dealValue('Lattice Education Renewal', 60),
      stage: 'proposal',
      probability: 60,
      close_date: cel`daysFromNow(24)`,
      type: 'existing_renewal',
      forecast_category: 'commit',
      lead_source: 'email_campaign',
      stage_entry_date: celDaysAgo(6),
      description: 'Renewal proposal adds student-success automation and an expanded analytics package.',
      next_step: 'Review the two-year option with procurement before the executive sponsor meeting.',
    },
    {
      name: 'Vertex Enterprise Rollout',
      crm_account: 'Vertex Analytics',
      primary_contact: 'ethan.brooks@vertex.example.com',
      ...dealValue('Vertex Enterprise Rollout', 80),
      stage: 'negotiation',
      probability: 80,
      close_date: cel`daysFromNow(11)`,
      type: 'existing_expansion',
      forecast_category: 'commit',
      lead_source: 'referral',
      stage_entry_date: celDaysAgo(3),
      description: 'Phase one of an enterprise rollout, negotiated around phased deployment and data-residency requirements.',
      next_step: 'Resolve the final security addendum and confirm the procurement signature date.',
    },
  ]
});

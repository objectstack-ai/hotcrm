// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.
//
// The demo people's expenses, expense reports and travel requests (#3038; D3 a
// on #3036), filed by `scripts/demo-staff.ts` as step 3c.
//
// None of it can be a seed: every row names the person who spent, and a seed
// cannot name a user. So each row is written signed in as its owner, sent with
// the app's own submit action, and decided by its approver through the
// approvals door. ⛔ No status is ever written here: a report that reads
// Approved was approved, and its approval history says by whom.
//
// Filed ONCE. A row is known by its owner and its text, so a later run, on the
// same day or not, writes nothing it finds. A report or request is decided here
// only on its first round: one a person has since recalled, reopened or sent
// again is theirs. The dates are relative to the day the row is filed.
//
// The words are English, as in every other step of the script: a local boot
// loads the English sample data whatever the reader's language
// (objectstack#39021). A seeded record is found under its English or its
// Chinese name.

import { EXPENSE_FINANCE_REVIEW_AMOUNT } from '../../src/sales/objects/_thresholds.js';
import { DEV_ADMIN_KEY } from '../../src/sales/sharing/demo-staffing.js';
import { accounts, accountsZhCN } from '../../src/sales/data/index.js';
import { projects, projectsZhCN } from '../../src/psa/data/index.js';

type Json = Record<string, any>;
type Seed = { records: ReadonlyArray<Json> };

/** The part of the script's `Api` this module uses, signed in as one person. */
export interface DemoSession {
  get(path: string): Promise<{ status: number; json: Json }>;
  post(path: string, body?: Json): Promise<{ status: number; json: Json }>;
  call(method: string, path: string, body?: Json): Promise<{ status: number; json: Json }>;
  query(object: string, filters: unknown[][], fields?: string[]): Promise<Json[]>;
}

/** What a demo story needs from the script; the article votes (`demo-article-votes.ts`) use it too. */
export interface DemoStoryDeps {
  /** The dev admin's session: every lookup, and the project manager's decision. */
  readonly admin: DemoSession;
  /** A demo person's own session, by staffing key (`DEV_ADMIN_KEY` included). */
  readonly as: (key: string) => Promise<DemoSession>;
  /** The user id of a staffing key. */
  readonly idOf: (key: string) => string;
  /** The names a seeded row can carry on this box, read from `field` (default `name`). */
  readonly seedNames: (english: Seed, zh: Seed, name: string, field?: string) => string[];
  /** A refusal's one-line reason, from the server's own answer. */
  readonly refusal: (status: number, json: Json) => string;
  /**
   * Whether the box carries Project Delivery. Without it (the default build,
   * hotcrm#3214) the report on a project, its consultant's, is not filed and
   * not verified. Absent means it does.
   */
  readonly withProjects?: boolean;
}

// ───────────────────────── the story ─────────────────────────

/** `weeks` from this one (last week is -1), on `weekday` (Monday is 1); `'today'` for the day of the run. */
type When = 'today' | { readonly weeks: number; readonly weekday: 1 | 2 | 3 | 4 | 5 };
const on = (weeks: number, weekday: 1 | 2 | 3 | 4 | 5): When => ({ weeks, weekday });

type DemoExpense = {
  readonly name: string;
  readonly category: 'travel' | 'lodging' | 'meals' | 'equipment' | 'other';
  readonly amount: number;
  readonly date: When;
  readonly merchant: string;
  readonly receipt?: string;
  readonly paidBy?: 'company';
  readonly notes?: string;
};

type Decision = { readonly by: string; readonly verdict: 'approve' | 'reject'; readonly comment: string };

type DemoReport = {
  readonly owner: string;
  readonly expenses: readonly DemoExpense[];
  /** The travel request (by `name`) it is filed against: sent with Submit for a Trip. */
  readonly trip?: string;
  /** The seeded project its expenses are on. */
  readonly project?: string;
  /** Its first approver's decision; absent, the report is left waiting. */
  readonly decision?: Decision;
  /** What the approver writes in Review Notes with a rejection. */
  readonly reviewNotes?: string;
  /** Finance marks it paid, with this reference. */
  readonly paid?: { readonly by: string; readonly reference: string };
};

type DemoTrip = {
  readonly owner: string;
  readonly name: string;
  readonly destination: string;
  readonly account: string;
  readonly start: When;
  readonly end: When;
  readonly estimate: number;
  readonly itinerary: string;
  readonly lines: ReadonlyArray<{
    readonly kind: 'flight' | 'train' | 'car' | 'hotel' | 'other';
    readonly origin?: string;
    readonly destination: string;
    readonly start: When;
    readonly end?: When;
    readonly details?: string;
  }>;
  /** Left as a Draft when false. */
  readonly submitted: boolean;
  readonly decision?: Decision;
};

/** Expenses not yet on a report: My Expenses, ready to select and submit. */
const DRAFT_EXPENSES: ReadonlyArray<{ readonly owner: string; readonly expense: DemoExpense }> = [
  {
    owner: 'na_rep',
    expense: {
      name: 'Taxi to the Acme Corporation renewal meeting', category: 'travel', amount: 38.5, date: on(-1, 3),
      merchant: 'Bayline Cab', receipt: 'BC-48213',
    },
  },
  {
    owner: 'na_rep',
    expense: {
      name: 'Lunch with the Acme Corporation purchasing team', category: 'meals', amount: 126.4, date: on(-1, 3),
      merchant: 'Harbor Street Kitchen', receipt: '10482', notes: 'Three people: two from Acme Corporation and me.',
    },
  },
  {
    owner: 'na_rep',
    expense: {
      name: 'Travel adapter and presentation remote', category: 'equipment', amount: 57.9, date: on(-1, 4),
      merchant: 'Mission Office Supply', receipt: 'MOS-7731',
    },
  },
];

const TRIP_TO_LONDON = 'Quarterly review with Lattice Education';

const DEMO_TRIPS: readonly DemoTrip[] = [
  {
    // An approved trip with its legs, and a report filed against it.
    owner: 'eu_rep',
    name: TRIP_TO_LONDON,
    destination: 'London',
    account: 'Lattice Education',
    start: on(2, 2), end: on(2, 4), estimate: 1250,
    itinerary: 'Quarterly review at the customer\'s office on the second day; renewal scope with their operations lead on the third.',
    lines: [
      { kind: 'flight', origin: 'Berlin', destination: 'London', start: on(2, 2), details: 'Morning flight, aisle seat.' },
      { kind: 'hotel', destination: 'London', start: on(2, 2), end: on(2, 4), details: 'Two nights, walking distance from Fenchurch Street.' },
      { kind: 'flight', origin: 'London', destination: 'Berlin', start: on(2, 4), details: 'Evening flight.' },
    ],
    submitted: true,
    decision: { by: 'sales_manager', verdict: 'approve', comment: 'Approved. Please bring the renewal scope back in writing.' },
  },
  {
    // A request waiting in her manager's Inbox.
    owner: 'na_rep',
    name: 'Site visit to the Globex Industries plant',
    destination: 'Chicago',
    account: 'Globex Industries',
    start: on(3, 1), end: on(3, 2), estimate: 980,
    itinerary: 'Walk the assembly line with the operations team, then agree the scope of the next phase.',
    lines: [
      { kind: 'flight', origin: 'San Francisco', destination: 'Chicago', start: on(3, 1) },
      { kind: 'hotel', destination: 'Chicago', start: on(3, 1), end: on(3, 2), details: 'One night near South Wacker Drive.' },
    ],
    submitted: true,
  },
  {
    // A request still being drafted.
    owner: 'na_rep',
    name: 'Pilot planning with Stark Medical',
    destination: 'Toronto',
    account: 'Stark Medical',
    start: on(5, 3), end: on(5, 4), estimate: 1100,
    itinerary: 'Dates still to be confirmed with the clinical team.',
    lines: [],
    submitted: false,
  },
];

/** A share of the finance line, so the large report stays over it wherever the line moves. */
const ofFinanceLine = (share: number): number => Math.round(EXPENSE_FINANCE_REVIEW_AMOUNT * share);

/** In the order they are filed, oldest story first. */
const DEMO_REPORTS: readonly DemoReport[] = [
  {
    // A report paid back by finance.
    owner: 'eu_rep',
    expenses: [
      { name: 'Train to Munich for the discovery visit to Northwind Energy', category: 'travel', amount: 129.8, date: on(-3, 2), merchant: 'Elbe Rail', receipt: 'ER-592031', notes: 'Second class, return.' },
      { name: 'Hotel in Munich, two nights', category: 'lodging', amount: 472, date: on(-3, 4), merchant: 'Hotel Isarblick', receipt: 'IB-20418' },
      { name: 'Meals in Munich, two days', category: 'meals', amount: 118.6, date: on(-3, 4), merchant: 'Various' },
    ],
    decision: { by: 'sales_manager', verdict: 'approve', comment: 'Approved. All within what we agreed for the visit.' },
    paid: { by: 'finance_controller', reference: 'EXP-PAY-0117' },
  },
  {
    // A rejected report whose Review Notes say what to correct.
    // Over the sample client entertainment standard ON PURPOSE (150 a person,
    // `src/expense/data/expense.seed.ts`): 780 for four is 195 each, which is
    // the reason it is turned back.
    owner: 'na_rep',
    expenses: [
      { name: 'Dinner with the Initech Solutions project team', category: 'meals', amount: 780, date: on(-2, 4), merchant: 'The Maritime Room', receipt: '77105', notes: 'Four people.' },
    ],
    decision: { by: 'sales_manager', verdict: 'reject', comment: 'Please list who attended and why this went over the limit, then send it again.' },
    reviewNotes: 'The dinner comes to 195 a person for four people. The client entertainment standard allows 150. The expense does not name who attended.',
  },
  {
    // A report over the finance line, approved by the manager and waiting in the Finance Controller's Inbox.
    owner: 'eu_rep',
    expenses: [
      { name: 'Meeting room hire, Northwind Energy workshop', category: 'other', amount: ofFinanceLine(0.7), date: on(-1, 2), merchant: 'Isar Conference Center', receipt: 'ICC-3390' },
      { name: 'Catering for the Northwind Energy workshop', category: 'meals', amount: ofFinanceLine(0.3), date: on(-1, 2), merchant: 'Marktplatz Catering', receipt: 'MC-1184', notes: 'Lunch and coffee for 16 people.' },
      { name: 'Printed workbooks for the Northwind Energy workshop', category: 'other', amount: ofFinanceLine(0.06), date: on(-1, 1), merchant: 'Druckhaus am Tor', receipt: 'DT-90822' },
    ],
    decision: { by: 'sales_manager', verdict: 'approve', comment: 'Approved. The workshop was agreed with Northwind Energy in advance.' },
  },
  {
    // A report filed against the approved trip, waiting in Reports to Pay.
    // Booked ahead of the trip, so nothing on the report is dated later than today.
    owner: 'eu_rep',
    trip: TRIP_TO_LONDON,
    expenses: [
      { name: 'Return flight, Berlin to London', category: 'travel', amount: 318.4, date: 'today', merchant: 'Spree Air', receipt: 'SA-4471903816', paidBy: 'company' },
      { name: 'Hotel in London, two nights prepaid', category: 'lodging', amount: 590, date: 'today', merchant: 'Fenchurch House Hotel', receipt: 'FH-66204' },
    ],
    decision: { by: 'sales_manager', verdict: 'approve', comment: 'Approved, matches the travel request.' },
  },
  {
    // A report waiting in her manager's Inbox.
    owner: 'na_rep',
    expenses: [
      { name: 'Ride to Palo Alto for the Wayne Enterprises review', category: 'travel', amount: 64.8, date: on(-1, 2), merchant: 'Peninsula Car Service', receipt: 'PCS-20933' },
      { name: 'Working lunch with Wayne Enterprises', category: 'meals', amount: 92.4, date: on(-1, 2), merchant: 'Hanover Deli', receipt: '5567', notes: 'Three people: two from Wayne Enterprises and me.' },
    ],
  },
  {
    // A project expense in the project's cost.
    owner: 'project_consultant',
    project: 'Wayne Operations Module Rollout',
    expenses: [
      { name: 'Hotel for the south hub deployment, two nights', category: 'lodging', amount: 420, date: on(-1, 3), merchant: 'Southgate Inn', receipt: 'SG-11840' },
    ],
    decision: { by: DEV_ADMIN_KEY, verdict: 'approve', comment: 'Approved for the south hub deployment.' },
  },
];

// ───────────────────────── filing it ─────────────────────────

/** The reports this box files: every one, less those on a project where Project Delivery is not installed. */
const reportsFor = (deps: DemoStoryDeps) => DEMO_REPORTS.filter((r) => deps.withProjects !== false || !r.project);

const DAY_MS = 86_400_000;

function dateOf(when: When, now = new Date()): string {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (when === 'today') return new Date(today).toISOString().slice(0, 10);
  const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY_MS;
  return new Date(monday + (when.weeks * 7 + when.weekday - 1) * DAY_MS).toISOString().slice(0, 10);
}

/** Read again until `done`, for at most ten seconds: an approval opens and closes in a flow, just after the click. */
export async function settle<T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
  let value = await read();
  for (let tries = 0; tries < 20 && !done(value); tries++) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    value = await read();
  }
  return value;
}

const ok = (status: number): boolean => status >= 200 && status < 300;

/** What one run wrote, and each refusal it reported and went on from. */
export type DemoExpenseOutcome = { filed: number; submitted: number; decided: number; notes: string[] };

/**
 * File the story above. Idempotent and resumable: a row already there is left
 * as it is, and a run that stopped half way is picked up where it stopped.
 */
export async function fileDemoExpenses(deps: DemoStoryDeps): Promise<DemoExpenseOutcome> {
  const { admin, as, idOf, seedNames, refusal } = deps;
  const out: DemoExpenseOutcome = { filed: 0, submitted: 0, decided: 0, notes: [] };

  const requestsOn = (recordId: string) =>
    admin.query('sys_approval_request', [['record_id', '=', recordId]], ['id', 'status', 'pending_approvers']);
  const one = async (object: string, id: string, fields: string[]) =>
    (await admin.query(object, [['id', '=', id]], fields))[0];

  /** The id of `owner`'s expense, filed now when it is not there. */
  const ensureExpense = async (owner: string, e: DemoExpense, projectId?: string): Promise<Json | undefined> => {
    const fields = ['id', 'crm_expense_report'];
    const found = await admin.query('crm_expense', [['owner_id', '=', idOf(owner)], ['name', '=', e.name]], fields);
    if (found.length > 0) return found[0];
    const { status, json } = await (await as(owner)).post('/api/v1/data/crm_expense', {
      name: e.name,
      category: e.category,
      amount: e.amount,
      expense_date: dateOf(e.date),
      merchant: e.merchant,
      paid_by: e.paidBy ?? 'employee',
      ...(e.receipt ? { receipt_number: e.receipt } : {}),
      ...(e.notes ? { notes: e.notes } : {}),
      ...(projectId ? { crm_project: projectId, is_billable: true } : {}),
    });
    if (!ok(status)) {
      out.notes.push(`${owner} could not file "${e.name}": ${refusal(status, json)}`);
      return undefined;
    }
    out.filed++;
    return { id: json.id };
  };

  /**
   * The approver's decision on a record's FIRST request, through the approvals
   * door, signed in as them. Anything past the first round is left alone.
   */
  const decide = async (object: string, recordId: string, label: string, d: Decision): Promise<void> => {
    const requests = await settle(() => requestsOn(recordId), (r) => r.length > 0);
    if (requests.length === 0) {
      out.notes.push(`no approval opened for ${label}`);
      return;
    }
    if (requests.length > 1 || requests[0]!.status !== 'pending') return;
    const { status, json } = await (await as(d.by)).post(
      `/api/v1/approvals/requests/${String(requests[0]!.id)}/${d.verdict}`,
      { comment: d.comment },
    );
    if (!ok(status)) {
      out.notes.push(`${d.by} could not ${d.verdict} ${label}: ${refusal(status, json)}`);
      return;
    }
    out.decided++;
    // Decided, or on to the finance step: the record moved, or a second request opened.
    await settle(
      async () => (await one(object, recordId, ['status']))?.status !== 'submitted' || (await requestsOn(recordId)).length > 1,
      (moved) => moved,
    );
  };

  for (const { owner, expense } of DRAFT_EXPENSES) await ensureExpense(owner, expense);

  const tripIds = new Map<string, string>();
  for (const trip of DEMO_TRIPS) {
    const person = await as(trip.owner);
    const found = (await admin.query(
      'crm_expense_request',
      [['owner_id', '=', idOf(trip.owner)], ['name', '=', trip.name]],
      ['id', 'status'],
    ))[0];
    let id = found ? String(found.id) : '';
    if (!id) {
      const account = (await admin.query('crm_account', [['name', 'in', seedNames(accounts, accountsZhCN, trip.account)]], ['id']))[0];
      const { status, json } = await person.post('/api/v1/data/crm_expense_request', {
        name: trip.name,
        destination: trip.destination,
        start_date: dateOf(trip.start),
        end_date: dateOf(trip.end),
        estimated_amount: trip.estimate,
        itinerary: trip.itinerary,
        ...(account ? { crm_account: String(account.id) } : {}),
      });
      if (!ok(status)) {
        out.notes.push(`${trip.owner} could not file the request "${trip.name}": ${refusal(status, json)}`);
        continue;
      }
      id = String(json.id);
      out.filed++;
    }
    tripIds.set(trip.name, id);
    const status = String(found?.status ?? 'draft');
    if (status === 'draft' && trip.lines.length > 0
      && (await admin.query('crm_expense_request_line', [['crm_expense_request', '=', id]], ['id'])).length === 0) {
      for (const line of trip.lines) {
        const added = await person.post('/api/v1/data/crm_expense_request_line', {
          crm_expense_request: id,
          kind: line.kind,
          destination: line.destination,
          start_date: dateOf(line.start),
          ...(line.origin ? { origin: line.origin } : {}),
          ...(line.end ? { end_date: dateOf(line.end) } : {}),
          ...(line.details ? { details: line.details } : {}),
        });
        if (!ok(added.status)) out.notes.push(`"${trip.name}" is missing a leg: ${refusal(added.status, added.json)}`);
      }
    }
    if (!trip.submitted) continue;
    if (status === 'draft' && (await requestsOn(id)).length === 0) {
      const sent = await person.post('/api/v1/actions/crm_expense_request/submit_expense_request', { recordId: id });
      if (!ok(sent.status)) {
        out.notes.push(`${trip.owner} could not submit "${trip.name}": ${refusal(sent.status, sent.json)}`);
        continue;
      }
      out.submitted++;
    }
    if (trip.decision) await decide('crm_expense_request', id, `the request "${trip.name}"`, trip.decision);
  }

  for (const report of reportsFor(deps)) {
    const label = `the report with "${report.expenses[0]!.name}"`;
    let projectId: string | undefined;
    if (report.project) {
      const project = (await admin.query('crm_project', [['name', 'in', seedNames(projects, projectsZhCN, report.project)]], ['id']))[0];
      if (!project) {
        out.notes.push(`${report.project} is not on this box, so ${label} was not filed`);
        continue;
      }
      projectId = String(project.id);
    }
    const expenses: Json[] = [];
    for (const e of report.expenses) {
      const filed = await ensureExpense(report.owner, e, projectId);
      if (filed) expenses.push(filed);
    }
    if (expenses.length < report.expenses.length) continue;

    let reportId = String(expenses.find((e) => e.crm_expense_report)?.crm_expense_report ?? '');
    if (!reportId) {
      const tripId = report.trip ? tripIds.get(report.trip) : undefined;
      if (report.trip && !tripId) {
        out.notes.push(`the request "${report.trip}" is not there, so ${label} was not submitted`);
        continue;
      }
      const { status, json } = await (await as(report.owner)).post(
        `/api/v1/actions/crm_expense/${tripId ? 'submit_trip_for_reimbursement' : 'submit_for_reimbursement'}`,
        { params: { _selectedIds: expenses.map((e) => String(e.id)), ...(tripId ? { crm_expense_request: tripId } : {}) } },
      );
      reportId = String(json?.data?.id ?? '');
      if (!ok(status) || !reportId) {
        out.notes.push(`${report.owner} could not submit ${label}: ${refusal(status, json)}`);
        continue;
      }
      out.submitted++;
    }
    if (!report.decision) continue;
    await decide('crm_expense_report', reportId, label, report.decision);

    if (report.reviewNotes || report.paid) {
      const now = await one('crm_expense_report', reportId, ['status', 'review_notes']);
      if (report.reviewNotes && now?.status === 'rejected' && !now.review_notes) {
        const { status, json } = await (await as(report.decision.by)).call(
          'PATCH', `/api/v1/data/crm_expense_report/${reportId}`, { review_notes: report.reviewNotes },
        );
        if (!ok(status)) out.notes.push(`${report.decision.by} could not write Review Notes on ${label}: ${refusal(status, json)}`);
      }
      if (report.paid && now?.status === 'approved') {
        const { status, json } = await (await as(report.paid.by)).post('/api/v1/actions/crm_expense_report/mark_expense_report_paid', {
          recordId: reportId,
          params: { payment_date: dateOf('today'), payment_reference: report.paid.reference },
        });
        if (!ok(status)) out.notes.push(`${report.paid.by} could not mark ${label} as paid: ${refusal(status, json)}`);
      }
    }
  }
  return out;
}

// ───────────────────────── reading it back ─────────────────────────

/**
 * What each person's own lists hold now, read signed in as them and printed
 * whether or not it passes. Returns one failure per list that is empty.
 */
export async function verifyDemoExpenses(deps: DemoStoryDeps): Promise<string[]> {
  const { admin, as, idOf, seedNames } = deps;
  const failures: string[] = [];
  const expect = (who: string, list: string, count: number, floor = 1) => {
    console.log(`   ${who.padEnd(20)} ${list.padEnd(50)} ${count}`);
    if (count < floor) {
      failures.push(`${who}: ${list} holds ${count}, fewer than ${floor}`);
    }
  };
  const mine = (key: string) => ['owner_id', '=', idOf(key)];
  const is = (status: string) => ['status', '=', status];
  /** The person's Inbox: the approvals waiting on them. */
  const inbox = async (key: string): Promise<Json[]> => {
    const { status, json } = await (await as(key)).get(`/api/v1/approvals/requests?status=pending&approverId=${encodeURIComponent(idOf(key))}`);
    return ok(status) ? ((json.data ?? []) as Json[]) : [];
  };

  const rep = await as('na_rep');
  const drafts = await rep.query('crm_expense', [mine('na_rep'), is('draft')], ['id', 'crm_expense_report']);
  expect('na_rep', 'draft expenses on no report', drafts.filter((e) => !e.crm_expense_report).length, DRAFT_EXPENSES.length);
  const own = await rep.query('crm_expense_report', [mine('na_rep')], ['id', 'status', 'review_notes']);
  expect('na_rep', 'submitted reports', own.filter((r) => r.status === 'submitted').length);
  expect('na_rep', 'rejected reports with Review Notes', own.filter((r) => r.status === 'rejected' && r.review_notes).length);
  const requests = await rep.query('crm_expense_request', [mine('na_rep')], ['id', 'status']);
  expect('na_rep', 'draft travel requests', requests.filter((r) => r.status === 'draft').length);
  expect('na_rep', 'submitted travel requests', requests.filter((r) => r.status === 'submitted').length);

  const eu = await as('eu_rep');
  const trips = await eu.query('crm_expense_request', [mine('eu_rep'), is('approved')], ['id']);
  expect('eu_rep', 'approved travel requests', trips.length);
  let legs = 0;
  let against = 0;
  for (const trip of trips) {
    legs += (await eu.query('crm_expense_request_line', [['crm_expense_request', '=', String(trip.id)]], ['id'])).length;
    against += (await eu.query('crm_expense_report', [['crm_expense_request', '=', String(trip.id)]], ['id'])).length;
  }
  expect('eu_rep', 'itinerary lines on them', legs, 2);
  expect('eu_rep', 'reports filed against them', against);

  const managerInbox = await inbox('sales_manager');
  expect('sales_manager', 'expense reports in the Inbox', managerInbox.filter((r) => r.object_name === 'crm_expense_report').length);
  expect('sales_manager', 'travel requests in the Inbox', managerInbox.filter((r) => r.object_name === 'crm_expense_request').length);

  const finance = await as('finance_controller');
  expect('finance_controller', 'Reports to Pay', (await finance.query('crm_expense_report', [is('approved')], ['id'])).length);
  expect('finance_controller', 'paid reports', (await finance.query('crm_expense_report', [is('paid')], ['id'])).length);
  expect(
    'finance_controller', 'expense reports in the Inbox (finance review)',
    (await inbox('finance_controller')).filter((r) => r.object_name === 'crm_expense_report' && r.current_step === 'finance_review').length,
  );

  for (const name of new Set(reportsFor(deps).flatMap((r) => r.project ?? []))) {
    const names = seedNames(projects, projectsZhCN, name);
    // The project's summary settles a beat after the approval. No project on this box: nothing to wait for.
    const project = await settle(
      async () => (await admin.query('crm_project', [['name', 'in', names]], ['actual_expense_cost']))[0],
      (row) => !row || Number(row.actual_expense_cost ?? 0) > 0,
    );
    expect('project_consultant', `Expense Cost of ${name}`, Number(project?.actual_expense_cost ?? 0));
  }
  if (failures.length > 0) {
    failures.push(
      'two likely causes: somebody has since decided or changed the demo expenses by hand, or a rep already had another manager ' +
      '(this script keeps them, so the sales manager cannot decide what that rep submits). `pnpm demo:reset` gives a fresh set',
    );
  }
  return failures;
}

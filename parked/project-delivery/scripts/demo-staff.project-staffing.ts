// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.
//
// PARKED (hotcrm#3214) — not built, not linted, not type-checked.
//
// The demo project staffing step (#3023), cut verbatim out of
// `scripts/demo-staff.ts`, in the order the pieces stood there: the step's
// line in the header comment, `bookingDays`, `ProjectOutcome`,
// `staffProjects`, its call in `main()`, and its checks at the end of
// `main()`. It imported `DemoProjectStaffing` from
// `src/sales/sharing/demo-staffing.ts` and `projects`, `projectsZhCN`,
// `rateCards`, `rateCardsZhCN` from `src/psa/data/index.js`. See
// `parked/project-delivery/README.md`.

//   3b. STAFF THE DEMO PROJECTS (#3023, ruling 7903867312 on #3028): the
//      members `DemoProjectStaffing` names, as `crm_project_member` rows; the
//      hours its rows book, as `crm_time_entry` lines written signed in as that
//      person, which the app files into their weekly timesheet; and last week's
//      timesheet submitted as the person and approved by the project's manager
//      through the approvals door. A seed cannot do it: a member names a person,
//      and the seed loads before any demo person exists;

// ─── next piece ───

/**
 * The weekdays hours are booked on: Monday to Friday of last week, and of this
 * week up to today (UTC), as `YYYY-MM-DD`. This week's days are what My Week
 * lists; last week's give the timesheet a full week behind them.
 */
function bookingDays(now = new Date()): string[] {
  const DAY_MS = 86_400_000;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY_MS;
  const days: string[] = [];
  for (let at = monday - 7 * DAY_MS; at <= today; at += DAY_MS) {
    const weekday = new Date(at).getUTCDay();
    if (weekday >= 1 && weekday <= 5) days.push(new Date(at).toISOString().slice(0, 10));
  }
  return days;
}


// ─── next piece ───

/**
 * One staffed project after step 3b, re-read from the server. `projectId` is
 * empty when the seeded project is not on this box (deleted or renamed on an
 * old one): reported as a failure at the end, like the census, not thrown.
 * `approvedHours` and `actualCost` are what the Project Delivery dashboard
 * reads: approved timesheets only. `notes` are refusals the run reported and
 * went on from (a day it could not book, an approval it could not decide).
 */
type ProjectOutcome = {
  project: string;
  projectId: string;
  members: number;
  entries: number;
  hours: number;
  approvedHours: number;
  actualCost: number;
  budgetUsed: number;
  notes: string[];
};


// ─── next piece ───

/**
 * Step 3b (#3023; ruling 7903867312 on #3028): staff the seeded projects
 * `DemoProjectStaffing` names, book each row's hours signed in as that person,
 * and send the person's timesheet for last week to the project's manager, who
 * approves it through the approvals door.
 *
 * Idempotent, and it never aborts on what an earlier run left: a member already
 * on the project is left as it is; a day that already carries the person's
 * hours books nothing; a timesheet already submitted is not submitted again,
 * and one already approved is left alone. A day the app refuses to book (its
 * week already submitted, say) is reported as a note and the run goes on.
 */
async function staffProjects(api: Api, base: URL, userIdByKey: Map<string, string>): Promise<ProjectOutcome[]> {
  const byProject = new Map<string, typeof DemoProjectStaffing[number][]>();
  for (const row of DemoProjectStaffing) byProject.set(row.project, [...(byProject.get(row.project) ?? []), row]);
  const days = bookingDays();
  const lastMonday = days[0]!;
  const outcomes: ProjectOutcome[] = [];
  for (const [project, rows] of byProject) {
    const found = await api.query('crm_project', [['name', 'in', seedNames(projects, projectsZhCN, project)]], ['id', 'name']);
    if (found.length === 0) {
      outcomes.push({ project, projectId: '', members: 0, entries: 0, hours: 0, approvedHours: 0, actualCost: 0, budgetUsed: 0, notes: [] });
      continue;
    }
    const projectId = String(found[0].id);
    const notes: string[] = [];
    // Every member first, in table order: a timesheet names as approver the
    // manager of the moment it is created, so nobody books before the manager is on.
    for (const row of rows) {
      const person = userIdByKey.get(row.person);
      if (!person) throw new Error(`DemoProjectStaffing names "${row.person}", who is not in DemoOrgStaffing`);
      const already = await api.query('crm_project_member', [['crm_project', '=', projectId], ['person', '=', person]], ['id']);
      if (already.length > 0) continue;
      let rateCard: string | null = null;
      if (row.rateCard) {
        const cards = await api.query('crm_rate_card', [['name', 'in', seedNames(rateCards, rateCardsZhCN, row.rateCard)]], ['id']);
        // A card missing on this box staffs the person at no rate; the cost check at the end reports it.
        rateCard = cards.length ? String(cards[0].id) : null;
      }
      await api.postOk('/api/v1/data/crm_project_member', {
        crm_project: projectId,
        person,
        responsibility: row.responsibility,
        ...(rateCard ? { rate_card: rateCard } : {}),
        is_billable: row.billable,
      });
    }
    for (const row of rows.filter((r) => r.hoursPerWeekday > 0)) {
      const member = DemoOrgStaffing.find((m) => m.key === row.person);
      if (!member) throw new Error(`DemoProjectStaffing books hours for "${row.person}", who is not in DemoOrgStaffing`);
      const person = userIdByKey.get(row.person)!;
      const asPerson = new Api(base);
      await asPerson.signIn(member.email, member.password);
      const booked = await api.query('crm_time_entry', [['crm_project', '=', projectId], ['owner_id', '=', person]], ['entry_date']);
      const bookedDays = new Set(booked.map((e) => String(e.entry_date ?? '').slice(0, 10)));
      for (const day of days) {
        if (bookedDays.has(day)) continue;
        const { status, json } = await asPerson.post('/api/v1/data/crm_time_entry', { crm_project: projectId, entry_date: day, hours: row.hoursPerWeekday });
        if (status < 200 || status >= 300) notes.push(`${member.email} could not book ${day}: ${refusal(status, json)}`);
      }
      if (!row.submitsLastWeek) continue;
      const sheets = await api.query(
        'crm_timesheet',
        [['crm_project', '=', projectId], ['owner_id', '=', person], ['period_start', '=', lastMonday]],
        ['id', 'status'],
      );
      const sheet = sheets[0];
      if (!sheet) {
        notes.push(`${member.email} has no timesheet for the week of ${lastMonday}`);
        continue;
      }
      if (sheet.status === 'draft') {
        // Submitted as the person, as the app's Submit does: the approval opens on that save.
        const { status, json } = await asPerson.call('PATCH', `/api/v1/data/crm_timesheet/${String(sheet.id)}`, { status: 'submitted' });
        if (status < 200 || status >= 300) notes.push(`${member.email} could not submit the week of ${lastMonday}: ${refusal(status, json)}`);
      }
      if (sheet.status === 'approved') continue;
      // The approval opens from a flow on the submit; give it a moment.
      let request: Json | undefined;
      for (let tries = 0; tries < 20 && !request; tries++) {
        request = (await api.query('sys_approval_request', [['record_id', '=', String(sheet.id)], ['status', '=', 'pending']], ['id']))[0];
        if (!request) await new Promise((resolve) => setTimeout(resolve, 500));
      }
      if (!request) {
        notes.push(`no pending approval opened for ${member.email}'s week of ${lastMonday}`);
        continue;
      }
      const { status, json } = await api.post(`/api/v1/approvals/requests/${String(request.id)}/approve`, {
        comment: 'Approved by the project manager (pnpm demo:staff).',
      });
      if (status < 200 || status >= 300) notes.push(`the dev admin could not approve ${member.email}'s week of ${lastMonday}: ${refusal(status, json)}`);
    }
    const members = await api.query('crm_project_member', [['crm_project', '=', projectId]], ['id']);
    const entries = await api.query('crm_time_entry', [['crm_project', '=', projectId]], ['hours']);
    const approved = await api.query('crm_timesheet', [['crm_project', '=', projectId], ['status', '=', 'approved']], ['total_hours']);
    // The project's money settles a beat after the approval: wait for its Labor Cost to move.
    let figures: Json = {};
    for (let tries = 0; tries < 20; tries++) {
      figures = (await api.query('crm_project', [['id', '=', projectId]], ['actual_cost', 'budget_consumed_percent']))[0] ?? {};
      if (approved.length === 0 || Number(figures.actual_cost ?? 0) > 0) break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    outcomes.push({
      project: String(found[0].name),
      projectId,
      members: members.length,
      entries: entries.length,
      hours: entries.reduce((n, e) => n + Number(e.hours ?? 0), 0),
      approvedHours: approved.reduce((n, t) => n + Number(t.total_hours ?? 0), 0),
      actualCost: Number(figures.actual_cost ?? 0),
      budgetUsed: Number(figures.budget_consumed_percent ?? 0),
      notes,
    });
  }
  return outcomes;
}


// ─── next piece ───

  console.log('\n── Staffing the demo projects (#3023) ──');
  const projectOutcomes = await staffProjects(api, base, userIdByKey);
  for (const p of projectOutcomes) {
    if (!p.projectId) {
      console.log(`   ${p.project}: not on this box, so nobody was staffed on it`);
      continue;
    }
    console.log(
      `   ${p.project}: ${p.members} member(s), ${p.entries} time entr${p.entries === 1 ? 'y' : 'ies'} (${p.hours} h); ` +
      `approved ${p.approvedHours} h, Actual Cost ${p.actualCost}, Budget Used ${p.budgetUsed}%`,
    );
    for (const note of p.notes) console.log(`   ↳ ${note}`);
  }


// ─── next piece ───

  // The staffed projects (#3023): each has every member the table names, and
  // one that books hours shows them at a cost, or Project Delivery stays at zero.
  for (const p of projectOutcomes) {
    const rows = DemoProjectStaffing.filter((r) => seedNames(projects, projectsZhCN, r.project).includes(p.project));
    if (!p.projectId) {
      failures.push(`the seeded project "${p.project}" is not on this box, so Project Delivery has no team to show`);
      continue;
    }
    if (p.members < rows.length) {
      failures.push(`${p.project} has ${p.members} member(s), fewer than the ${rows.length} DemoProjectStaffing names`);
    }
    if (rows.some((r) => r.hoursPerWeekday > 0) && p.entries === 0) {
      failures.push(`${p.project} carries no time entry: the hours booked did not land`);
    }
    if (rows.some((r) => r.submitsLastWeek) && (p.approvedHours <= 0 || p.actualCost <= 0)) {
      failures.push(
        `${p.project} has ${p.approvedHours} approved hour(s) and an Actual Cost of ${p.actualCost}: no timesheet ` +
        'was approved, or no rate card priced it, so the Project Delivery dashboard stays at zero',
      );
    }
  }


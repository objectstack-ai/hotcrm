// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.
//
// Demo-org staffing (#640) — give the demo org people, so the position-based
// mechanisms this app ships stop resolving to an empty recipient set.
//
//   pnpm dev            # terminal 1 — leave it running
//   pnpm demo:staff     # terminal 2 — once, against that server
//
// It drives a LOCAL, RUNNING dev server through the platform's own admin
// surfaces. Nothing here ships in the artifact: `objectstack.config.ts` never
// imports this file or the table it reads, which is what makes "a real
// deployment installs none of these people" structural rather than hopeful
// (see the header of `src/sales/sharing/demo-staffing.ts`).
//
// Its steps are all idempotent — rerun it any time, including against a
// half-staffed org. They start once the seed has SETTLED (#2206): a fresh
// `pnpm dev` answers sign-in well before its seed finishes writing, and every
// step below reads what the seed left. See `awaitSeedSettled`.
//
//   0. GIVE THE DEV ADMIN THE APP'S ADMIN SET (#2061): the sets
//      `DemoAdminPermissionSets` names, as `sys_user_permission_set` rows on
//      the signed-in admin. Since 18.0.0 the platform's administrator sets
//      carry no export, so without an app set the dev admin cannot export a
//      list at all (the reasons and the reading are in
//      `src/sales/sharing/demo-staffing.ts`);
//   1. create each person in `DemoOrgStaffing` via
//      POST /api/v1/auth/admin/create-user (better-auth: a REAL, loginable
//      account with a credential and a `sys_member` row — not a raw `sys_user`
//      insert, which ADR-0092's write guard refuses and which would produce an
//      un-loginable row anyway);
//   2. assign the positions they hold (`sys_user_position`), then the manager a
//      row names, through POST /api/v1/auth/admin/set-user-manager, the door
//      Setup's Set Manager uses (#3038, D2 a on #3036);
//   3. HAND THE DEMO BOOK TO THEM (#1759). The platform's seed-ownership claim
//      hands every ownerless seeded row to the FIRST administrator — nothing
//      else can; a seed cannot name a user and the artifact must not know these
//      people — which leaves the whole book on the dev admin. Invisible over an API key (it runs as the human,
//      so `viewAllRecords` applies) and fatal over OAuth, where the agent
//      ceiling admits only what the caller OWNS or holds a share on
//      (objectstack-ai/objectstack#16549). So a demo salesperson asking their
//      agent about the pipeline got 0 opportunities and 0 tasks. This step
//      re-stamps `owner_id` per the routes in `src/sales/sharing/demo-staffing.ts`;
//      `crm_account` is deliberately NOT among them (see step 5), every row goes
//      over through the same write with every control in force, and a row a
//      pending approval holds is left where it is (see `handBookToRoster`).
//      Then the dev admin presses Submit for Approval on each large open deal
//      (hotcrm#3206: a save no longer sends one), so `opportunity_approval`
//      opens, submitted by the dev admin (see `submitLargeDeals`);
//   3b. STAFF THE DEMO PROJECTS (#3023, ruling 7903867312 on #3028): the
//      members `DemoProjectStaffing` names, as `crm_project_member` rows; the
//      hours its rows book, as `crm_time_entry` lines written signed in as that
//      person, which the app files into their weekly timesheet; and last week's
//      timesheet submitted as the person and approved by the project's manager
//      through the approvals door. A seed cannot do it: a member names a person,
//      and the seed loads before any demo person exists;
//   3c. FILE THE DEMO EXPENSES (#3038, D3 a on #3036): expenses, reports and
//      travel requests written, sent and decided as the people themselves
//      (`scripts/lib/demo-expenses.ts`);
//   3d. VOTE ON KNOWLEDGE ARTICLES (#3039, D5 a on #3036): Helpful and Not
//      Helpful, pressed as the people themselves
//      (`scripts/lib/demo-article-votes.ts`);
//   4. RE-EVALUATE every active sharing rule. This step is not optional and is
//      the reason staffing alone was never enough: `plugin-sharing` materialises
//      grants from a record-write hook that returns early on `isSystem` writes,
//      and every seeded row is written with `isSystem: true`. So the seeded
//      accounts carry no grants no matter who holds a position, until a rule is
//      re-evaluated (boot backfill does it too — this just avoids the restart).
//      The rules are listed through `GET /api/v1/sharing/rules`: since
//      18.0.0-next.4 a rule the app declares has no `sys_sharing_rule` row, and
//      its id is its name (objectstack#23952);
//   5. VERIFY, as each demo user, that the three layers actually connect —
//      plus an OWNERSHIP CENSUS over the routed objects, which is the only
//      evidence that speaks to step 3: the reps must still OWN NO ACCOUNT (a
//      share to an owner proves nothing under a `private` OWD, so owning them
//      would delete the territory demonstration), while every routed row must
//      sit on a demo persona (held rows aside) and none of them may hold the lot. Each
//      persona must also read at least one row of every object its row lists
//      under `mustRead` (the finance personas: invoices and payments). It also
//      re-reads the dev admin's resolved sets, which must name every set step 0
//      granted, each person's expense lists, which must not be empty, and the
//      voted articles' counts, which must equal the votes behind them.
//      Exits non-zero if any of that fails.
//
// Flags: --url (default http://localhost:4001, the port `pnpm dev` binds),
//        --admin-email / --admin-password (default the platform's dev-admin
//        seed, which only exists when NODE_ENV=development),
//        --seed-wait SECONDS (default 180): how long to wait for the seed to
//        settle before routing what is there.

import {
  CASE_DESK,
  CASE_DESK_FIELDS,
  caseDeskOf,
  DemoAdminPermissionSets,
  DemoOrgStaffing,
  DemoPipelineOwnership,
  DemoProjectStaffing,
  DEV_ADMIN_KEY,
  LEAD_ACCOUNT_MATCH,
  LEAD_MANAGER_EVERY,
  TERRITORY_OWNER,
  type DemoOwnershipRoute,
  type DemoStaffMember,
} from '../src/sales/sharing/demo-staffing.js';
import { TERRITORY, type Territory } from '../src/sales/objects/_territory.js';
import { OpportunityApprovalFlow } from '../src/sales/flows/opportunity-approval.flow.js';
import { LARGE_DEAL_AMOUNT } from '../src/sales/objects/_thresholds.js';
import * as salesSeeds from '../src/sales/data/index.js';
import * as serviceSeeds from '../src/service/data/index.js';
import { projects, projectsZhCN, rateCards, rateCardsZhCN } from '../src/psa/data/index.js';
import { castDemoVotes, verifyDemoVotes } from './lib/demo-article-votes.js';
import { fileDemoExpenses, verifyDemoExpenses, type DemoStoryDeps } from './lib/demo-expenses.js';

type Json = Record<string, any>;

/**
 * The routed object whose approval this run opens (#2129), read off
 * `opportunity_approval`'s own start node rather than spelled again here.
 *
 * Since hotcrm#3206 that flow fires when Submit for Approval is pressed on an
 * open deal at or above the large-deal line, and the request it opens names
 * the presser as its submitter. Step 3 presses it as the dev admin, after the
 * hand-over (see `submitLargeDeals`). The closing banner reads them back.
 */
const APPROVAL_GATED_OBJECT = String(
  (OpportunityApprovalFlow.nodes.find((n) => n.type === 'start')?.config as { objectName?: unknown } | undefined)
    ?.objectName ?? '',
);

const DEFAULT_URL = 'http://localhost:4001';
/** Seconds `awaitSeedSettled` waits by default. A fresh boot measured ~40 s of seeding after sign-in first answered. */
const DEFAULT_SEED_WAIT_SECONDS = 180;
/** How often `awaitSeedSettled` re-reads the routed objects. */
const SEED_POLL_MS = 2_000;

/** `--flag value` / `--flag=value`, else the env var, else the fallback. */
function arg(name: string, envName: string, fallback: string): string {
  const argv = process.argv.slice(2);
  const eq = argv.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3);
  const i = argv.indexOf(`--${name}`);
  if (i !== -1 && argv[i + 1]) return argv[i + 1];
  return process.env[envName]?.trim() || fallback;
}

/**
 * Refuse anything that is not this machine.
 *
 * The staffing itself is already gated by needing dev-admin credentials, but a
 * mistyped `--url` must fail with a sentence rather than start provisioning
 * accounts somewhere real. Synthetic users in a customer org is the one
 * outcome #640 rules out unconditionally.
 */
function assertLocal(url: string): URL {
  const parsed = new URL(url);
  const loopback = ['127.0.0.1', '[::1]', '::1', '0.0.0.0'];
  if (parsed.hostname !== 'localhost' && !loopback.includes(parsed.hostname)) {
    throw new Error(
      `refusing to staff a non-local server (${parsed.hostname}). These are demo accounts with ` +
      `well-known passwords; they belong on a developer's own dev server and nowhere else. ` +
      `A real deployment staffs its own people through Setup → Users.`,
    );
  }
  // Loopback LITERALS are rewritten to `localhost`, which is not cosmetic:
  // better-auth's default trusted-origin list is `http://localhost:*`, so
  // `--url http://127.0.0.1:4001` answers every auth call with
  // `403 INVALID_ORIGIN` (measured). Same machine, one spelling.
  if (loopback.includes(parsed.hostname)) parsed.hostname = 'localhost';
  return parsed;
}

class Api {
  private cookie = '';
  constructor(private readonly base: URL) {}

  async call(method: string, path: string, body?: Json): Promise<{ status: number; json: Json }> {
    const res = await fetch(new URL(path, this.base), {
      method,
      headers: {
        'Content-Type': 'application/json',
        // better-auth rejects a cross-origin-looking request with
        // INVALID_ORIGIN; the server's own origin is always trusted.
        Origin: this.base.origin,
        ...(this.cookie ? { Cookie: this.cookie } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const setCookie = res.headers.getSetCookie?.() ?? [];
    if (setCookie.length) {
      this.cookie = setCookie.map((c) => c.split(';')[0]).join('; ');
    }
    const text = await res.text();
    let json: Json = {};
    try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }
    return { status: res.status, json };
  }

  get(path: string) { return this.call('GET', path); }
  post(path: string, body: Json = {}) { return this.call('POST', path, body); }

  /** POST, throwing with the server's own message when it is not a 2xx. */
  async postOk(path: string, body: Json = {}): Promise<Json> {
    const { status, json } = await this.post(path, body);
    if (status < 200 || status >= 300) {
      const msg = json?.error?.message ?? json?.error ?? json?.message ?? JSON.stringify(json);
      throw new Error(`POST ${path} → ${status}: ${msg}`);
    }
    return json;
  }

  /** PATCH one record, throwing with the server's own message when it is not a 2xx. */
  async patchOk(object: string, id: string, body: Json): Promise<void> {
    const { status, json } = await this.call('PATCH', `/api/v1/data/${object}/${id}`, body);
    if (status < 200 || status >= 300) {
      const msg = json?.error?.message ?? json?.error ?? json?.message ?? JSON.stringify(json);
      // Planting a record under another user is a TRANSFER, gated on
      // `allowTransfer`; a refusal here means the signed-in account is not an
      // administrator, exactly as `scripts/backfill-owner-id.ts` reports it.
      throw new Error(`PATCH ${object}/${id} → ${status}: ${msg}`);
    }
  }

  /**
   * Rows of `object` matching `filters` (the data API's own query verb).
   *
   * An empty `filters` is sent as NO `filters` key: the query door validates
   * the body against `FindDataRequestSchema`, which refuses `filters: []`
   * (`query.filters` min_items) with 400 "Invalid query request" — the same
   * shape #1999 removed from the back-fill scripts (#2029).
   * `test/backfill-query-bodies.test.ts` runs this script against that schema.
   */
  async query(object: string, filters: unknown[][], fields?: string[]): Promise<Json[]> {
    const json = await this.postOk(`/api/v1/data/${object}/query`, {
      ...(filters.length ? { filters } : {}),
      ...(fields ? { fields } : {}),
      top: 500,
    });
    return (json.records ?? []) as Json[];
  }

  /**
   * Rows of `object`, or the server's REFUSAL — for a read that may legitimately
   * be denied. `query` throws, which aborts the whole run on the first persona
   * the org has not granted the object to; that is a finding to report, not a
   * crash to die on.
   */
  async tryQuery(object: string, fields: string[]): Promise<{ rows: Json[] } | { denied: string }> {
    // No `filters` key: every row, which is what an empty filter meant (see `query`).
    const { status, json } = await this.post(`/api/v1/data/${object}/query`, { fields, top: 500 });
    if (status >= 200 && status < 300) return { rows: (json.records ?? []) as Json[] };
    const msg = json?.error?.message ?? json?.error ?? json?.message ?? JSON.stringify(json);
    return { denied: `${status} ${String(json?.code ?? '')} ${msg}`.trim() };
  }

  /** Sign in and keep the session cookie for every later call. */
  async signIn(email: string, password: string): Promise<Json> {
    this.cookie = '';
    const { status, json } = await this.post('/api/v1/auth/sign-in/email', { email, password });
    if (status !== 200 || !json?.user?.id) {
      throw new Error(
        `sign-in failed for ${email} (${status}: ${json?.message ?? json?.code ?? 'unknown'}). ` +
        `The dev admin exists only on a development server started with \`pnpm dev\` ` +
        `(the platform hard-gates that seed on NODE_ENV=development).`,
      );
    }
    return json.user as Json;
  }
}

/**
 * The natural keys the app SEEDS into each routed object, read off the seed
 * datasets themselves, never counted by hand. They are taken from the seed
 * barrels of the two packages that own every routed object (`src/sales/data`,
 * `src/service/data`) rather than from `CrmSeedData`: that roster sits in
 * `objectstack.composition.ts`, which loads the whole app, and importing it
 * made this script ~5x slower to start. `test/demo-staffing.test.ts` pins that
 * every routed object is seeded from one of the two. Only datasets keyed by one
 * field take part; every routed object's is.
 *
 * Grouped by STORY, one per `Seed.locale` list (#2411): the English datasets
 * and their zh-CN twins are two stories, and a load writes one of them. A
 * server seeds the story of its locale, which this script cannot ask, so the
 * seed has settled when any one story is present and claimed. Mixed into one
 * key set, an English boot waited for the Chinese keys until the deadline.
 */
function seededKeysByStory(): Map<string, Map<string, { field: string; keys: Set<string> }>> {
  const routed = new Set(DemoPipelineOwnership.map((r) => r.object));
  const stories = new Map<string, Map<string, { field: string; keys: Set<string> }>>();
  for (const exported of Object.values({ ...salesSeeds, ...serviceSeeds })) {
    const dataset = exported as { object?: unknown; externalId?: unknown; records?: ReadonlyArray<Json>; locale?: unknown };
    if (typeof dataset.object !== 'string' || !routed.has(dataset.object)) continue;
    if (typeof dataset.externalId !== 'string') continue;
    const story = JSON.stringify(dataset.locale ?? null);
    const out = stories.get(story) ?? new Map<string, { field: string; keys: Set<string> }>();
    const entry = out.get(dataset.object) ?? { field: dataset.externalId, keys: new Set<string>() };
    for (const record of dataset.records ?? []) entry.keys.add(String(record[dataset.externalId]));
    out.set(dataset.object, entry);
    stories.set(story, out);
  }
  return stories;
}

/**
 * Wait until the seed has settled, then let staffing start (#2206).
 *
 * ### Why the run cannot start the moment sign-in answers
 *
 * Measured on 18.0.0, fresh `pnpm dev`: sign-in answered ~30 s into the boot,
 * but the seed overran the platform's inline budget and kept writing in the
 * background ("Seeds: pending — 1 source still writing" on the banner) for
 * ~40 s more — `crm_task` landed at +26 s, `crm_event` at +31 s, `crm_case` at
 * +36 s, and the platform's seed-ownership claim stamped the dev admin on all
 * of it at +39 s. A run started inside that window routed what had landed and
 * nothing else: `crm_task` and `crm_event` "routed no rows at all" (exit 1),
 * and the cases, inserted after the staffing, were round-robined onto the
 * service agent by `case_auto_assign` (the intake round-robin hook then; the
 * platform's `case_intake_assignment` rule since #2395) instead of routed. That is why this wait
 * comes BEFORE step 0, not just before the hand-over.
 *
 * ### What "settled" means here
 *
 * The platform announces settlement only over the IPC channel of a process that
 * spawned `os dev`; a script in a second terminal has no such channel and no
 * HTTP door says it. So the run reads the app's OWN fact instead: every row
 * the app seeds into a routed object is present, and each has an owner.
 * The second half is the platform's claim having run, which happens only when
 * the seed source settles — so a row still ownerless means the claim is yet to
 * come and could re-stamp a row this run is about to hand over.
 *
 * ### Bounded, never fatal on its own
 *
 * On an old box a seeded row may have been deleted or renamed, and then the
 * keys never all turn up. So the wait is bounded by `--seed-wait`, and on
 * timeout it says what is missing and goes on to route what is there; the
 * ownership census at the end still judges the outcome.
 */
async function awaitSeedSettled(api: Api, waitSeconds: number): Promise<void> {
  const stories = [...seededKeysByStory().values()];
  const deadline = Date.now() + waitSeconds * 1000;
  const started = Date.now();
  let lastLine = '';
  for (;;) {
    // The story closest to settled speaks for the wait: an English boot never
    // writes the Chinese rows, and their absence is not a wait.
    let lines: string[] | undefined;
    for (const seeded of stories) {
      const storyLines: string[] = [];
      for (const [object, { field, keys }] of seeded) {
        const rows = await api.query(object, [], ['id', field, 'owner_id']);
        const present = rows.filter((r) => keys.has(String(r[field])));
        const ownerless = present.filter((r) => String(r.owner_id ?? '') === '').length;
        const seen = new Set(present.map((r) => String(r[field]))).size;
        if (seen < keys.size || ownerless > 0) {
          storyLines.push(`${object} ${seen}/${keys.size} seeded rows present${ownerless ? `, ${ownerless} not yet claimed` : ''}`);
        }
      }
      if (lines === undefined || storyLines.length < lines.length) lines = storyLines;
    }
    lines ??= [];
    if (lines.length === 0) {
      const waited = Math.round((Date.now() - started) / 1000);
      console.log(`🌱 seed settled${waited ? ` (waited ${waited}s)` : ''}\n`);
      return;
    }
    const line = lines.join(' · ');
    if (Date.now() >= deadline) {
      console.log(
        `⚠️  seed not settled after ${waitSeconds}s: ${line}. Routing what is there; the ownership ` +
        `census below judges the outcome. (A seeded row deleted or renamed on this box looks the same.)\n`,
      );
      return;
    }
    if (line !== lastLine) console.log(`⏳ waiting for the seed to settle: ${line}`);
    lastLine = line;
    await new Promise((resolve) => setTimeout(resolve, SEED_POLL_MS));
  }
}

type StaffOutcome = {
  member: DemoStaffMember;
  userId: string;
  created: boolean;
  positionsAdded: string[];
  positionsAlready: string[];
};

/**
 * Create the person if they are not there yet; either way return their id.
 *
 * Org membership is not passed: `create-user` binds the new account to the sole
 * organization itself (`sys_member`, role `member`), which is the whole reason
 * this goes through the auth surface rather than the data API.
 */
async function ensureUser(api: Api, member: DemoStaffMember) {
  const existing = await api.query('sys_user', [['email', '=', member.email]], ['id', 'email']);
  if (existing.length > 0) return { userId: String(existing[0].id), created: false };

  const res = await api.postOk('/api/v1/auth/admin/create-user', {
    email: member.email,
    password: member.password,
    name: member.name,
    // Without this the account is stamped must-change-password and every API
    // call answers 403 PASSWORD_EXPIRED — a demo login that cannot demo.
    mustChangePassword: false,
  });
  const userId = res?.data?.user?.id;
  if (typeof userId !== 'string' || !userId) {
    throw new Error(`create-user returned no id for ${member.email}: ${JSON.stringify(res)}`);
  }
  return { userId, created: true };
}

/** Grant every position the row declares, skipping ones already held. */
async function ensurePositions(api: Api, userId: string, member: DemoStaffMember, organizationId: string | null) {
  const held = await api.query('sys_user_position', [['user_id', '=', userId]], ['id', 'position']);
  const heldNames = new Set(held.map((r) => String(r.position)));
  const added: string[] = [];
  for (const position of member.positions) {
    if (heldNames.has(position)) continue;
    await api.postOk('/api/v1/data/sys_user_position', {
      user_id: userId,
      position,
      ...(organizationId ? { organization_id: organizationId } : {}),
    });
    added.push(position);
  }
  return { added, already: member.positions.filter((p) => heldNames.has(p)) };
}

/**
 * Give each person the manager their row names (#3038). `sys_user.manager_id`
 * is written only by the auth surface: the data API refuses it (403, "None of
 * the submitted fields (manager_id) are editable", measured on 19.0.0).
 *
 * A person who already has a manager keeps them, a different one included:
 * somebody set it on this box since. Returns one line per manager set, and one
 * failure per person left with none.
 */
async function ensureManagers(api: Api, userIdByKey: ReadonlyMap<string, string>) {
  const set: string[] = [];
  const failures: string[] = [];
  for (const member of DemoOrgStaffing) {
    if (!member.manager) continue;
    const userId = userIdByKey.get(member.key)!;
    const managerId = userIdByKey.get(member.manager);
    if (!managerId) throw new Error(`${member.email} names manager "${member.manager}", who is not in DemoOrgStaffing`);
    const readManager = async () => {
      const row = (await api.query('sys_user', [['id', '=', userId]], ['id', 'manager_id']))[0];
      return row && String(row.manager_id ?? '');
    };
    if ((await readManager()) === '') {
      await api.postOk('/api/v1/auth/admin/set-user-manager', { userId, managerId });
      set.push(`${member.email} → ${DemoOrgStaffing.find((m) => m.key === member.manager)!.email}`);
    }
    if (!(await readManager())) {
      failures.push(`${member.email} has no manager, so what they submit goes to finance instead of ${member.manager}`);
    }
  }
  return { set, failures };
}

/**
 * Step 0 (#2061): grant the dev admin every set `DemoAdminPermissionSets`
 * names, skipping ones it already holds.
 *
 * The row names the set, the user, an end date and a reason: the server stamps
 * the writer's organization on it, as it does on the platform's own admin grants.
 */
async function ensureAdminPermissionSets(api: Api, adminId: string) {
  const held = await api.query('sys_user_permission_set', [['user_id', '=', adminId]], ['id', 'permission_set']);
  const heldNames = new Set(held.map((r) => String(r.permission_set)));
  const wanted = DemoAdminPermissionSets.map((g) => g.permissionSet);
  const added: string[] = [];
  for (const permissionSet of wanted) {
    if (heldNames.has(permissionSet)) continue;
    // A permission set given to a person directly states its end and its
    // reason (plugin-security `grant-exception-terms`, spec 19.1): the demo
    // grant lasts a year, which outlives any demo database.
    await api.postOk('/api/v1/data/sys_user_permission_set', {
      user_id: adminId,
      permission_set: permissionSet,
      valid_until: new Date(Date.now() + 365 * 24 * 3_600_000).toISOString(),
      reason: 'Demo staffing (scripts/demo-staff.ts, #2061): the dev admin acts as every demo role.',
    });
    added.push(permissionSet);
  }
  return { added, already: wanted.filter((p) => heldNames.has(p)) };
}

/**
 * The dev admin's sets as the server RESOLVES them, re-read rather than taken
 * from step 0's writes: a grant row that resolves to nothing (a misspelt name,
 * a set the activation ledger switched off) is stored fine and grants nothing.
 */
async function verifyAdminSets(api: Api): Promise<string[]> {
  const { status, json } = await api.get('/api/v1/auth/me/permissions');
  if (status !== 200) return [`GET /api/v1/auth/me/permissions → ${status} for the dev admin`];
  const resolved = new Set(((json.permissionSets ?? []) as unknown[]).map(String));
  console.log(`   the dev admin resolves [${[...resolved].join(', ')}]`);
  return DemoAdminPermissionSets.filter((g) => !resolved.has(g.permissionSet)).map(
    (g) => `the dev admin's ${g.permissionSet} grant does not resolve, so this stays off: ${g.demonstrates}`,
  );
}

/**
 * Re-materialise the grants of every active rule.
 *
 * The rules come from the sharing door, `GET /api/v1/sharing/rules`, which
 * lists the rules the app declares beside any the organization authored.
 * `sys_sharing_rule` holds only the latter: since 18.0.0-next.4 plugin-sharing
 * reads a declared rule from the registry and writes no row for it, and its id
 * is its name (objectstack#23952). `POST /sharing/rules/:idOrName/evaluate` is
 * diff-based: it grants what now matches, revokes what no longer does, and is
 * safe to run repeatedly.
 */
async function evaluateRules(api: Api) {
  const { status, json } = await api.get('/api/v1/sharing/rules?activeOnly=true');
  if (status !== 200 || !Array.isArray(json.data)) {
    throw new Error(`GET /api/v1/sharing/rules → ${status}: ${JSON.stringify(json).slice(0, 300)}`);
  }
  const rules = json.data as Json[];
  const results: Array<{ name: string; matched: number; users: number; created: number; revoked: number }> = [];
  for (const rule of rules) {
    const out = await api.postOk(`/api/v1/sharing/rules/${encodeURIComponent(String(rule.id ?? rule.name))}/evaluate`);
    results.push({
      name: String(rule.name),
      matched: Number(out.matchedRecords ?? 0),
      users: Number(out.expandedUsers ?? 0),
      created: Number(out.grantsCreated ?? 0),
      revoked: Number(out.grantsRevoked ?? 0),
    });
  }
  return results;
}

/** One routed object after the re-stamp. */
type OwnershipOutcome = {
  route: DemoOwnershipRoute;
  /** rowId → the owner this run settled on: the routed one, or the one it left alone. */
  settled: Map<string, string>;
  /** rowId → the owner it keeps: rows under a PENDING APPROVAL, which no edit may reach (see below). */
  held: Map<string, string>;
  written: number;
  leftAlone: number;
};

/**
 * Deal the leads no account matches (#3023, ruling 7903867312 on #3028), the
 * way the app's own intake would (`lead.assignment-rule.ts`, least loaded): in
 * seeded-email order, each to the rep owning the fewest leads so far, the first
 * in `TERRITORY_OWNER` order on a tie, and every `LEAD_MANAGER_EVERY`th to the
 * manager. `owned` is what this route has settled so far, the company-matched
 * leads and any left with a live owner included, so a rep's matched leads count
 * toward their load. Returns `rowId → owner`.
 */
function dealUnmatched(
  rows: Json[],
  owned: ReadonlyMap<string, string>,
  staffKeyFor: (key: string) => string,
): Map<string, string> {
  const reps = [TERRITORY_OWNER[TERRITORY.NA], TERRITORY_OWNER[TERRITORY.EMEA]].map(staffKeyFor);
  const manager = staffKeyFor(TERRITORY_OWNER[TERRITORY.OTHER]);
  const load = new Map(reps.map((r) => [r, [...owned.values()].filter((o) => o === r).length]));
  const dealt = new Map<string, string>();
  const ordered = [...rows].sort((a, b) => String(a.email ?? '').localeCompare(String(b.email ?? '')));
  ordered.forEach((row, i) => {
    let owner = manager;
    if ((i + 1) % LEAD_MANAGER_EVERY !== 0) {
      owner = reps.reduce((best, r) => (load.get(r)! < load.get(best)! ? r : best));
      load.set(owner, load.get(owner)! + 1);
    }
    dealt.set(String(row.id), owner);
  });
  return dealt;
}

/**
 * Hand the seeded demo book to the roster — the fix for #1759.
 *
 * ⛔ Not a mass update and not a security change. Ownership is the ONE thing
 * that moves: no profile, permission set or sharing rule is touched, because
 * the agent ceiling that produced the zeros is the platform behaving
 * correctly. A row goes to whoever owns its account's TERRITORY, and a row
 * whose account cannot be resolved goes to the manager — so each identity ends
 * up with a SUBSET, which is the demonstration. A case goes to its service
 * desk instead (`CASE_DESK`, #2206). `crm_account` is not routed at all; see
 * `DemoPipelineOwnership`.
 *
 * ### What it claims, and what it deliberately does not
 *
 * Only rows sitting on the DEV ADMIN or on nobody. Those two states are the
 * seed book: the platform's seed-ownership claim stamps the first administrator
 * onto everything it finds ownerless once the seed settles, and anything it has
 * not reached yet is still null. A row some LIVE
 * WORKFLOW has already assigned is left exactly where it is — measured on a
 * staffed box, the SLA sweep escalates cases and the escalation hook hands the
 * resulting tasks to the service manager, and re-routing those by territory
 * would overwrite the app demonstrating itself.
 *
 * ### Every row goes over with its controls on, then the dev admin submits the large deals
 *
 * The seed prices exactly two open deals over the large-deal line on purpose
 * (`Acme Platform Upgrade`, `Wayne Enterprise License`, see
 * `src/sales/data/sales.seed.ts`). A seeded row opens no approval: the seed
 * loader writes with `skipTriggers`, so a fresh box has 0
 * `sys_approval_request` rows when this runs. Before hotcrm#3206
 * `opportunity_approval` fired on the first later update of such a deal, and
 * this step's PATCH was that write. Since hotcrm#3206 no save sends a deal for
 * approval: `submitLargeDeals` presses Submit for Approval on each, so each of
 * the two requests names the dev admin as submitter and waits on the sales
 * manager at `manager_review`. The deal is not locked while it waits.
 *
 * Until 18.0.0-next.3 these deals went over through the import door with
 * `runAutomations: false`, and each new owner then saved their deal, so the
 * request named the rep (#2129). Since 18.0.0-next.4 the import door refuses
 * that opt-out to every caller but the system principal, administrators
 * included (objectstack#24348). A recall does not restore the old outcome
 * either. Measured on 18.0.0-next.5: after the dev admin recalls the request
 * the hand-over opened, the deal is unlocked, but its `approval_status` reads
 * `recalled`, and `opportunity_approval` enters only from `not_required`, so
 * the rep's next save opens nothing. The rep cannot take the deal themselves:
 * before the hand-off they cannot read it (`crm_opportunity` is `private`, no
 * rule shares it with a rep), and reps hold no `allowTransfer`.
 *
 * A row under a PENDING APPROVAL is left where it is, and reported as held
 * rather than routed (#2029). On a rerun before the request is decided, an
 * approval node with `lockRecord: true` makes the platform refuse every edit
 * to the record, the dev admin's ownership write included (409, "locked while
 * an approval is in progress"); the Large Deal Approval no longer locks
 * (hotcrm#3206), and its rows are held all the same, so the request's deal
 * keeps the owner it was submitted under. Decide the approval and run the
 * script again to hand the row over.
 *
 * That also makes the run idempotent and order-independent: correct whether
 * that claim has already run or has not run yet, and a
 * second pass over a converged org writes nothing.
 */
async function handBookToRoster(
  api: Api,
  userIdByKey: Map<string, string>,
  adminId: string,
): Promise<OwnershipOutcome[]> {
  // The account hook stores a declared `territory` (never a country string —
  // `src/sales/objects/_territory.ts`), so this reads the same value the sharing
  // rules match on rather than re-deriving one.
  const accountRows = await api.query('crm_account', [], ['id', 'territory', LEAD_ACCOUNT_MATCH.accountField]);
  const territoryOf = new Map(accountRows.map((a) => [String(a.id), String(a.territory ?? '')]));
  // A lead reaches a territory through the account its company matches, on the
  // two match keys lead conversion compares (#3023, `LEAD_ACCOUNT_MATCH`).
  const territoryOfMatchKey = new Map(
    accountRows
      .filter((a) => String(a[LEAD_ACCOUNT_MATCH.accountField] ?? '') !== '')
      .map((a) => [String(a[LEAD_ACCOUNT_MATCH.accountField]), String(a.territory ?? '')]),
  );

  /** The user id of a demo staff `key`, which every route ends on. */
  const staffKeyFor = (key: string): string => {
    const userId = userIdByKey.get(key);
    if (!userId) throw new Error(`ownership routing names demo staff key "${key}", who is not in DemoOrgStaffing`);
    return userId;
  };
  const ownerFor = (territory: string | undefined): string =>
    staffKeyFor(TERRITORY_OWNER[(territory ?? '') as Territory] ?? TERRITORY_OWNER[TERRITORY.OTHER]);

  // The records a pending approval holds, as `object:id` (see the note above).
  const pending = await api.query('sys_approval_request', [['status', '=', 'pending']], ['object_name', 'record_id']);
  const underApproval = new Set(pending.map((r) => `${String(r.object_name)}:${String(r.record_id)}`));

  const outcomes: OwnershipOutcome[] = [];
  for (const route of DemoPipelineOwnership) {
    const fields = [
      'id',
      'owner_id',
      ...(route.by === 'territory'
        ? (route.accountField ? [route.accountField] : [])
        : route.by === 'company_account' ? [LEAD_ACCOUNT_MATCH.leadField, 'email'] : CASE_DESK_FIELDS),
    ];
    const rows = await api.query(route.object, [], fields);
    const settled = new Map<string, string>();
    const held = new Map<string, string>();
    let written = 0;
    let leftAlone = 0;
    /** Rows no account matches, dealt after the loop (`dealUnmatched`). */
    const unmatched: Json[] = [];
    for (const row of rows) {
      const id = String(row.id);
      const current = String(row.owner_id ?? '');
      if (current !== '' && current !== adminId) {
        settled.set(id, current);
        leftAlone++;
        continue;
      }
      if (underApproval.has(`${route.object}:${id}`)) {
        held.set(id, current);
        continue;
      }
      let wanted: string;
      if (route.by === 'territory') {
        const accountId = route.accountField ? row[route.accountField] : undefined;
        wanted = ownerFor(accountId ? territoryOf.get(String(accountId)) : undefined);
      } else if (route.by === 'company_account') {
        const key = String(row[LEAD_ACCOUNT_MATCH.leadField] ?? '');
        const territory = key ? territoryOfMatchKey.get(key) : undefined;
        if (!territory) {
          unmatched.push(row);
          continue;
        }
        wanted = ownerFor(territory);
      } else {
        wanted = staffKeyFor(CASE_DESK[caseDeskOf(row)]);
      }
      settled.set(id, wanted);
      await api.patchOk(route.object, id, { owner_id: wanted });
      written++;
    }
    for (const [id, wanted] of dealUnmatched(unmatched, settled, staffKeyFor)) {
      settled.set(id, wanted);
      await api.patchOk(route.object, id, { owner_id: wanted });
      written++;
    }
    outcomes.push({ route, settled, held, written, leftAlone });
  }
  return outcomes;
}

/**
 * Press Submit for Approval, as the dev admin, on each open deal at or above
 * the large-deal line that is neither pending nor approved (hotcrm#3206).
 * Through the action door, as the record page's button does, so the request
 * names the dev admin as submitter. A deal the button refuses is reported, not
 * retried; a rerun finds the requests already pending and presses nothing.
 */
async function submitLargeDeals(api: Api): Promise<{ submitted: string[]; refused: string[] }> {
  const deals = await api.query(APPROVAL_GATED_OBJECT, [['amount', '>=', LARGE_DEAL_AMOUNT]], ['id', 'name', 'stage', 'approval_status']);
  const submitted: string[] = [];
  const refused: string[] = [];
  for (const deal of deals) {
    if (String(deal.stage).startsWith('closed_')) continue;
    if (deal.approval_status === 'pending' || deal.approval_status === 'approved') continue;
    const { status, json } = await api.post(`/api/v1/actions/${APPROVAL_GATED_OBJECT}/submit_opportunity_approval`, { recordId: String(deal.id) });
    if (status >= 200 && status < 300) submitted.push(String(deal.name));
    else refused.push(`${String(deal.name)}: ${status} ${json?.error?.message ?? json?.message ?? ''}`.trim());
  }
  return { submitted, refused };
}

/**
 * The PENDING approval requests on {@link APPROVAL_GATED_OBJECT}, re-read from
 * the server for the closing banner: this run's (step 3 submitted them) and
 * an earlier run's alike. Nothing here approves or rejects one.
 */
async function readPendingApprovals(api: Api): Promise<Json[]> {
  return api.query(
    'sys_approval_request',
    [['status', '=', 'pending'], ['object_name', '=', APPROVAL_GATED_OBJECT]],
    ['id', 'object_name', 'record_id', 'submitter_id', 'pending_approvers', 'current_step'],
  );
}

/**
 * The ownership census — the evidence #1759 actually turns on.
 *
 * ⚠️ It counts rows each identity OWNS, and that is deliberate rather than
 * lazy. Signing in and listing would measure the HUMAN path, where
 * `viewAllRecords` applies and the sales manager reads all 23 opportunities
 * whether or not this script ever ran — the exact reading that hid the defect
 * for months. The agent ceiling admits what the caller owns or holds a share
 * on, so ownership is what moved and ownership is what is counted.
 *
 * Re-READ from the server rather than reported from the plan: a census printed
 * off the intent would stay green through a PATCH that silently did nothing.
 * It judges only the rows this run settled, by id. Rows that APPEAR while it
 * runs — the scheduled sweeps do create some — are reported on their own line
 * and never counted as a disagreement, because a census that failed on the app
 * doing its job would be a broken instrument, not a finding. Rows held by a
 * pending approval (`held`) are counted on their own column for the same
 * reason: the approval is the app doing its job.
 */
async function ownershipCensus(
  api: Api,
  outcomes: OwnershipOutcome[],
  roster: ReadonlyArray<{ userId: string; email: string }>,
  adminId: string,
): Promise<string[]> {
  const failures: string[] = [];
  const nameOf = (userId: string) =>
    roster.find((r) => r.userId === userId)?.email ?? (userId === adminId ? 'the dev admin' : userId);
  // Wide enough for the longest persona handle (`finance.controller` is 18), so columns never run together.
  const w = Math.max(16, ...roster.map((r) => r.email.split('@')[0].length + 2));
  const ownedOverall = new Map<string, number>();
  let grandTotal = 0;

  console.log(
    `   ${'object'.padEnd(18)}${'routed'.padStart(7)}` +
    `${roster.map((r) => r.email.split('@')[0].padStart(w)).join('')}` +
    `${'dev admin'.padStart(w)}${'nobody'.padStart(8)}${'held'.padStart(6)}${'new'.padStart(6)}`,
  );

  for (const { route, settled, held } of outcomes) {
    const rows = await api.query(route.object, [], ['id', 'owner_id']);
    const ownerById = new Map(rows.map((r) => [String(r.id), String(r.owner_id ?? '')]));
    const observed = new Map<string, number>();
    const wrong: string[] = [];
    for (const [id, wanted] of settled) {
      const got = ownerById.get(id);
      if (got === undefined) {
        wrong.push(`${id} is gone from ${route.object}`);
        continue;
      }
      observed.set(got, (observed.get(got) ?? 0) + 1);
      ownedOverall.set(got, (ownedOverall.get(got) ?? 0) + 1);
      grandTotal++;
      if (got !== wanted) wrong.push(`${id}: expected ${nameOf(wanted)}, found ${nameOf(got)}`);
    }
    const admin = observed.get(adminId) ?? 0;
    const ownerless = observed.get('') ?? 0;

    console.log(
      `   ${route.object.padEnd(18)}${String(settled.size).padStart(7)}` +
      `${roster.map((r) => String(observed.get(r.userId) ?? 0).padStart(w)).join('')}` +
      `${String(admin).padStart(w)}${String(ownerless).padStart(8)}${String(held.size).padStart(6)}` +
      `${String(rows.filter((r) => !settled.has(String(r.id)) && !held.has(String(r.id))).length).padStart(6)}`,
    );

    // Guard the guard: an object with no routed rows balances trivially and
    // proves nothing, so its clean-looking line above is not a pass.
    if (settled.size === 0) {
      failures.push(`${route.object} routed no rows at all — its line above is vacuous, not clean`);
      continue;
    }
    if (wrong.length > 0) {
      failures.push(
        `${route.object}: ${wrong.length} row(s) did not land where they were sent — a PATCH ` +
        `reported success and changed nothing, or something re-claimed them. ${wrong.slice(0, 5).join('; ')}`,
      );
    }
    if (admin > 0) {
      failures.push(
        `${route.object}: the dev admin still owns ${admin} routed row(s), so a demo salesperson's ` +
        `agent session still cannot see them (#1759).`,
      );
    }
    if (ownerless > 0) {
      failures.push(
        `${route.object}: ${ownerless} routed row(s) are owned by NOBODY — under a private OWD such ` +
        `a row is editable by no one at all, admin included.`,
      );
    }
  }

  // The routed book must be SPLIT. Handing every row to one demo user would
  // replace "sees 0" with "sees all" and lose the demonstration that row-level
  // security is on at all.
  const holders = roster.filter((r) => (ownedOverall.get(r.userId) ?? 0) > 0);
  if (holders.length < 2) {
    failures.push(
      `the whole routed book sits on ${holders.length} identity — the identity-switch demo needs a ` +
      `SUBSET per person, not everything on one desk`,
    );
  }
  for (const holder of holders) {
    if ((ownedOverall.get(holder.userId) ?? 0) === grandTotal) {
      failures.push(`${holder.email} owns every routed row (${grandTotal}) — that is "sees all", not a subset`);
    }
  }
  return failures;
}

/**
 * The point of the whole exercise, asserted rather than assumed: each demo user
 * signs in and reads the accounts, and none of them may OWN what they were
 * granted (a share to the owner proves nothing — the OWD baseline already
 * admits them).
 */
async function verify(base: URL, outcomes: StaffOutcome[], adminAccounts: Json[]): Promise<string[]> {
  const failures: string[] = [];
  // Report the TERRITORY, which is what the rules actually match since #639,
  // with the country it was classified from beside it — a diagnostic that named
  // only the country would stay plausible while the classification was broken.
  const territoryOf = (name: string) => {
    const account = adminAccounts.find((a) => a.name === name);
    return `${String(account?.territory ?? '??')}/${String(account?.billing_country ?? '??')}`;
  };

  for (const { member, userId } of outcomes) {
    const asUser = new Api(base);
    await asUser.signIn(member.email, member.password);
    const read = await asUser.tryQuery('crm_account', ['id', 'name', 'territory', 'billing_country', 'owner_id']);
    if ('denied' in read) {
      // Reported, not thrown. A persona the org opens no CRM object to is a real
      // defect in the staffing — and dying here would take the ownership census
      // below down with it, which is the one reading that speaks to #1759.
      failures.push(
        `${member.email} cannot read crm_account AT ALL (${read.denied}). Their positions bind no ` +
        `permission set that grants the object, and the additive member baseline does not open it ` +
        `either — so this demo persona sees an empty app, whatever is shared with them.`,
      );
      continue;
    }
    const rows = read.rows;
    const names = rows.map((r) => String(r.name)).sort();
    const territories = [...new Set(names.map(territoryOf))].sort();
    console.log(`   ${member.email} sees ${rows.length} account(s): ${names.join(', ') || '—'}`);
    console.log(`     territory/country: [${territories.join(', ')}]`);

    // The surfaces a persona exists to show (the table's `mustRead`): each must
    // answer this user with at least one row, or the persona demonstrates nothing.
    for (const object of member.mustRead ?? []) {
      const surface = await asUser.tryQuery(object, ['id']);
      const count = 'denied' in surface ? 0 : surface.rows.length;
      console.log(`     ${object}: ${'denied' in surface ? `denied (${surface.denied})` : `${count} row(s)`}`);
      if (count === 0) {
        failures.push(
          `${member.email} reads no ${object} row` +
          `${'denied' in surface ? ` (${surface.denied})` : ''} — the surface this persona exists to show is empty for them.`,
        );
      }
    }

    const owned = rows.filter((r) => String(r.owner_id ?? '') === userId).map((r) => String(r.name));
    if (owned.length > 0) {
      failures.push(
        `${member.email} OWNS ${owned.join(', ')} — a share to a record's owner demonstrates ` +
        `nothing, because the private OWD baseline already admits the owner. Ownership belongs ` +
        `to the seed-ownership claim's first administrator; staffing must not move it.`,
      );
    }
    if (member.positions.includes('crm_na_sales_team') || member.positions.includes('crm_eu_sales_team')) {
      if (rows.length === 0) {
        failures.push(
          `${member.email} holds a territory position but reads no account at all — the rule ` +
          `matched nothing, or no grant was materialised for it.`,
        );
      }
      // Checked against the TERRITORY the rules match, read straight off the
      // rows. This used to hold its own copy of the country lists — an eighth
      // place the mapping was written down, in a script nobody re-reads when a
      // country is added (#639). There is no list here now: the recipient's
      // position names one territory value, and every row they can read must
      // carry it.
      const wanted = member.positions.includes('crm_na_sales_team') ? 'na' : 'emea';
      const strays = rows
        .filter((r) => String(r.territory ?? '') !== wanted)
        .map((r) => `${String(r.name)}: ${String(r.territory ?? 'none')}`);
      if (strays.length > 0) {
        failures.push(
          `${member.email} reads accounts outside their ${wanted} territory (${strays.join(', ')}) ` +
          `— a match-all regression looks exactly like this.`,
        );
      }
    }
  }
  return failures;
}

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

/** The names a seeded row can carry on this box, read from `field`: its English name and its zh-CN twin's (#2411). */
function seedNames(
  english: { records: ReadonlyArray<Json> },
  zh: { records: ReadonlyArray<Json> },
  name: string,
  field = 'name',
): string[] {
  const index = english.records.findIndex((r) => r[field] === name);
  if (index === -1) throw new Error(`the demo names "${name}", which no seed row carries`);
  return [name, String(zh.records[index]?.[field] ?? name)];
}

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

/** A refusal's one-line reason, from the server's own answer. */
function refusal(status: number, json: Json): string {
  return `${status} ${String(json?.code ?? json?.error?.code ?? '')} ${json?.error?.message ?? json?.message ?? ''}`.trim();
}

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

async function main(): Promise<number> {
  const base = assertLocal(arg('url', 'OS_DEMO_URL', DEFAULT_URL));
  if (!APPROVAL_GATED_OBJECT) {
    throw new Error(
      "opportunity_approval's start node names no objectName, so the closing banner cannot tell which " +
      'approval requests the hand-over opened (#2129).',
    );
  }
  const adminEmail = arg('admin-email', 'OS_SEED_ADMIN_EMAIL', 'admin@objectos.ai');
  const adminPassword = arg('admin-password', 'OS_SEED_ADMIN_PASSWORD', 'admin123');

  console.log(`\n── Demo-org staffing · ${base.origin} ──\n`);
  const api = new Api(base);
  const admin = await api.signIn(adminEmail, adminPassword);
  console.log(`👤 signed in as ${admin.email}`);

  // The org every member belongs to — read off the admin's own membership so a
  // single-org demo box needs no configuration.
  const membership = await api.query('sys_member', [['user_id', '=', String(admin.id)]], ['organization_id']);
  const organizationId = membership[0]?.organization_id ? String(membership[0].organization_id) : null;
  console.log(`🏢 organization: ${organizationId ?? '(none — single-tenant boot)'}\n`);

  await awaitSeedSettled(api, Number(arg('seed-wait', 'OS_DEMO_SEED_WAIT', String(DEFAULT_SEED_WAIT_SECONDS))));

  const adminSets = await ensureAdminPermissionSets(api, String(admin.id));
  console.log(
    `${adminSets.added.length ? '➕' : '✓ '} ${'the dev admin'.padEnd(26)} ` +
    `${adminSets.added.length ? `+[${adminSets.added.join(', ')}]` : ''}` +
    `${adminSets.already.length ? ` (already: ${adminSets.already.join(', ')})` : ''}`,
  );

  const outcomes: StaffOutcome[] = [];
  for (const member of DemoOrgStaffing) {
    const { userId, created } = await ensureUser(api, member);
    const { added, already } = await ensurePositions(api, userId, member, organizationId);
    outcomes.push({ member, userId, created, positionsAdded: added, positionsAlready: already });
    console.log(
      `${created ? '➕' : '✓ '} ${member.email.padEnd(26)} ` +
      `${added.length ? `+[${added.join(', ')}]` : ''}${already.length ? ` (already: ${already.join(', ')})` : ''}`,
    );
  }

  const userIdByKey = new Map([
    ...outcomes.map((o) => [o.member.key, o.userId] as const),
    [DEV_ADMIN_KEY, String(admin.id)] as const,
  ]);
  const managers = await ensureManagers(api, userIdByKey);
  for (const line of managers.set) console.log(`➕ manager: ${line}`);

  // Ownership BEFORE rule evaluation, so the evaluator reconciles against the
  // final owner rather than one this run is about to move.
  console.log('\n── Handing the demo book to the roster (#1759) ──');
  const ownership = await handBookToRoster(
    api,
    new Map(outcomes.map((o) => [o.member.key, o.userId])),
    String(admin.id),
  );
  for (const o of ownership) {
    console.log(
      `   ${o.route.object.padEnd(18)} re-stamped ${String(o.written).padStart(3)}, left ` +
      `${String(o.leftAlone).padStart(3)} with a live owner` +
      `${o.held.size ? `, held ${o.held.size} under a pending approval` : ''} — ${o.route.why}`,
    );
  }
  const heldTotal = ownership.reduce((n, o) => n + o.held.size, 0);
  if (heldTotal > 0) {
    console.log(
      `   ↳ ${heldTotal} row(s) stay with their current owner: each is under a pending approval. ` +
      `Decide the approval, then run demo:staff again.`,
    );
  }
  const largeDeals = await submitLargeDeals(api);
  console.log(`   submitted ${largeDeals.submitted.length} large deal(s) for approval (hotcrm#3206)`);
  for (const note of largeDeals.refused) console.log(`   ↳ Submit for Approval refused: ${note}`);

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

  console.log('\n── Filing the demo expenses (#3038) ──');
  const sessions = new Map<string, Api>([[DEV_ADMIN_KEY, api]]);
  const storyDeps: DemoStoryDeps = {
    admin: api,
    as: async (key) => {
      const open = sessions.get(key);
      if (open) return open;
      const member = DemoOrgStaffing.find((m) => m.key === key);
      if (!member) throw new Error(`the demo story names "${key}", who is not in DemoOrgStaffing`);
      const session = new Api(base);
      await session.signIn(member.email, member.password);
      sessions.set(key, session);
      return session;
    },
    idOf: (key) => {
      const id = userIdByKey.get(key);
      if (!id) throw new Error(`the demo story names "${key}", who is not in DemoOrgStaffing`);
      return id;
    },
    seedNames,
    refusal,
  };
  const expenses = await fileDemoExpenses(storyDeps);
  console.log(
    `   filed ${expenses.filed} expense(s) and travel request(s), submitted ${expenses.submitted}, decided ${expenses.decided}`,
  );
  for (const note of expenses.notes) console.log(`   ↳ ${note}`);

  console.log('\n── Voting on knowledge articles (#3039) ──');
  const votes = await castDemoVotes(storyDeps);
  console.log(`   cast ${votes.cast} vote(s), ${votes.already} already there`);
  for (const note of [...votes.notes, ...votes.refused]) console.log(`   ↳ ${note}`);

  console.log('\n── Re-evaluating sharing rules ──');
  for (const r of await evaluateRules(api)) {
    console.log(
      `   ${r.name.padEnd(30)} matched=${String(r.matched).padStart(3)}  ` +
      `holders=${r.users}  granted=${r.created}  revoked=${r.revoked}`,
    );
  }

  // What step 3 submitted (#2129, hotcrm#3206): re-read, never inferred from the writes.
  console.log(`\n── Pending ${APPROVAL_GATED_OBJECT} approval requests ──`);
  const waiting = await readPendingApprovals(api);
  const emailOf = (userId: string) =>
    outcomes.find((o) => o.userId === userId)?.member.email ?? (userId === String(admin.id) ? 'the dev admin' : userId);
  const approversOf = (r: Json) => String(r.pending_approvers ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  for (const r of waiting) {
    console.log(
      `   ${String(r.record_id)}  ${String(r.current_step ?? '')}  submitter=${emailOf(String(r.submitter_id ?? ''))}  ` +
      `waiting on=[${approversOf(r).map(emailOf).join(', ')}]`,
    );
  }
  if (waiting.length === 0) console.log('   none');

  const shares = await api.query('sys_record_share', [['source', '=', 'rule']], ['id']);
  const accounts = await api.query('crm_account', [], ['name', 'territory', 'billing_country']);
  console.log(`\n── Verifying (sys_record_share: ${shares.length} rule-materialised grants) ──`);
  const failures = await verify(base, outcomes, accounts);
  failures.push(...(await verifyAdminSets(api)), ...managers.failures);

  console.log('\n── Expense lists, read as each person ──');
  failures.push(...(await verifyDemoExpenses(storyDeps)));

  console.log('\n── Votes on knowledge articles ──');
  failures.push(...votes.refused, ...(await verifyDemoVotes(storyDeps)));

  // The reading #1759 turns on: what each identity OWNS, which is what an agent
  // session can reach. Printed whether or not it passes — a census nobody can
  // read is not evidence.
  console.log('\n── Ownership census (rows each identity owns = the agent-visible floor) ──');
  failures.push(
    ...(await ownershipCensus(
      api,
      ownership,
      outcomes.map((o) => ({ userId: o.userId, email: o.member.email })),
      String(admin.id),
    )),
  );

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

  if (failures.length > 0) {
    console.log('\n🔴 staffing did not connect:');
    for (const f of failures) console.log(`   · ${f}`);
    return 1;
  }
  // The banner names the accounts but never their passwords. Nothing is hidden
  // by that — the passwords are declared in `src/sales/sharing/demo-staffing.ts`, one
  // file away — but a run's stdout ends up in terminals, CI logs and pasted
  // snippets, and "echo the credential you just used" is the one shape this
  // reference app should not be teaching. (CodeQL says the same thing:
  // js/clear-text-logging of sensitive information.)
  const manager = DemoOrgStaffing.find((m) => m.positions.includes('crm_sales_manager'))?.email;
  const listOf = (ids: string[]) => [...new Set(ids)].map(emailOf).join(' · ') || 'nobody';
  console.log(
    `\n🎉 demo org staffed. Sign in as any of: ` +
    `${DemoOrgStaffing.map((m) => m.email).join(' · ')}\n` +
    `   Passwords are declared in src/sales/sharing/demo-staffing.ts.\n` +
    (waiting.length
      ? `   ${waiting.length} ${APPROVAL_GATED_OBJECT} approval request(s) pending, submitted by ` +
        `${listOf(waiting.map((r) => String(r.submitter_id ?? '')))}, in the Approvals inbox of ` +
        `${listOf(waiting.flatMap(approversOf))}.\n`
      : `   Save an open opportunity of $100K or more as its owner to see manager_review route to ${manager}.\n`) +
    // #3023: the platform runs no scheduled flow on a development server unless
    // it is told to, and nothing else on the demo box says so. The script
    // cannot read the server's environment, so it always says it.
    `\n   Scheduled work is OFF by default: it runs only when the server was started with\n` +
    `   OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true. Without it, the clock-driven parts of the\n` +
    `   demo stand still: no case is flagged as past its SLA, no quote past its expiry date is\n` +
    `   marked expired, no renewal task opens for a contract nearing its end, and no task\n` +
    `   reminder goes out. To turn it on, add that line to a .env file in the repository root\n` +
    `   and restart pnpm dev.\n`,
  );
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((err: unknown) => {
    console.error(`\n🔴 ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });

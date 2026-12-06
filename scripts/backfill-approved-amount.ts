// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.
//
// One-time Approved Amount backfill (#2944): give every approved opportunity
// that predates the Approved Amount field its current amount as that amount.
//
//   pnpm exec tsx scripts/backfill-approved-amount.ts --url https://<your-org> --email <admin> --password <pw>
//   pnpm exec tsx scripts/backfill-approved-amount.ts ... --apply   # without this it only reports
//
// From #2944 the Large Deal Approval writes the amount it approved into
// `approved_amount`, and a deal raised above it goes back for approval. A deal
// approved before then has no Approved Amount. The maintainer's ruling
// (2026-12-06, Q1 = A) gives it its current amount, and the app already does
// so on the deal's next write (`opportunity_lifecycle`, before the write
// changes anything), so this script is not needed for the rule to hold. It
// fills the column at once, so the field, list views and reports show it
// before each deal is next saved.
//
// The field is read-only, so this script does not type it: it re-sends each
// such deal's own `description`, unchanged, and the hook writes the Approved
// Amount from the amount as it stands. `description` is one of the fields a
// closed deal still lets you edit, so closed deals are filled the same way.
//
// Safe by construction:
//   • report-only unless `--apply` is passed;
//   • rerunnable: a deal that has an Approved Amount is never touched, so a
//     second pass over a converged org reports zero deals.
//
// ⛔ Run against your own org only. The HotCRM maintainers never run it
// against a hosted org: the hosted tenants' owner decides when and whether
// it runs there.

type Json = Record<string, any>;

const DEFAULT_URL = 'http://localhost:4001';
const FIELDS = ['id', 'name', 'amount', 'approval_status', 'approved_amount', 'description'];

/** `--flag value` / `--flag=value`, else the env var, else the fallback. */
function arg(name: string, envName: string, fallback: string): string {
  const argv = process.argv.slice(2);
  const eq = argv.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3);
  const i = argv.indexOf(`--${name}`);
  if (i !== -1 && argv[i + 1]) return argv[i + 1];
  return process.env[envName]?.trim() || fallback;
}

const APPLY = process.argv.slice(2).includes('--apply');

class Api {
  private cookie = '';
  constructor(private readonly base: URL) {}

  private async call(method: string, path: string, body?: Json): Promise<{ status: number; json: Json }> {
    const res = await fetch(new URL(path, this.base), {
      method,
      headers: {
        'Content-Type': 'application/json',
        Origin: this.base.origin,
        ...(this.cookie ? { Cookie: this.cookie } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const setCookie = res.headers.getSetCookie?.() ?? [];
    if (setCookie.length) this.cookie = setCookie.map((c) => c.split(';')[0]).join('; ');
    const text = await res.text();
    let json: Json = {};
    try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }
    return { status: res.status, json };
  }

  private static message(json: Json): string {
    return String(json?.error?.message ?? json?.error ?? json?.message ?? JSON.stringify(json));
  }

  async signIn(email: string, password: string): Promise<Json> {
    const { status, json } = await this.call('POST', '/api/v1/auth/sign-in/email', { email, password });
    if (status !== 200 || !json?.user?.id) {
      throw new Error(`sign-in failed for ${email} (${status}: ${json?.message ?? json?.code ?? 'unknown'})`);
    }
    return json.user as Json;
  }

  /**
   * Every row of `object`, paged, in the body shape the query door accepts:
   * `sort` as `[{ field, order }]` and no `filters` key at all (#1999).
   * `test/backfill-query-bodies.test.ts` keeps it there.
   */
  async all(object: string, fields: string[]): Promise<Json[]> {
    const out: Json[] = [];
    for (let skip = 0; ; ) {
      const { status, json } = await this.call('POST', `/api/v1/data/${object}/query`, {
        fields, sort: [{ field: 'id', order: 'asc' }], skip, top: 200,
      });
      if (status < 200 || status >= 300) throw new Error(`query ${object} → ${status}: ${Api.message(json)}`);
      const rows = (json.records ?? []) as Json[];
      out.push(...rows);
      if (rows.length < 200) return out;
      skip += rows.length;
    }
  }

  async patch(object: string, id: string, body: Json): Promise<void> {
    const { status, json } = await this.call('PATCH', `/api/v1/data/${object}/${id}`, body);
    if (status < 200 || status >= 300) throw new Error(`PATCH ${object}/${id} → ${status}: ${Api.message(json)}`);
  }
}

/** An approved deal with no Approved Amount: the rows #2944's backfill fills. */
const unfilled = (row: Json): boolean => row.approval_status === 'approved' && (row.approved_amount === null || row.approved_amount === undefined);

async function main(): Promise<void> {
  const url = arg('url', 'HOTCRM_URL', DEFAULT_URL);
  const email = arg('email', 'HOTCRM_ADMIN_EMAIL', 'admin@objectos.ai');
  const password = arg('password', 'HOTCRM_ADMIN_PASSWORD', 'admin123');

  const api = new Api(new URL(url));
  const me = await api.signIn(email, password);
  console.log(`Signed in as ${me.email ?? me.id} at ${url}`);
  console.log(APPLY ? 'Mode: APPLY (records will be written)' : 'Mode: REPORT ONLY (pass --apply to write)');

  const rows = await api.all('crm_opportunity', FIELDS);
  const todo = rows.filter(unfilled);
  console.log(`crm_opportunity: ${rows.length} row(s), ${todo.length} approved with no Approved Amount.`);
  if (!APPLY) {
    console.log('\nReport only. Re-run with --apply to write.');
    return;
  }
  let failed = 0;
  for (const r of todo) {
    try {
      await api.patch('crm_opportunity', String(r.id), { description: r.description ?? null });
    } catch (err) {
      failed++;
      console.log(`  ${(err as Error).message}`);
    }
  }
  // Read back rather than trusting the PATCH answers.
  const left = (await api.all('crm_opportunity', FIELDS)).filter(unfilled).length;
  console.log(`  backfilled ${todo.length - left}/${todo.length}; ${left} still without an Approved Amount.`);
  if (left > 0 || failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(`\nBackfill failed: ${(err as Error).message}`);
  process.exitCode = 1;
});

// A module, not a global script: the sibling back-fills declare the same names.
export {};

// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.
//
// One-time, at the contract-approval upgrade (hotcrm#3086): return every
// contract left "Internal Review" to Draft, so its owner submits it for the
// approval that now stands behind that status.
//
//   pnpm exec tsx scripts/backfill-contract-in-approval.ts --url https://<your-org> --email <admin> --password <pw>
//   pnpm exec tsx scripts/backfill-contract-in-approval.ts ... --apply   # without this it only reports
//
// Until #3086 the stored status `in_approval` was "Internal Review": a status
// a person set by hand, with no approval request behind it. From #3086 the
// same value is "In Approval", which only Submit for Approval reaches, and
// which the contract's approval (`contract_approval`) decides and locks. A
// contract that was in Internal Review at the upgrade waits on nobody: no
// request was opened for it, and its owner cannot submit it from there.
//
// Such a contract is told apart by `submitted_by`: every submission since
// #3086 stamps it (`contract_approval_status`,
// `src/sales/objects/contract.hook.ts`), so an In Approval contract without one
// was never submitted for approval. This script writes each of them once, as
// the administrator signed in, through the administrator's one hand entry —
// the same write Set Status makes: `status: draft` with a
// `status_change_reason`, which the field history keeps with who and when.
// Nothing else on the contract is written. A contract really waiting on its
// approval has `submitted_by` and is never written; the approval's lock would
// refuse the write anyway.
//
// Safe by construction:
//   • report-only unless `--apply` is passed;
//   • rerunnable: a contract it returned is Draft, and is not In Approval
//     again until its owner submits it, which stamps it.
//
// ⛔ Run against your own org only. The HotCRM maintainers never run it
// against a hosted org: the hosted tenants' owner decides when and whether
// it runs there. Without it, an administrator returns each such contract with
// Set Status, giving the same reason.

type Json = Record<string, any>;

const DEFAULT_URL = 'http://localhost:4001';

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
   * Every row of `object`, paged. The body is the shape the installed query
   * schema accepts: `sort` as `[{ field, order }]` and no `filters` key at all
   * (#1999). `test/backfill-query-bodies.test.ts` keeps it there.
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

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
/** A lookup value as the query door returns it: the id, or an expanded row. */
const ref = (v: unknown): string => (typeof v === 'string' ? v.trim() : (v && typeof v === 'object' ? text((v as Json).id) : ''));

export const REASON = 'Returned to Draft at the contract-approval upgrade: Internal Review had no approval behind it. Submit it for approval.';

async function main(): Promise<void> {
  const url = arg('url', 'HOTCRM_URL', DEFAULT_URL);
  const email = arg('email', 'HOTCRM_ADMIN_EMAIL', 'admin@objectos.ai');
  const password = arg('password', 'HOTCRM_ADMIN_PASSWORD', 'admin123');

  const api = new Api(new URL(url));
  const me = await api.signIn(email, password);
  console.log(`Signed in as ${me.email ?? me.id} at ${url}`);
  console.log(APPLY ? 'Mode: APPLY (records will be written)' : 'Mode: REPORT ONLY (pass --apply to write)');

  const FIELDS = ['id', 'contract_number', 'name', 'status', 'submitted_by'];
  const contracts = await api.all('crm_contract', FIELDS);
  const left = (rows: Json[]): Json[] => rows.filter((c) => c.status === 'in_approval' && ref(c.submitted_by) === '');
  const stranded = left(contracts);
  console.log(`\ncrm_contract: ${contracts.length} row(s), ${stranded.length} left in Internal Review with no approval.`);
  for (const c of stranded) console.log(`  ${c.contract_number ?? c.id} "${text(c.name)}"`);

  let failed = 0;
  if (APPLY && stranded.length > 0) {
    for (const c of stranded) {
      try {
        await api.patch('crm_contract', String(c.id), { status: 'draft', status_change_reason: REASON });
      } catch (err) {
        failed++;
        console.log(`  ${c.contract_number ?? c.id}: ${(err as Error).message}`);
      }
    }
    // Read back rather than trusting the PATCH answers.
    const still = left(await api.all('crm_contract', FIELDS));
    console.log(`  Returned ${stranded.length - still.length}/${stranded.length} to Draft; ${still.length} still left.`);
    if (still.length > 0) failed++;
  } else if (!APPLY && stranded.length > 0) {
    console.log('\nReport only. Re-run with --apply to write.');
  }
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(`\nBackfill failed: ${(err as Error).message}`);
  process.exitCode = 1;
});

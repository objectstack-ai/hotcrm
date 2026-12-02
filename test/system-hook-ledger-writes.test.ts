// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';

/**
 * No hook of this app inserts into an append-only ledger as the system (#2731).
 *
 * `sys_audit_log` and `sys_activity` are `managedBy: 'append-only'`: their
 * rows are written by the platform service that owns them. From 18.6.0
 * plugin-security warns, once per process and table, when such a row is
 * INSERTED from a write that runs as system on an app automation's behalf —
 * `runAs: 'system'`, a system context a hook inherits, or `ctx.api.sudo()`:
 *
 *     [Security] Deprecated: inserting into 'sys_audit_log' from a hook that
 *     runs as system (…). A coming release refuses it — …
 *
 * "A coming release refuses it" is why this is pinned: when the platform turns
 * the warning into a refusal, whatever wrote that row stops working on the
 * upgrade.
 *
 * ## What was measured
 *
 * On 18.6.0 a fresh `objectstack dev` boot logged the line for both tables.
 * The producer was the PLATFORM, not a hook here: plugin-audit's
 * `persistAuditTrailRow` wrote the audit row of a hooked write through
 * `api.sudo()` of the hook's api, which kept the hook's mark, so the platform's
 * own ledger rows read as an app hook's insert. The write that tripped it was
 * `event_activity_bubble` (`runAs: 'system'`, #2014) stamping
 * `crm_lead.last_contacted_date` for a seeded held event. objectstack#35052
 * (PR #35124) moved that write to `platformSystemApi(api)`, which sheds the
 * mark; it ships in the pinned 19.0.0-next.3. Re-measured on that pin
 * (2026-12-02): a fresh `objectstack dev` boot logs neither line, and the
 * same bubble's audit rows are on disk.
 *
 * ## What this file pins
 *
 * The whole app is booted with its seed (hooks run over seed writes, #617),
 * then a sales rep logs a held call against a lead, so `event_activity_bubble`
 * — a `runAs: 'system'` hook — writes the lead and plugin-audit records that
 * write. Two facts are asserted:
 *
 *  - the audited write really happened (the lead is stamped and its
 *    `sys_audit_log` row exists), so the absence below is not a boot that
 *    never reached the ledger;
 *  - no `Deprecated: inserting into 'sys_audit_log' | 'sys_activity'` line was
 *    logged anywhere in the process, boot included.
 *
 * The kernel logger writes to stdout, so the capture wraps stdout and stderr
 * before the boot. A live control checks that the capture sees the kernel
 * logger's WARN lines at all: a capture that saw nothing would pass blind.
 *
 * Ablation (2026-12-02, 19.0.0-next.3): putting plugin-audit's
 * `persistAuditTrailRow` back on `api.sudo()` turns this red with both lines.
 * A hook here inserting into either ledger as the system trips the same
 * warning by the same check. Timeline entries are `ctx.activity.append`, mail
 * is `ctx.email.send` — never a direct insert.
 */

const DEPRECATED_LEDGER_INSERT = /Deprecated: inserting into '(sys_audit_log|sys_activity)'/;

const captured: string[] = [];
const restores: Array<() => void> = [];
for (const stream of [process.stdout, process.stderr]) {
  const original = stream.write;
  stream.write = function (this: typeof stream, chunk: unknown, ...rest: unknown[]) {
    captured.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk as Uint8Array).toString('utf8'));
    return (original as (...a: unknown[]) => boolean).call(this, chunk, ...rest);
  } as typeof stream.write;
  restores.push(() => { stream.write = original; });
}
afterAll(() => { for (const restore of restores) restore(); });

type Rec = Record<string, any>;

let verify: VerifyStack;
let rep: Person;
beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@system-hook-ledger.test', {
    name: 'Sales Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 180_000);

describe('a runAs-system hook leaves the append-only ledgers to the platform (#2731)', () => {
  it('logs no deprecated ledger insert during boot or a hooked write', async () => {
    const [lead] = await verify.seed('crm_lead', [{
      first_name: 'Lee', last_name: 'Ledger', company: 'Ledger Co', email: 'lee@system-hook-ledger.test', owner_id: rep.id,
    }]);
    await verify.hooks.run('crm_event', 'insert', {
      subject: 'Intro call', type: 'call', status: 'held', start_datetime: '2026-08-04T09:00:00.000Z', related_to_lead: lead!.id,
    }, { as: rep.token });

    // The bubble is an async hook: wait for its write and for the audit row
    // plugin-audit records for it.
    await vi.waitFor(async () => {
      const [stored] = await verify.rows('crm_lead', { id: lead!.id }) as Rec[];
      expect(stored?.last_contacted_date, 'event_activity_bubble never stamped the lead').toBeTruthy();
      const audit = (await verify.rows('sys_audit_log', { object_name: 'crm_lead', record_id: lead!.id }) as Rec[])
        .filter((r) => r.action === 'update' && String(r.new_value ?? '').includes('last_contacted_date'));
      expect(audit.length, 'the bubble\'s write left no sys_audit_log row').toBeGreaterThan(0);
    }, { timeout: 15_000, interval: 100 });

    // Live control: the capture sees the kernel logger's warnings.
    expect(captured.some((c) => / WARN /.test(c)), 'the capture saw no kernel WARN line at all').toBe(true);

    const deprecated = captured.join('').split('\n').filter((l) => DEPRECATED_LEDGER_INSERT.test(l));
    expect(deprecated).toEqual([]);
  }, 60_000);
});

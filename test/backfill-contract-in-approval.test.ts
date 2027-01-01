// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, vi, afterEach } from 'vitest';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT } from './helpers/repo-root';

type Rec = Record<string, any>;

/**
 * `scripts/backfill-contract-in-approval.ts` (hotcrm#3086): at the
 * contract-approval upgrade, every contract left "Internal Review" — In
 * Approval with no Submitted By, so never submitted to the approval — goes
 * back to Draft, through the administrator's Set Status write (`status` and a
 * `status_change_reason`). A contract really waiting on its approval carries
 * Submitted By and is never written. The write itself is pinned on the booted
 * app by `contract-approval.test.ts` (an administrator, with the reason,
 * returns such a contract to Draft).
 *
 * Run as an operator runs it, with `--apply`, against a stubbed REST door.
 */

const ROWS: Rec[] = [
  { id: 'c1', contract_number: 'CTR-0001', name: 'Left in review', status: 'in_approval', submitted_by: null },
  { id: 'c2', contract_number: 'CTR-0002', name: 'Really waiting', status: 'in_approval', submitted_by: 'u1' },
  { id: 'c3', contract_number: 'CTR-0003', name: 'Draft', status: 'draft', submitted_by: null },
  { id: 'c4', contract_number: 'CTR-0004', name: 'Activated', status: 'activated', submitted_by: null },
];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const run = async (rows: Rec[], args: string[]): Promise<{ patches: Array<{ id: string; body: Rec }>; printed: string; exit: number }> => {
  const patches: Array<{ id: string; body: Rec }> = [];
  const reply = (status: number, json: unknown) => ({
    status, headers: { getSetCookie: (): string[] => [] }, text: async () => JSON.stringify(json),
  });
  const stub = vi.fn(async (input: string | URL, init?: { method?: string; body?: unknown }) => {
    const { pathname } = new URL(String(input));
    if (pathname === '/api/v1/auth/sign-in/email') return reply(200, { user: { id: 'admin', email: 'admin@hotcrm.test' } });
    if (pathname === '/api/v1/data/crm_contract/query' && init?.method === 'POST') return reply(200, { records: rows });
    const patch = /^\/api\/v1\/data\/crm_contract\/([^/]+)$/.exec(pathname);
    if (patch && init?.method === 'PATCH') {
      const body = JSON.parse(String(init.body)) as Rec;
      patches.push({ id: patch[1]!, body });
      Object.assign(rows.find((c) => c.id === patch[1])!, { status: body.status });
      return reply(200, { record: { id: patch[1] } });
    }
    return reply(404, { error: `no route for ${init?.method} ${pathname}` });
  });
  vi.stubGlobal('fetch', stub);
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const argv = process.argv;
  const exitCode = process.exitCode;
  process.argv = [argv[0]!, 'backfill-contract-in-approval-probe', ...args];
  let exit = 0;
  try {
    vi.resetModules();
    await import(`${pathToFileURL(join(REPO_ROOT, 'scripts', 'backfill-contract-in-approval.ts')).href}?t=${Date.now()}`);
    let seen = -1;
    for (let turn = 0; turn < 200 && seen !== stub.mock.calls.length; turn++) {
      seen = stub.mock.calls.length;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    exit = Number(process.exitCode ?? 0);
  } finally {
    process.argv = argv;
    process.exitCode = exitCode;
  }
  return { patches, printed: log.mock.calls.map((c) => String(c[0])).join('\n'), exit };
};

describe('scripts/backfill-contract-in-approval.ts (#3086)', () => {
  it('--apply returns each contract left in Internal Review to Draft, with the reason, and nothing else', async () => {
    const { patches, printed, exit } = await run(structuredClone(ROWS), ['--apply']);
    expect(exit).toBe(0);
    expect(patches).toHaveLength(1);
    expect(patches[0]!.id).toBe('c1');
    expect(Object.keys(patches[0]!.body).sort()).toEqual(['status', 'status_change_reason']);
    expect(patches[0]!.body.status).toBe('draft');
    expect(String(patches[0]!.body.status_change_reason)).toContain('Submit it for approval');
    expect(printed).toContain('1 left in Internal Review with no approval');
    expect(printed).toContain('Returned 1/1 to Draft');
  });

  it('reports only without --apply', async () => {
    const { patches, printed } = await run(structuredClone(ROWS), []);
    expect(patches).toEqual([]);
    expect(printed).toContain('CTR-0001 "Left in review"');
    expect(printed).not.toContain('CTR-0002');
  });
});

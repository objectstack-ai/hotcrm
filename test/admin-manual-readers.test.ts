// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { CrmPositions } from '../src/sales/sharing/positions';
import { hotcrmStack, signUpPerson } from './helpers/verify-stack';

/**
 * Who opens the Admin Manual, asked at the platform's own read door (#3105).
 *
 * It holds the go-live checklist, so the administrators of an organization read
 * it without being assigned a HotCRM set: the owner of a marketplace install
 * holds none. Everyone who only works in HotCRM is refused it and is not
 * listed it, `system_admin` on its own included: that set grants HotCRM's
 * records and does not open Setup, where the manual's steps are taken.
 *
 * The in-process boot serves the books and no page (`objectstack build` collects
 * `src/docs/`), so the pages' own audience is pinned in `docs-books.test.ts`,
 * over the platform's resolver.
 */

const TREE = '/meta/book/crm_admin_manual/tree';

let verify: VerifyStack;
let people = 0;

/** A new member holding `standing`, at `role` in the organization. */
const member = async (standing: Parameters<typeof signUpPerson>[2] = {}, role?: 'owner' | 'admin'): Promise<string> => {
  people += 1;
  const { id, token } = await signUpPerson(verify, `reader-${people}@admin-manual.test`, { name: `Reader ${people}`, ...standing });
  if (role) {
    // Written as the system, as better-auth writes a role change. The platform
    // grants the organization administrator set from it.
    const [row] = await verify.rows('sys_member', { user_id: id });
    const ql = verify.kernel.getService<{ update(o: string, d: object, opts: object): Promise<unknown> }>('objectql');
    await ql.update('sys_member', { id: row!.id, role }, { context: { isSystem: true } });
  }
  return token;
};

const reads = async (token: string): Promise<{ opens: number; listed: boolean }> => {
  const tree = await verify.apiAs(token, 'GET', TREE);
  const list = await verify.apiAs(token, 'GET', '/meta/book');
  expect(list.status).toBe(200);
  const text = await list.text();
  expect(text, 'the book list is empty for this reader').toContain('crm_manual');
  return { opens: tree.status, listed: text.includes('crm_admin_manual') };
};

const OPEN = { opens: 200, listed: true };
const CLOSED = { opens: 403, listed: false };

beforeAll(async () => {
  verify = await hotcrmStack();
}, 180_000);

describe('the Admin Manual opens for administrators and nobody else (#3105)', () => {
  it('the account that set the deployment up reads it, holding no HotCRM admin set', async () => {
    const token = await verify.signIn();
    expect(((await verify.contextFor(token)) as { permissions?: string[] }).permissions).not.toContain('system_admin');
    expect(await reads(token)).toEqual(OPEN);
  });

  it.each(['owner', 'admin'] as const)('an organization %s who is no platform administrator reads it, assigned no set', async (role) => {
    expect(await reads(await member({}, role))).toEqual(OPEN);
  });

  it('a member with no grant, and a holder of each HotCRM position, is refused it', async () => {
    expect(await reads(await member())).toEqual(CLOSED);
    const names = CrmPositions.map((p) => p.name);
    expect(names).toContain('crm_sales_rep');
    for (const position of CrmPositions) {
      const token = await member({ positions: [position.name], permissionSets: [...(position.permissionSets ?? [])] });
      expect(await reads(token), position.name).toEqual(CLOSED);
    }
  });

  it('system_admin on its own does not open it; with organization administration it does', async () => {
    expect(await reads(await member({ permissionSets: ['system_admin'] }))).toEqual(CLOSED);
    expect(await reads(await member({ permissionSets: ['system_admin'] }, 'admin'))).toEqual(OPEN);
  });
});

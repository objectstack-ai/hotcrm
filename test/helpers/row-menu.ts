// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { expect } from 'vitest';
import { ExpressionEngine } from '@objectstack/formula';
import type { VerifyStack } from '@objectstack/verify';
import stack from './composed-stack';

type Rec = Record<string, any>;

/**
 * A line's row menu beside the server (#3162). The row is read through the REST
 * door as the console reads it, and its object's `userActions` are judged on
 * it; then the same person really edits and deletes the line. Edit and Delete
 * are compared separately, since a lock could accept one and refuse the other.
 */
export const rowMenuAndServer = async (
  verify: VerifyStack, token: string, object: string, id: string, edit: Rec,
): Promise<{ menu: Rec; server: Rec }> => {
  const call = async (method: string, body?: Rec) => {
    const res = await verify.apiAs(token, method, `/data/${object}/${id}`, body);
    return { status: res.status, body: (await res.json().catch(() => ({}))) as Rec };
  };
  const read = await call('GET');
  expect(read.status, JSON.stringify(read.body)).toBe(200);
  const userActions = ((stack as Rec).objects as Rec[]).find((o) => o.name === object)!.userActions;
  const offered = (action: 'edit' | 'delete'): boolean => {
    const when = userActions?.[action]?.visibleWhen;
    if (!when) return true;
    const result = ExpressionEngine.evaluate<boolean>(when as never, { record: read.body.record }) as Rec;
    expect(result.ok, JSON.stringify(result)).toBe(true);
    return result.value === true;
  };
  const accepted = (res: { status: number; body: Rec }): boolean => {
    if (res.status !== 200) expect([res.status, res.body.code], JSON.stringify(res.body)).toEqual([409, 'RECORD_LOCKED']);
    return res.status === 200;
  };
  const menu = { edit: offered('edit'), delete: offered('delete') };
  return { menu, server: { edit: accepted(await call('PATCH', edit)), delete: accepted(await call('DELETE')) } };
};

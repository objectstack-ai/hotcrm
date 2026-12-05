// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { PrintQuoteAction } from '../src/revenue/actions/quote.actions';
import { PrintContractAction } from '../src/sales/actions/contract.actions';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';

/**
 * Whoever can read a quote or a contract may print it (maintainer ruling on
 * PR #2948, 2026-12-05, 「只有查看权限的人能不能打印 B」; hotcrm#2943).
 *
 * Since 19.0.0-next.4 (objectstack#39076) the print door needs read access to
 * the record and nothing else, so the two print actions carry no `visible`
 * gate of their own: the button is drawn wherever the record is, and the door
 * judges the reader.
 *
 * The door is driven for real. No print engine runs in a test, so the boot is
 * given one that cannot start (`OS_PRINT_CHROMIUM_PATH` names no file). The
 * door then reads the record AS THE CALLER before it re-probes the engine
 * (`PrintService.printRecordToPdf`, `@objectstack/service-print`), which splits
 * the two callers cleanly, measured on 19.0.0-next.5:
 *
 *  - a reader with no edit right (`sales_leadership`) passes the read and is
 *    stopped only by the missing engine: `503 SERVICE_UNAVAILABLE`;
 *  - a user whose sets grant no read on the object (`service_agent` reads
 *    neither quotes nor contracts) is refused at the read:
 *    `404 RECORD_NOT_FOUND`, the platform's answer for absent and unreadable
 *    alike.
 */

let verify: VerifyStack;
let leader: Person;
let agent: Person;
let quoteId: string;
let contractId: string;

beforeAll(async () => {
  process.env.OS_PRINT_CHROMIUM_PATH = '/nonexistent/chromium-for-print-read-access-test';
  process.env.OS_PRINT_CONSOLE_URL = 'http://127.0.0.1:9/_console';
  verify = await hotcrmStack();
  leader = await signUpPerson(verify, 'leader@print-read.test', { name: 'Read-only Leader', permissionSets: ['sales_leadership'] });
  agent = await signUpPerson(verify, 'agent@print-read.test', { name: 'Service Agent', permissionSets: ['service_agent'] });
  quoteId = String((await verify.rows('crm_quote', {}))[0]!.id);
  contractId = String((await verify.rows('crm_contract', {}))[0]!.id);
}, 120_000);

type Rec = Record<string, any>;

const PRINTS = [
  { action: PrintQuoteAction, recordId: () => quoteId },
  { action: PrintContractAction, recordId: () => contractId },
] as const;

const print = async (who: Person, action: typeof PrintQuoteAction, recordId: string) => {
  const res = await verify.apiAs(who.token, 'POST', action.target!.replace(/^\/api\/v1/, ''), { recordId, ...action.bodyExtra });
  return { status: res.status, code: ((await res.json()) as Rec).error?.code };
};

describe('print_quote and print_contract: read access is the whole permission (#2943)', () => {
  it.each(PRINTS.map((p) => [p.action.name, p] as const))('%s carries no visible gate of its own', (_name, p) => {
    expect(p.action.visible).toBeUndefined();
  });

  it.each(PRINTS.map((p) => [p.action.name, p] as const))('%s: a reader who cannot edit passes the door\'s read check', async (_name, p) => {
    expect(await print(leader, p.action, p.recordId())).toEqual({ status: 503, code: 'SERVICE_UNAVAILABLE' });
  }, 15_000);

  it.each(PRINTS.map((p) => [p.action.name, p] as const))('%s: a user who cannot read the record is refused', async (_name, p) => {
    expect(await print(agent, p.action, p.recordId())).toEqual({ status: 404, code: 'RECORD_NOT_FOUND' });
  }, 15_000);
});

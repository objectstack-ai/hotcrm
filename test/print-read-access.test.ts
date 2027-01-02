// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { PrintQuoteAction } from '../src/revenue/actions/quote.actions';
import { ExpressionEngine } from '@objectstack/formula';
import { PrintContractAction, PrintContractInMenuAction } from '../src/sales/actions/contract.actions';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';

/**
 * Whoever can read a quote or a contract may print it (maintainer ruling on
 * PR #2948, 2026-12-05, 「只有查看权限的人能不能打印 B」; hotcrm#2943).
 *
 * Since 19.0.0-next.4 (objectstack#39076) the print door needs read access to
 * the record and nothing else, so no print action gates on the reader: the
 * door judges the reader. Print Quote's button is hidden while an approval
 * holds the quote (hotcrm#3209), which reads the quote, not the reader.
 * Print Contract is two actions since hotcrm#3198, split by status only so the
 * header can pin the contract's next step: exactly one of them is offered on
 * every status, and neither predicate reads the reader.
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
  { action: PrintContractInMenuAction, recordId: () => contractId },
] as const;

const print = async (who: Person, action: typeof PrintQuoteAction, recordId: string) => {
  const res = await verify.apiAs(who.token, 'POST', action.target!.replace(/^\/api\/v1/, ''), { recordId, ...action.bodyExtra });
  return { status: res.status, code: ((await res.json()) as Rec).error?.code };
};

describe('print_quote and both print_contract actions: read access is the whole permission (#2943)', () => {
  // hotcrm#3209: print_quote's button is hidden while an approval holds the
  // quote (`test/quote-print-approval.test.ts`); it still reads no reader.
  it('print_quote reads the quote, never the reader', () => {
    expect(String((PrintQuoteAction.visible as { source?: string }).source)).not.toMatch(/current_user|permissions/);
  });

  it('print_contract and print_contract_in_menu read the status, never the reader, and one of them is on every status', () => {
    const pair = [PrintContractAction, PrintContractInMenuAction];
    for (const a of pair) expect(String(a.visible)).not.toMatch(/current_user|permissions/);
    const statuses = [undefined, 'draft', 'in_approval', 'pending_signature', 'activated', 'expired', 'terminated'];
    for (const status of statuses) {
      const record = status === undefined ? {} : { status };
      const shown = pair.filter((a) => {
        const result = ExpressionEngine.evaluate<boolean>(a.visible as never, { record, user: { id: 'u', positions: [] } } as never) as Rec;
        expect(result.ok, JSON.stringify(result)).toBe(true);
        return result.value === true;
      });
      expect(shown, `status ${status}`).toHaveLength(1);
    }
  });

  it('print_contract_in_menu is print_contract in every field but its name and its status', () => {
    const { name: _a, visible: _b, ...menu } = PrintContractInMenuAction;
    const { name: _c, visible: _d, ...button } = PrintContractAction;
    expect(menu).toEqual(button);
  });

  it.each(PRINTS.map((p) => [p.action.name, p] as const))('%s: a reader who cannot edit passes the door\'s read check', async (_name, p) => {
    expect(await print(leader, p.action, p.recordId())).toEqual({ status: 503, code: 'SERVICE_UNAVAILABLE' });
  });

  it.each(PRINTS.map((p) => [p.action.name, p] as const))('%s: a user who cannot read the record is refused', async (_name, p) => {
    expect(await print(agent, p.action, p.recordId())).toEqual({ status: 404, code: 'RECORD_NOT_FOUND' });
  });
});

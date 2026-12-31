// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import stack, { packFor } from './helpers/composed-stack';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * Submit for Reimbursement and Submit for a Trip refuse in the caller's
 * language (hotcrm#2759).
 *
 * Measured on `a10f1920` (`@objectstack/*` 19.0.0-next.3) before this change,
 * at `POST /api/v1/actions/crm_expense/submit_trip_for_reimbursement` with
 * `accept-language: zh-CN`, two expenses already on a report and a Draft
 * travel request: a 400 whose every line was English — "Expense … is already
 * on an expense report." twice, "Travel request TR-… is not approved yet. Only
 * an approved travel request can be reported against." and "Nothing was
 * submitted." The body joined literal sentences, so no pack could reach them.
 *
 * Now the body throws codes and reasons from the actions' `refusals`
 * catalogue, one listed reason per problem (objectstack#36877, in the pinned
 * 19.0.0-next.3): the platform renders each line in the caller's language and
 * closes with the code's own sentence. Same status, same code and the same
 * English sentences as before, now one per line where they were joined by
 * spaces. The refusal of a report its own rules turn down after the reports
 * are written (hotcrm#2764) is the catalogue's second code; its cases were
 * Project Delivery's rules, parked with that module (hotcrm#3214) in
 * `parked/project-delivery/test/psa-approvals.test.ts`.
 * On the shipped app booted by `@objectstack/verify`.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let manager: Person;
let spender: Person;
let k = 0;

const ACTIONS = ['submit_for_reimbursement', 'submit_trip_for_reimbursement'] as const;
const PACKS = ['zh-CN', 'ja-JP', 'es-ES'] as const;

beforeAll(async () => {
  verify = await hotcrmStack();
  manager = await signUpPerson(verify, 'manager@expense-submit-refusals.test', {
    name: 'Submit Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  spender = await signUpPerson(verify, 'spender@expense-submit-refusals.test', {
    name: 'Submit Spender', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  await systemUpdate(verify, 'sys_user', { id: spender.id, manager_id: manager.id });
}, 180_000);

/** The selection bar of My Expenses, and REST: this one request, in the caller's language. */
const click = async (action: string, params: Rec, locale: string, as: Person = spender) => {
  const res = await verify.raw(`/api/v1/actions/crm_expense/${action}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${as.token}`, 'accept-language': locale },
    body: JSON.stringify({ params }),
  });
  const body = (await res.json()) as Rec;
  const error = (body.error ?? {}) as Rec;
  return {
    status: res.status,
    code: error.code as string | undefined,
    message: error.message as string | undefined,
    userMessage: error.userMessage as string | undefined,
    lines: (error.details?.refusals ?? []) as Array<{ reason: string; message: string }>,
    body,
  };
};
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const expense = async (as: Person = spender): Promise<Rec> => (await verify.hooks.run('crm_expense', 'insert', {
  name: `Taxi ${++k}`, expense_date: '2026-11-02', category: 'travel', amount: 40,
}, { as: as.token })) as Rec;
/** An expense the spender already put on a report. */
const reported = async (): Promise<Rec> => {
  const made = await expense();
  await verify.actions.run('crm_expense', 'submit_for_reimbursement', { as: spender.token, recordId: made.id });
  return row('crm_expense', made.id);
};
/** The spender's travel request, left in Draft. */
const draftRequest = async (): Promise<Rec> => {
  const { id } = (await verify.hooks.run('crm_expense_request', 'insert', {
    name: `Customer visit ${++k}`, destination: 'Beijing', start_date: '2026-12-01', end_date: '2026-12-03', estimated_amount: 500,
  }, { as: spender.token })) as Rec;
  return row('crm_expense_request', id);
};

describe('nothing selected (hotcrm#2759)', () => {
  it.each(ACTIONS)('%s: a 400 asking for a selection, in English and in Chinese', async (action) => {
    // Submit for a Trip's request is a required param the platform asks for
    // before the body runs, so the request is given and the selection is not.
    const params: Rec = { _selectedIds: [] };
    if (action === 'submit_trip_for_reimbursement') params.crm_expense_request = (await draftRequest()).id;
    const english = await click(action, params, 'en');
    expect([english.status, english.code], JSON.stringify(english.body)).toEqual([400, 'VALIDATION_FAILED']);
    expect(english.message).toBe('Select the expenses to submit for reimbursement.');
    const chinese = await click(action, params, 'zh-CN');
    expect([chinese.status, chinese.code], JSON.stringify(chinese.body)).toEqual([400, 'VALIDATION_FAILED']);
    expect(chinese.message).toBe('请选择要提交报销的费用。');
    expect(chinese.userMessage, 'the sentence the console shows').toBe(chinese.message);
  });
});

describe('a selection with problems: every one listed, nothing submitted (hotcrm#2759)', () => {
  /** The card's own case: two expenses already on a report, against a Draft travel request. */
  const refused = async (locale: string) => {
    const first = await reported();
    const second = await reported();
    const request = await draftRequest();
    const answer = await click('submit_trip_for_reimbursement', {
      _selectedIds: [first.id, second.id], crm_expense_request: request.id,
    }, locale);
    expect([answer.status, answer.code], JSON.stringify(answer.body)).toEqual([400, 'VALIDATION_FAILED']);
    for (const e of [first, second]) {
      expect(await row('crm_expense', e.id), 'nothing written').toMatchObject({ crm_expense_report: e.crm_expense_report, status: 'submitted' });
    }
    expect(await verify.rows('crm_expense_report', { crm_expense_request: request.id }), 'no report cites the request').toEqual([]);
    const number = String(request.request_number || request.name);
    expect(number, 'the request has a number to put in the sentence').toBeTruthy();
    return { answer, names: [first.name as string, second.name as string], number };
  };

  it('in English, the sentences of before, one per line', async () => {
    const { answer, names, number } = await refused('en');
    expect(answer.message).toBe([
      `Expense ${names[0]} is already on an expense report.`,
      `Expense ${names[1]} is already on an expense report.`,
      `Travel request ${number} is not approved yet. Only an approved travel request can be reported against.`,
      'Nothing was submitted.',
    ].join('\n'));
  });

  it('in Chinese, every line in Chinese, and each reason on the wire for the console to list', async () => {
    const { answer, names, number } = await refused('zh-CN');
    const lines = [
      `费用${names[0]}已经在报销单上。`,
      `费用${names[1]}已经在报销单上。`,
      `出差申请${number}尚未批准。只有已批准的出差申请才能报销。`,
    ];
    expect(answer.message).toBe([...lines, '一笔也没有提交。'].join('\n'));
    expect(answer.userMessage).toBe(answer.message);
    expect(answer.lines).toEqual([
      { reason: 'expense_on_report', message: lines[0] },
      { reason: 'expense_on_report', message: lines[1] },
      { reason: 'request_not_approved', message: lines[2] },
    ]);
  });

  it('ja-JP and es-ES callers read their own pack', async () => {
    for (const locale of ['ja-JP', 'es-ES']) {
      const { answer, names, number } = await refused(locale);
      const rows = packRows(locale, 'submit_trip_for_reimbursement').VALIDATION_FAILED;
      expect(answer.message, locale).toBe([
        rows.reasons.expense_on_report.message.replace('{{name}}', names[0]),
        rows.reasons.expense_on_report.message.replace('{{name}}', names[1]),
        rows.reasons.request_not_approved.message.replace('{{request}}', number),
        rows.message,
      ].join('\n'));
    }
  });

  it('an expense the caller can read but does not own is counted, not named', async () => {
    const theirs = await expense(spender);
    const answer = await click('submit_for_reimbursement', { _selectedIds: [theirs.id] }, 'zh-CN', manager);
    expect([answer.status, answer.code], JSON.stringify(answer.body)).toEqual([400, 'VALIDATION_FAILED']);
    expect(answer.message).toBe('所选的 1 笔费用不是你的，或已不存在。\n一笔也没有提交。');
    expect((await row('crm_expense', theirs.id)).crm_expense_report ?? null, 'nothing written').toBeNull();
  });
});

/** The pack rows of one action's refusals. */
const packRows = (locale: string, action: string): Rec =>
  (packFor(locale) as Rec).objects.crm_expense._actions[action].refusals as Rec;
const holes = (sentence: string): string[] => [...sentence.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]!).sort();

describe('the catalogue and the packs', () => {
  const actions = ACTIONS.map((name) => ((stack as Rec).actions as Rec[]).find((a) => a.name === name && a.objectName === 'crm_expense')!);
  const catalogue = actions[0]!.refusals as Rec;

  it('both actions declare one catalogue: the selection\'s refusal at the 400 it answered before, a report\'s at 409', () => {
    expect(actions[1]!.refusals).toEqual(catalogue);
    expect(Object.keys(catalogue)).toEqual(['VALIDATION_FAILED', 'CONFLICT']);
    expect(catalogue.VALIDATION_FAILED).toMatchObject({ status: 400, message: 'Nothing was submitted.' });
    expect(catalogue.CONFLICT).toMatchObject({ status: 409, message: 'A report that was not submitted stays in Draft in My Reports, with its expenses on it.' });
    expect(Object.keys(catalogue.VALIDATION_FAILED.reasons)).toEqual([
      'nothing_selected', 'expense_on_report', 'expense_approved', 'request_unavailable',
      'request_cancelled', 'request_closed', 'request_not_approved', 'not_yours_one', 'not_yours_many',
    ]);
    expect(Object.keys(catalogue.CONFLICT.reasons)).toEqual(['report_refused', 'none_submitted', 'one_other_submitted', 'others_submitted']);
  });

  it('the body throws only declared codes and reasons', () => {
    const source = String(actions[0]!.body.source);
    const codes = [...source.matchAll(/code:\s*'([A-Z_]+)'/g)].map((m) => m[1]);
    expect(new Set(codes)).toEqual(new Set(Object.keys(catalogue)));
    const reasons = new Set([...source.matchAll(/reason:\s*'([a-z_]+)'/g)].map((m) => m[1]!));
    const declared = new Set(Object.values(catalogue).flatMap((entry) => Object.keys((entry as Rec).reasons)));
    expect(reasons).toEqual(declared);
  });

  it('carries every sentence in every locale the app ships, for both actions, with the English holes', () => {
    for (const locale of PACKS) {
      for (const action of ACTIONS) {
        const rows = packRows(locale, action);
        expect(Object.keys(rows), `${locale} ${action}`).toEqual(Object.keys(catalogue));
        for (const [code, entry] of Object.entries(catalogue) as Array<[string, Rec]>) {
          expect(holes(rows[code].message), `${locale} ${action} ${code}`).toEqual(holes(entry.message));
          expect(Object.keys(rows[code].reasons), `${locale} ${action} ${code}`).toEqual(Object.keys(entry.reasons));
          for (const [reason, sentence] of Object.entries(entry.reasons) as Array<[string, Rec]>) {
            expect(holes(rows[code].reasons[reason].message), `${locale} ${action} ${code}.${reason}`).toEqual(holes(sentence.message));
          }
        }
      }
    }
  });
});

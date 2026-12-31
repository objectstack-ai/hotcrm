// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * A sales task's Progress (%) agrees with its status on every write
 * (hotcrm#2791), on the shipped app booted by `@objectstack/verify`, written
 * as the rep who owns the task: a Completed task reads 100 and a Not Started
 * one 0, whichever field the save names; in between the rep's own figure
 * stands; reopening a Completed task gives up the 100 (hotcrm#2768, ruling
 * (a)). The same rule on project tasks was pinned in `psa-project-tasks.test.ts`,
 * parked with Project Delivery (`parked/project-delivery/test/`, hotcrm#3214).
 *
 * A file of its own: `hooks-runtime-service.test.ts`, which pins the rest of
 * `task_completion`, is at the source-size cap's edge.
 */

let verify: VerifyStack;
let rep: Person;
let k = 0;

const as = (who: Person) => ({ as: who.token });
const stored = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;

/** A task of the rep's in `doc`'s stored state, written as the system. */
const taskOf = async (doc: Rec): Promise<Rec> =>
  (await verify.seed('crm_task', [{ subject: `Progress ${++k}`, owner_id: rep.id, ...doc }]))[0]!;

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@task-progress-status.test', {
    name: 'Progress Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 120_000);

describe('task_completion: progress agrees with the status on every write (hotcrm#2791)', () => {
  const progress = async (id: string): Promise<number> => Number((await stored('crm_task', id)).progress_percent);
  const edit = (id: string, doc: Rec): Promise<unknown> => verify.hooks.run('crm_task', 'update', { id, ...doc }, as(rep));
  const completed = async (): Promise<Rec> => {
    const task = await taskOf({ status: 'in_progress', progress_percent: 40 });
    await edit(task.id, { status: 'completed' });
    expect(await progress(task.id)).toBe(100);
    return task;
  };

  it('gives up the 100 when a completed task is reopened, to any open status', async () => {
    for (const status of ['in_progress', 'waiting', 'deferred']) {
      const task = await completed();
      await edit(task.id, { status });
      expect(await progress(task.id), status).toBe(0);
    }
  });

  it('keeps a percentage given in the same save as the reopen, but not the unchanged 100 a form sends back', async () => {
    const task = await completed();
    await edit(task.id, { status: 'in_progress', progress_percent: 60 });
    expect(await progress(task.id)).toBe(60);
    const again = await completed();
    await edit(again.id, { status: 'waiting', progress_percent: 100 });
    expect(await progress(again.id)).toBe(0);
  });

  it('keeps a completed task at 100, whatever percentage a save gives', async () => {
    const task = await completed();
    await edit(task.id, { progress_percent: 30 });
    expect(await progress(task.id)).toBe(100);
    const fresh = await taskOf({ status: 'in_progress' });
    await edit(fresh.id, { status: 'completed', progress_percent: 50 });
    expect(await progress(fresh.id)).toBe(100);
  });

  it('sets a task moved to Not Started to 0, and keeps it there when only the percentage is edited', async () => {
    const task = await taskOf({ status: 'in_progress', progress_percent: 40 });
    await edit(task.id, { status: 'not_started' });
    expect(await progress(task.id)).toBe(0);
    await edit(task.id, { progress_percent: 25 });
    expect(await progress(task.id)).toBe(0);
  });

  it('keeps the owner\'s own figure in between', async () => {
    const task = await taskOf({ status: 'in_progress', progress_percent: 20 });
    await edit(task.id, { progress_percent: 55 });
    expect(await progress(task.id)).toBe(55);
    await edit(task.id, { status: 'waiting' });
    expect(await progress(task.id)).toBe(55);
  });
});

// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { VerifyStack } from '@objectstack/verify';

type Rec = Record<string, any>;

/** The screen a paused `campaign_enrollment` run waits on. */
export const screenOf = (answer: unknown): Rec | undefined =>
  ((answer as Rec).screen ?? (answer as Rec).output?.screen) as Rec | undefined;

/**
 * Answer Enroll Members' criteria screen and, when somebody is to be added,
 * its confirmation (#3100), as the person who presses Next on both. A run with
 * nobody to add stays paused on its `nobody` screen, and a refused one ends.
 */
export async function submitAndConfirm(verify: VerifyStack, run: unknown, criteria: Rec, token: string): Promise<Rec> {
  const answer = (await verify.flows.resume(run as never, criteria, { as: token })) as Rec;
  return screenOf(answer)?.nodeId === 'confirm'
    ? (await verify.flows.resume(answer as never, { confirmChoice: 'enroll' }, { as: token })) as Rec
    : answer;
}

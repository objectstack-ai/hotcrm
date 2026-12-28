// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.
//
// The demo people's votes on knowledge articles (#3039; D5 a on #3036), cast by
// `scripts/demo-staff.ts` as step 3d.
//
// A vote names its reader and a seed cannot name a user, so each one is cast
// signed in as that person with the article's own Helpful / Not Helpful action.
// ⛔ No counter is ever written here: the app recounts the article from its votes.
//
// Cast ONCE. A person who already has a vote on an article keeps it, a changed
// one included, so a later run adds none and a run that stopped is finished by
// running it again.

import { knowledgeArticles, knowledgeArticlesZhCN } from '../../src/service/data/index.js';
import { settle, type DemoStoryDeps } from './demo-expenses.js';

type Verdict = 'helpful' | 'not_helpful';

const ACTION: Record<Verdict, string> = {
  helpful: 'mark_article_helpful',
  not_helpful: 'mark_article_not_helpful',
};

/** The seeded articles these people would open in their own work, with what each thought of it. */
const DEMO_VOTES: ReadonlyArray<{ readonly article: string; readonly votes: Readonly<Record<string, Verdict>> }> = [
  {
    // Everyone who mails customers. It answers the reps for the most part; the
    // last step, escalating to the platform team, did not help Emil.
    article: 'Emails Missing from the Activity Timeline',
    votes: { service_agent: 'helpful', service_manager: 'helpful', na_rep: 'helpful', eu_rep: 'not_helpful' },
  },
  {
    article: 'Converting a Qualified Lead',
    votes: { na_rep: 'helpful', eu_rep: 'helpful' },
  },
  {
    // What the service desk sends a customer who is locked out.
    article: 'Resetting Your Password',
    votes: { service_agent: 'helpful' },
  },
  {
    article: 'A Dashboard Chart Shows No Data',
    votes: { service_manager: 'helpful', na_rep: 'not_helpful' },
  },
  {
    // It says what the old setup is and gives no steps.
    article: 'Legacy SSO Setup',
    votes: { service_agent: 'not_helpful' },
  },
];

/**
 * What one run cast and how many votes were already there. `notes` are articles
 * this box no longer offers for a vote; `refused` are votes the app turned down,
 * which fail the run.
 */
export type DemoVoteOutcome = { cast: number; already: number; notes: string[]; refused: string[] };

const articleOf = async ({ admin, seedNames }: DemoStoryDeps, title: string) =>
  (await admin.query(
    'crm_knowledge_article',
    [['title', 'in', seedNames(knowledgeArticles, knowledgeArticlesZhCN, title, 'title')]],
    ['id', 'title', 'status', 'helpful_count', 'not_helpful_count'],
  ))[0];

export async function castDemoVotes(deps: DemoStoryDeps): Promise<DemoVoteOutcome> {
  const { admin, as, idOf, refusal } = deps;
  const out: DemoVoteOutcome = { cast: 0, already: 0, notes: [], refused: [] };
  for (const { article: title, votes } of DEMO_VOTES) {
    const article = await articleOf(deps, title);
    if (!article) {
      out.notes.push(`the article "${title}" is not on this box, so nobody voted on it`);
      continue;
    }
    const cast = await admin.query('crm_article_feedback', [['crm_knowledge_article', '=', String(article.id)]], ['owner_id']);
    const voters = new Set(cast.map((v) => String(v.owner_id)));
    for (const [key, verdict] of Object.entries(votes)) {
      if (voters.has(idOf(key))) {
        out.already++;
        continue;
      }
      // The two buttons show on a published article only.
      if (article.status !== 'published') {
        out.notes.push(`${key} did not vote on "${title}": the article is no longer published`);
        continue;
      }
      const { status, json } = await (await as(key)).post(
        `/api/v1/actions/crm_knowledge_article/${ACTION[verdict]}`,
        { recordId: String(article.id) },
      );
      if (status >= 200 && status < 300) out.cast++;
      else out.refused.push(`${key} could not vote on "${title}": ${refusal(status, json)}`);
    }
  }
  return out;
}

/**
 * Each article's two counts beside the votes behind them, printed whether or
 * not it passes. One failure per article whose counts are not its votes, and
 * one when the Knowledge list has no Helpful or no Not Helpful vote to show.
 */
export async function verifyDemoVotes(deps: DemoStoryDeps): Promise<string[]> {
  const failures: string[] = [];
  const total = { helpful: 0, not_helpful: 0 };
  for (const { article: title } of DEMO_VOTES) {
    const read = async () => {
      const article = await articleOf(deps, title);
      const votes = article
        ? await deps.admin.query('crm_article_feedback', [['crm_knowledge_article', '=', String(article.id)]], ['verdict'])
        : [];
      return { article, helpful: votes.filter((v) => v.verdict === 'helpful').length, notHelpful: votes.filter((v) => v.verdict === 'not_helpful').length };
    };
    const matches = (r: Awaited<ReturnType<typeof read>>) =>
      !r.article || (Number(r.article.helpful_count ?? 0) === r.helpful && Number(r.article.not_helpful_count ?? 0) === r.notHelpful);
    // The app recounts an article just after the vote.
    const now = await settle(read, matches);
    if (!now.article) continue;
    const helpful = Number(now.article.helpful_count ?? 0);
    const notHelpful = Number(now.article.not_helpful_count ?? 0);
    console.log(`   ${String(now.article.title).padEnd(46)} Helpful ${helpful} · Not Helpful ${notHelpful}`);
    if (!matches(now)) {
      failures.push(`"${title}" counts ${helpful} helpful and ${notHelpful} not helpful, but has ${now.helpful} and ${now.notHelpful} such votes`);
    }
    total.helpful += helpful;
    total.not_helpful += notHelpful;
  }
  if (total.helpful === 0 || total.not_helpful === 0) {
    failures.push('the demo votes left no Helpful or no Not Helpful count, so the Knowledge list has nothing to order by');
  }
  return failures;
}

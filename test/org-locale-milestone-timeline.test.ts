// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import artifact from '../objectstack.config';
import { Case } from '../src/service/objects/case.object';
import { Opportunity } from '../src/sales/objects/opportunity.object';
import { ServiceTranslations } from '../src/service/translations';
import { CrmTranslations } from '../src/sales/translations';
import { bootOptions, signUpPerson, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * The record timeline's milestone rows read in the organization's language
 * (#2817, the milestone half).
 *
 * A case that is escalated, resolved or closed, and a deal that is won or
 * lost, each get a timeline row from the object's `activityMilestones`. Until
 * objectstack#37524 the row was always the authored English sentence ("Case
 * escalated — …", "Deal won — …"), the one English line on a Chinese
 * organization's timeline. Since 19.0.0-next.0 the pack translates it under
 * `objects.OBJECT._milestones.FIELD.VALUE.summary`, and the platform composes
 * the row at READ time in the reader's language: the stored row keeps the
 * authored sentence, so this suite reads as a person, never as the system.
 *
 * The reader's language is the organization's Localization setting (else
 * `en-US`), and an `Accept-Language` on the request overrides it. The app's
 * `i18n.defaultLocale` is NOT a fallback here, unlike the stored text of
 * `test/org-locale-stored-text.test.ts`; so each organization below sets its
 * Localization language through the Settings route, as an admin does.
 *
 * Each zh-CN expectation is the zh-CN pack's template with its token filled,
 * so a dropped or misaddressed pack entry reads English and goes red; each en
 * expectation is the authored sentence.
 */

const MILESTONES: Array<{ object: string; def: Rec; bundle: Rec }> = [
  { object: 'crm_case', def: Case as Rec, bundle: ServiceTranslations as Rec },
  { object: 'crm_opportunity', def: Opportunity as Rec, bundle: CrmTranslations as Rec },
];

/** The authored summary of the milestone firing on `field` = `value`. */
const authored = (object: string, field: string, value: string): string => {
  const { def } = MILESTONES.find((m) => m.object === object)!;
  const hit = (def.activityMilestones as Rec[]).find((m) => m.field === field && m.value === value);
  if (!hit) throw new Error(`${object} declares no milestone on ${field} = ${value}`);
  return hit.summary as string;
};

/** The pack's template for that milestone in `locale`. */
const packed = (locale: string, object: string, field: string, value: string): string => {
  const { bundle } = MILESTONES.find((m) => m.object === object)!;
  const found = bundle[locale]?.objects?.[object]?._milestones?.[field]?.[value]?.summary;
  if (typeof found !== 'string') throw new Error(`no ${locale} template at objects.${object}._milestones.${field}.${value}.summary`);
  return found;
};

const fill = (template: string, values: Record<string, string>): string =>
  template.replace(/\{(\w+)\}/g, (_, token: string) => {
    const value = values[token];
    if (value === undefined) throw new Error(`no value for the token {${token}}`);
    return value;
  });

const CJK = /[一-鿿]/;

/** The shipped artifact, its organization's language set after boot. */
const artifactIn = (locale: string): typeof artifact => {
  const a = artifact as unknown as Rec;
  return { ...a, i18n: { ...a.i18n, defaultLocale: locale } } as typeof artifact;
};

describe.each([
  { locale: 'zh-CN', chinese: true },
  { locale: 'en', chinese: false },
])('the timeline of an organization whose language is $locale (#2817)', { timeout: 60_000 }, ({ locale, chinese }) => {
  const expected = (object: string, field: string, value: string, tokens: Record<string, string>): string =>
    fill(chinese ? packed(locale, object, field, value) : authored(object, field, value), tokens);

  let verify: VerifyStack;
  let agent: Person;
  let rep: Person;
  let k = 0;

  beforeAll(async () => {
    verify = await bootStack(artifactIn(locale), bootOptions());
    const admin = await verify.signIn();
    // Setup → Localization → Language, through the route the Setup page writes.
    const put = await verify.raw('/api/settings/localization', {
      method: 'PUT',
      headers: { authorization: `Bearer ${admin}`, 'content-type': 'application/json' },
      body: JSON.stringify({ locale }),
    });
    expect(put.status, await put.clone().text()).toBe(200);
    agent = await signUpPerson(verify, `agent@milestone-${locale}.test`, { name: 'Milestone Agent', permissionSets: ['service_agent'] });
    rep = await signUpPerson(verify, `rep@milestone-${locale}.test`, {
      name: 'Milestone Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
    });
    expect((await verify.contextFor(agent.token)).locale, 'the reader does not carry the organization language').toBe(locale);
  }, 300_000);

  afterAll(async () => {
    await verify?.stop();
  });

  /** The milestone rows on a record, as `reader` reads them, oldest first. */
  const milestoneRows = async (object: string, id: string, reader: Person): Promise<string[]> =>
    (await verify.rows('sys_activity', { object_name: object, record_id: id }, { as: reader.token }))
      .filter((r) => r.type !== 'created')
      .sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)))
      .map((r) => String(r.summary));

  it('a case escalated, resolved and closed', async () => {
    const [acct] = await verify.seed('crm_account', [{ name: `Milestone Co ${++k}`, owner_id: rep.id }]);
    const subject = `Line down ${k}`;
    const kase = await verify.hooks.run('crm_case', 'insert', {
      subject, description: 'All lines are down.', crm_account: acct!.id, status: 'new', priority: 'medium',
    }, { as: agent.token });
    await verify.hooks.run('crm_case', 'update', { id: kase.id, status: 'escalated', escalation_reason: 'Customer escalation' }, { as: agent.token });
    await verify.hooks.run('crm_case', 'update', { id: kase.id, status: 'resolved', resolution: 'Line restored.' }, { as: agent.token });
    await verify.hooks.run('crm_case', 'update', { id: kase.id, status: 'closed' }, { as: agent.token });

    const rows = await milestoneRows('crm_case', String(kase.id), agent);
    expect(rows).toEqual(['escalated', 'resolved', 'closed'].map((v) => expected('crm_case', 'status', v, { subject })));
    for (const row of rows) expect(CJK.test(row), row).toBe(chinese);
  });

  it.each([
    { stage: 'closed_won', reason: { win_reason: 'better_price' } },
    { stage: 'closed_lost', reason: { loss_reason: 'price' } },
  ])('a deal moved to $stage', async ({ stage, reason }) => {
    const [acct] = await verify.seed('crm_account', [{ name: `Milestone Co ${++k}`, owner_id: rep.id }]);
    const name = `Milestone Deal ${k}`;
    const [opp] = await verify.seed('crm_opportunity', [{
      name, amount: 10_000, stage: 'negotiation', close_date: '2030-06-30', crm_account: acct!.id, owner_id: rep.id,
    }]);
    await verify.hooks.run('crm_opportunity', 'update', { id: opp!.id, stage, ...reason }, { as: rep.token });

    const rows = await milestoneRows('crm_opportunity', String(opp!.id), rep);
    expect(rows).toEqual([expected('crm_opportunity', 'stage', stage, { name })]);
    expect(CJK.test(rows[0]!), rows[0]).toBe(chinese);
  });
});

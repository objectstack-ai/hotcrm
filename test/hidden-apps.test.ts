// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import stack, { servedApps, walk, type AnyRec } from './helpers/composed-stack';

/**
 * The Service app and the Marketing app are hidden, not removed (#3303).
 *
 * hotlong, 2027-01-02: 「市场，服务都隐藏」. What each persona's launcher then
 * offers is `test/app-navigation-audience.test.ts`, and who is offered Add to
 * Campaign is `test/campaign-enrollment-doors.test.ts`; this suite holds the
 * switches themselves, and what has to survive them: the field lead conversion
 * writes, and a menu that is complete when an administrator brings an app back.
 */
const HIDDEN = ['crm_service', 'crm_marketing'];

describe('the Service and Marketing apps are hidden (#3303)', () => {
  const apps = servedApps();
  const field = (object: string, name: string): AnyRec =>
    ((stack as AnyRec).objects as AnyRec[]).find((o) => o.name === object)!.fields[name];

  it('exactly these two apps are switched off, and neither by `hidden`', () => {
    expect(apps.filter((app) => app.active === false).map((app) => app.name).sort()).toEqual([...HIDDEN].sort());
    // `hidden: true` is the user-menu list, not "off".
    expect(apps.filter((app) => app.hidden === true).map((app) => app.name)).toEqual([]);
  });

  it.each([
    ['crm_case', 'crm_account'], ['crm_case', 'crm_contact'],
    ['crm_campaign_member', 'crm_lead'], ['crm_campaign_member', 'crm_contact'],
  ])('%s.%s puts no tab on the record it points at', (object, name) => {
    expect(field(object, name).relatedList).toBe(false);
  });

  it("the deal keeps its campaign, out of sight", () => {
    expect(field('crm_opportunity', 'crm_campaign')).toMatchObject({ type: 'lookup', reference: 'crm_campaign', hidden: true });
  });

  it.each([
    ['crm_service', ['crm_case', 'crm_knowledge_article', 'crm_account', 'crm_contact']],
    ['crm_marketing', ['crm_campaign', 'crm_lead', 'crm_account', 'crm_contact']],
  ])('%s keeps its whole menu for the administrator who brings it back', (name, objects) => {
    const nav = apps.find((app) => app.name === name)!.navigation;
    const shown = new Set([...walk(nav)].map((node) => node.objectName).filter(Boolean));
    expect(objects.filter((object) => !shown.has(object))).toEqual([]);
  });
});

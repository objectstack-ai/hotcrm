// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { OBJECT_COLORS } from '@objectstack/spec/data';
import { packageStacks } from '../objectstack.composition';
import composedStack, { servedApp, type AnyRec } from './helpers/composed-stack';

/**
 * Every HotCRM object is drawn on a tile of its own colour (#2748, #2733).
 *
 * The console draws an object's icon as a white glyph on a rounded square of
 * the object's `color`, one name from the platform's closed palette
 * (`OBJECT_COLORS`); an object with no `color` is drawn `gray`, and the
 * platform leaves the choice to the app package (objectstack#36141). HotCRM
 * declared none, so every sidebar read in gray. The colours are chosen by two
 * rules, and this file pins both:
 *
 *  1. **A module app's objects take its app's colour family** (#2748): an
 *     object's tile matches the app a user found it in. Service blue,
 *     Marketing pink, Order to Cash green, Expenses purple — the palette names closest to each app's `branding.primaryColor`.
 *
 *  2. **In the Sales app sidebar, objects next to each other differ** (#2733):
 *     the sidebar lists 16 objects — its own and the ones the revenue, o2c and
 *     service modules contribute — and with eight colours some repeat, so a
 *     repeat is never adjacent; Lead, Account, Contact and Opportunity are four
 *     different colours; and no everyday object (tasks, opportunities) is red,
 *     where red reads as an alarm. This rule is why the Sales package's own
 *     objects, and the revenue objects in its sidebar, are NOT one orange or
 *     amber family as #2748's table suggested: an all-orange Sales group cannot
 *     tell a Lead from an Account. Opportunity and Forecast keep the app's
 *     orange; the rest borrow the other hues.
 *
 * The sidebar is read AS SERVED (`servedApp`), contributions folded in by the
 * platform's own fold, so a new entry — or a module moving one — is held to
 * the rule without being listed here.
 */

const objects = ((composedStack as AnyRec).objects ?? []) as AnyRec[];
const colourOf = new Map(objects.map((o) => [String(o.name), o.color as string | undefined]));

describe('every HotCRM object declares a palette colour (#2748)', () => {
  it('reads the whole object roster', () => {
    // Guard the guard: an empty roster would pass every check below.
    expect(objects.length).toBeGreaterThan(30);
  });

  it('gives each object a colour from the platform palette', () => {
    const palette: readonly string[] = OBJECT_COLORS;
    const offenders = objects
      .filter((o) => typeof o.color !== 'string' || !palette.includes(o.color))
      .map((o) => ({ object: o.name, color: o.color }));
    expect(offenders).toEqual([]);
  });

  /** Module package id → the palette name of its app's colour. */
  const FAMILY: Record<string, string> = {
    'app.objectstack.hotcrm.service': 'blue',
    'app.objectstack.hotcrm.marketing': 'pink',
    'app.objectstack.hotcrm.o2c': 'green',
    'app.objectstack.hotcrm.expense': 'purple',
  };

  it.each(Object.entries(FAMILY))('draws every object of %s in its app colour, %s', (packageId, family) => {
    const stack = (packageStacks as AnyRec[]).find((s) => s.manifest?.id === packageId);
    expect(stack, `no package ${packageId}`).toBeDefined();
    const own = ((stack!.objects ?? []) as AnyRec[]).map((o) => ({ object: o.name, color: o.color }));
    expect(own.length).toBeGreaterThan(0);
    expect(own).toEqual(own.map((o) => ({ ...o, color: family })));
  });
});

describe('the Sales app sidebar never puts two objects of one colour side by side (#2733)', () => {
  type Entry = { id: string; object: string; gated: boolean };

  /** The object entries of the served Sales sidebar, top to bottom, across groups. */
  const ENTRIES: Entry[] = (() => {
    const walk = (nodes: AnyRec[]): Entry[] =>
      nodes.flatMap((n) => {
        if (n.type === 'group') return walk((n.children ?? []) as AnyRec[]);
        if (n.type !== 'object') return [];
        return [{ id: String(n.id), object: String(n.objectName), gated: n.visible !== undefined }];
      });
    return walk((servedApp('crm_enterprise').navigation ?? []) as AnyRec[]);
  })();

  /**
   * The pairs allowed to meet (AGENTS.md rule 11; the notes are beside the
   * entries in `src/o2c/index.ts`). The o2c module contributes one block in
   * one green, and there is no order of it in which two of its objects do not
   * meet — true only because every o2c object is green; a module object in
   * another colour would give the block an order with no clash:
   *
   *  - Payment Plans beside My Invoice Requests — the Invoicing and
   *    Collection group of the stage-1 design (hotcrm#3260), which gathers
   *    the module's entries in one closed group;
   *  - My Red Reversal Requests beside My Invoice Requests — the
   *    maintainer's placement (hotcrm#3142).
   *
   * In sidebar order. A pair joining or leaving this list is a sidebar
   * decision; make it here and in the navigation together.
   */
  const ALLOWED_NEIGHBOURS = new Set([
    'crm_billing_milestone | crm_invoice_request: green',
    'crm_invoice_request | crm_invoice_reversal: green',
  ]);

  it('reads the sidebar with the module contributions folded in', () => {
    const distinct = new Set(ENTRIES.map((e) => e.object));
    expect(distinct.size).toBe(16);
    for (const contributed of ['crm_quote', 'crm_product', 'crm_price_book', 'crm_knowledge_article', 'crm_billing_milestone', 'crm_invoice_request', 'crm_invoice_reversal']) {
      expect(distinct.has(contributed), contributed).toBe(true);
    }
  });

  /**
   * Adjacent object entries of one sidebar, as a persona sees it. An entry
   * behind a `visible` gate is shown to some personas and not others, so its
   * neighbours meet when it is hidden: every combination of hidden gated
   * entries is checked. Two entries on the same object (My Invoice Requests
   * and Awaiting My Approval) are the same tile and are not a clash. Non-object
   * entries (dashboards, reports, the Inbox) draw no object tile and are skipped.
   */
  it('gives neighbouring objects different colours, for every persona gate', () => {
    const gated = ENTRIES.filter((e) => e.gated);
    expect(gated.length).toBeGreaterThan(0);
    const clashes = new Set<string>();
    for (let mask = 0; mask < 1 << gated.length; mask++) {
      const hidden = new Set(gated.filter((_, i) => mask & (1 << i)).map((e) => e.id));
      const shown = ENTRIES.filter((e) => !hidden.has(e.id));
      for (let i = 1; i < shown.length; i++) {
        const [a, b] = [shown[i - 1]!, shown[i]!];
        if (a.object !== b.object && colourOf.get(a.object) === colourOf.get(b.object)) {
          clashes.add(`${a.object} | ${b.object}: ${colourOf.get(a.object)}`);
        }
      }
    }
    expect([...clashes].filter((c) => !ALLOWED_NEIGHBOURS.has(c))).toEqual([]);
    // The allowance is used, or it goes.
    expect([...clashes].filter((c) => ALLOWED_NEIGHBOURS.has(c))).toEqual([...ALLOWED_NEIGHBOURS]);
  });

  it('draws Lead, Account, Contact and Opportunity in four different colours', () => {
    const main = ['crm_lead', 'crm_account', 'crm_contact', 'crm_opportunity'].map((name) => colourOf.get(name));
    expect(new Set(main).size).toBe(4);
  });

  it('keeps red off the everyday objects', () => {
    for (const name of ['crm_task', 'crm_opportunity', 'crm_lead', 'crm_account', 'crm_contact', 'crm_event']) {
      expect({ object: name, color: colourOf.get(name) }).not.toEqual({ object: name, color: 'red' });
    }
  });
});

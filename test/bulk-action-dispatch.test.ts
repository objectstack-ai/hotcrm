// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import stack from './helpers/composed-stack';

/**
 * The bulk-dispatch contract: how a list view delivers a multi-row selection
 * to an action, and how that action reads it (#508).
 *
 * Split out of `metadata-references.test.ts`, which owns dangling-reference
 * guards and is one edit from the 100KB hygiene ceiling. The guard that used to
 * live there said the OPPOSITE of what this file says, and the inversion is the
 * point:
 *
 * Until #508 closed, that file forbade any view from naming `mass_update_stage`
 * in `bulkActions`, on the finding that the selection-bar button was a
 * client-side no-op — zero network requests, generic success toast. The premise
 * was disproven end to end by the platform (objectstack-ai/objectstack#5568,
 * closed works-as-declared): the console delivers a selection perfectly well,
 * through `bulkActionDefs` + `execution: 'aggregate'`, which makes the grid
 * renderer inject every selected id into the builtin `params._selectedIds`. The
 * button looked dead because the DECLARATION was missing (#588 had removed it),
 * and the no-op the old guard described is what a bare-string `bulkActions`
 * entry produced when the action behind it had no per-record dispatcher. Since
 * protocol 19 (#2860) a list view no longer names actions: an action placed at
 * `selection` is the per-record form, on every grid view of its object.
 *
 * So the guard is inverted, not deleted: the risk it protected against is real
 * and unchanged — a bulk button that reports success and writes nothing — but
 * its direction was wrong. What must not regress now is the declaration itself.
 *
 * These are METADATA pins: they assert the shape the renderer needs. The
 * execution half — that the shape actually moves rows — is
 * `test/script-bodies.test.ts`, which runs the shipped bodies against a real
 * ObjectQL kernel with `_selectedIds` in the params bag. Update Stage left the
 * aggregate contract in #2586 (see the first test below).
 */

type AnyRec = Record<string, any>;

const views: AnyRec[] = (stack as any).views ?? [];
const actions: AnyRec[] = (stack as any).actions ?? [];
const flows: AnyRec[] = (stack as any).flows ?? [];
const actionNames = new Set(actions.map((a) => a.name));

const listsOf = (v: AnyRec): AnyRec[] =>
  [v.list, ...Object.values(v.listViews ?? {})].filter(Boolean) as AnyRec[];

describe('bulk dispatch is declared the way the renderer reads it', () => {
  // #2586. Update Stage was the aggregate contract from #508 to #2586: one
  // dispatch into a system-elevated body that looped over `_selectedIds`. That
  // body moved deals the caller could only read and deals an approval had
  // locked, and the bar could only report its one rejection as N failures
  // (#2587). It is now a declared write, dispatched once per row; the platform
  // writes each row as the caller, and the bar counts and explains each row.
  it('the opportunity list dispatches mass_update_stage once per selected row (#2586)', () => {
    const action = actions.find((a) => a.name === 'mass_update_stage');
    expect(action, 'no mass_update_stage action').toBeTruthy();
    expect(action!.execution).toBe('perRecord');

    // …and NOT as an aggregate def anywhere: that would hand the declared
    // write no `recordId`, and the platform refuses a declared write without one.
    const aggregate: string[] = [];
    for (const v of views) {
      for (const list of listsOf(v)) {
        for (const d of (list.bulkActionDefs ?? []) as AnyRec[]) {
          if (d?.name === 'mass_update_stage') aggregate.push(`view "${list.name ?? 'default'}"`);
        }
      }
    }
    expect(
      aggregate,
      'mass_update_stage is wired as a bulk def here, but it is a per-record declared write:\n  '
      + aggregate.join('\n  '),
    ).toEqual([]);
  });

  // #2338 item 4. Measured on 18.2.0: a named list view does not inherit the
  // `list` view's bulk defs (All Opportunities' bar offered Delete only), and
  // the list-header copy that every view did show failed on any selection, so
  // it was dropped. Update Stage reaches every grid view's bar through its
  // action's `selection` location (protocol 19, #2860). Delete is a bulk def,
  // which each grid list declares itself; losing it is as much a regression
  // as losing Update Stage. A grid list is the kind the console draws row
  // selection on; kanban, calendar, timeline and gallery lists draw none.
  it('every opportunity grid list offers Update Stage and Delete on its selection bar (#2338 item 4)', () => {
    const action = actions.find((a) => a.name === 'mass_update_stage');
    expect(action, 'no mass_update_stage action').toBeTruthy();
    expect(action!.locations ?? [], 'Update Stage is not placed on the selection bar').toContain('selection');
    const oppView = views.find((v) => (v.list?.data?.object ?? v.object) === 'crm_opportunity');
    const grids = listsOf(oppView!).filter((l) => (l.type ?? 'grid') === 'grid');
    expect(grids.length, 'the opportunity views ship fewer grid lists than when this was pinned').toBeGreaterThanOrEqual(6);
    const noDelete = grids
      .filter((l) => !((l.bulkActionDefs ?? []) as AnyRec[]).some((d) => d?.operation === 'delete'))
      .map((l) => l.name);
    expect(noDelete, 'these opportunity grid lists lost the bulk Delete on the selection bar').toEqual([]);
  });

  it('mass_update_stage is not drawn in the list header, where it gets no selection (#2338 item 4)', () => {
    const action = actions.find((a) => a.name === 'mass_update_stage');
    expect(action, 'no mass_update_stage action').toBeTruthy();
    expect(action!.locations ?? []).not.toContain('list');
  });

  it('every custom bulk def names a real action', () => {
    // Coverage nothing else has. The spec schema cannot resolve a name
    // against THIS app's actions — `SnakeCaseIdentifierSchema` checks the
    // spelling, not the referent. An aggregate def naming an action that does
    // not exist gets no `actionDef` attached by the renderer, so the button
    // dispatches nothing: the silent no-op again, through a third door.
    //
    // What this test deliberately does NOT re-assert is `execution:
    // 'aggregate'` on a custom def. That was in the first draft and it was a
    // phantom: `defineView` parses through the spec at MODULE IMPORT time, so a
    // custom def without `execution` throws a ZodError carrying the whole
    // #4457 explanation before this file can collect a single test. The
    // assertion could never fail, because metadata in that state cannot be
    // imported at all — verified by making the edit and watching the suite fail
    // to load rather than fail an expectation. The schema owns that verdict and
    // states it better; re-stating it here would only look like coverage.
    const bad: string[] = [];
    for (const v of views) {
      for (const list of listsOf(v)) {
        for (const def of (list.bulkActionDefs ?? []) as AnyRec[]) {
          if (def?.operation !== 'custom') continue;
          if (!actionNames.has(def.name)) {
            bad.push(`view "${list.name ?? 'default'}" bulk "${def.name}": names no defined action`);
          }
        }
      }
    }
    expect(bad, `custom bulk defs that cannot dispatch:\n  ${bad.join('\n  ')}`).toEqual([]);
  });

  /**
   * The handler half of the same contract.
   *
   * The declaration only DELIVERS the selection; something has to read it, and
   * the key is `_selectedIds` with a leading underscore — a builtin of the
   * action-params gate, alongside `recordId` / `objectName`. #508 spent two
   * release candidates believing multi-select delivery did not exist because
   * every probe spelled the key without that underscore: a top-level
   * `selectedIds` (never merged into the params bag) and a `params.selectedIds`
   * (correctly refused by the strict gate as undeclared).
   */
  it('every action wired as an aggregate def reads the selection from the builtin `_selectedIds`', () => {
    // Since #2586 the expense module's Submit for Reimbursement pair is the
    // app's aggregate wiring; Update Stage left it for the per-record declared
    // write. The pin follows the wiring, not a name.
    const wired = new Set<string>();
    for (const v of views) {
      for (const list of listsOf(v)) {
        for (const d of (list.bulkActionDefs ?? []) as AnyRec[]) {
          if (d?.operation === 'custom' && d.execution === 'aggregate') wired.add(String(d.name));
        }
      }
    }
    expect(wired.size, 'no aggregate bulk def is left to pin').toBeGreaterThan(0);
    for (const name of wired) {
      const action = actions.find((a) => a.name === name);
      expect(action, `${name} is not defined`).toBeTruthy();
      const source = String(action!.body?.source ?? '');

      expect(
        source.includes('input._selectedIds'),
        `${name}'s body does not read \`input._selectedIds\` — the aggregate dispatch delivers the `
        + 'selection under exactly that builtin key and nothing else carries it',
      ).toBe(true);

      // The no-underscore spelling is not a synonym and not a fallback: nothing
      // can deliver it, so a limb reading it only ever sees `undefined`.
      // Matched with a boundary so `input._selectedIds` itself does not trip it.
      expect(
        /(?<![\w$])input\.selectedIds\b/.test(source),
        `${name}'s body reads \`input.selectedIds\` (no underscore) — an undeliverable key: the `
        + 'params gate refuses it as undeclared, and the renderer injects only `_selectedIds`',
      ).toBe(false);

      // `_selectedIds` is injected by the renderer and admitted by the gate as
      // a builtin. Declaring it as a param is not a supported authoring move.
      const declared = (action!.params ?? []).map((p: AnyRec) => p?.name);
      expect(declared, `${name}: builtin keys must not be declared as action params`)
        .not.toContain('_selectedIds');
    }
  });
});

/**
 * The OTHER contract, pinned on the lead action's `selection` placement (#813;
 * Update Stage joined this contract in #2586).
 *
 * `create_campaign` declares the `selection` location — the per-record
 * fan-out; until protocol 19 (#2860) the lead list named it in `bulkActions`.
 * The selection bar draws the action with its own label / icon / params /
 * `visible` and dispatches it ONCE PER selected row, each call carrying that row's `recordId` and no selection
 * array. So the action's whole per-row input is the row id, and multi-lead
 * enrolment already works: it just arrives one lead at a time.
 *
 * Since #2167 the action is a FLOW action over `campaign_lead_member_enroll`,
 * the one flow that enrolls one lead as the caller: the door seeds the row id
 * into the flow input its `recordIdParam` names, and the collected campaign
 * rides under the param's `name`, the flow's other input. Until #813 the
 * script body it replaced also carried a `selectedIds` limb that never
 * executed — nothing delivers a no-underscore `selectedIds` on EITHER contract
 * — and these pin why no such channel may come back AND the wiring the action
 * depends on.
 *
 * The two halves are one test on purpose: one lead per dispatch is correct
 * *because* the action is placed at `selection`. Move the lead list to an aggregate
 * def and the door stops receiving a recordId at all — every dispatch would
 * reach the flow with no lead. Whichever half changes, this goes red rather
 * than the button.
 */
describe('create_campaign is the per-record fan-out, action and wiring agreeing (#813)', () => {
  const leadLists = () => {
    const leadView = views.find((v) => (v.list?.data?.object ?? v.object) === 'crm_lead');
    expect(leadView, 'no crm_lead view').toBeTruthy();
    return listsOf(leadView!);
  };

  it('the action is placed at `selection`, not wired as an aggregate def', () => {
    const lists = leadLists();
    const createCampaign = actions.find((a) => a.name === 'create_campaign');
    expect(
      (createCampaign?.locations ?? []).includes('selection'),
      'create_campaign is no longer placed at `selection`. That placement IS the '
        + 'per-record contract the action is written for — it hands the flow one row id and nothing else. '
        + 'Dropping it removes multi-lead enrolment from the selection bar; replacing it with an '
        + 'aggregate def sends the whole selection in `_selectedIds` and NO recordId, so every '
        + 'dispatch would reach the flow with no lead (#813).',
    ).toBe(true);

    const aggregateDefs = lists.flatMap((l) =>
      ((l.bulkActionDefs ?? []) as AnyRec[]).filter((d) => d?.name === 'create_campaign'),
    );
    expect(
      aggregateDefs,
      'create_campaign is declared as a bulk DEF on the lead list while the action still hands '
        + 'its flow one row id. Moving it to `execution: \'aggregate\'` is a product decision (one '
        + 'audit entry per run instead of per lead, plus all-or-nothing failure semantics) and '
        + 'needs a door that takes `_selectedIds` in the same change — see `mass_update_stage` for '
        + 'the finished shape.',
    ).toEqual([]);
  });

  it('the flow action takes the dispatched row as its lead, and no undeliverable selection key', () => {
    const createCampaign = actions.find((a) => a.name === 'create_campaign');
    expect(createCampaign, 'create_campaign is not defined').toBeTruthy();
    expect(createCampaign!.type).toBe('flow');
    const flow = flows.find((f) => f.name === createCampaign!.target);
    expect(flow, `create_campaign targets ${createCampaign!.target}, which is not a registered flow`).toBeTruthy();
    const inputs = ((flow!.variables ?? []) as AnyRec[]).filter((v) => v.isInput).map((v) => v.name).sort();

    expect(
      inputs.includes(createCampaign!.recordIdParam),
      'create_campaign no longer seeds the dispatched row into an input of its flow — the per-record '
        + 'fan-out delivers the lead as the row id and carries no selection array, so `recordIdParam` '
        + `must name the flow's lead input (inputs: ${inputs.join(', ')})`,
    ).toBe(true);
    // Every collected value reaches the flow under an input it declares.
    const paramNames = ((createCampaign!.params ?? []) as AnyRec[]).map((p) => p.name ?? p.field);
    expect([...paramNames, createCampaign!.recordIdParam].sort()).toEqual(inputs);

    expect(
      paramNames.filter((n) => /^_?selectedIds$/.test(String(n))),
      'create_campaign declares a `selectedIds` param again. It is not a fallback and not a '
        + 'forward-compatible limb: on the fan-out contract nothing delivers any selection array, '
        + 'and on the aggregate contract the key is the builtin `_selectedIds`, which is never '
        + 'declared. Top-level it is never merged into the params bag (#813).',
    ).toEqual([]);
  });
});

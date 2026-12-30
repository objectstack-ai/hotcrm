// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type * as Automation from '@objectstack/spec/automation';

type Flow = Automation.Flow;

/**
 * What a module that depends on this one may add to it at composition time
 * (hotcrm#3214).
 *
 * This package knows nothing of projects. Project Delivery adds the Project
 * field to the expense, the report and the travel request through
 * `objectExtensions` (`src/psa/extensions/`), and with it two things an
 * extension cannot carry: a Project column in this package's list views, and
 * the narrowing of this package's two approvals to a record with no project
 * (its own approvals take a record on a project). Both used to be authored
 * here, naming the field; since the default build ships without Project
 * Delivery, `pnpm validate` refuses both there (`list-view-field-unknown`,
 * `expression-invalid`). So Project Delivery supplies them as data, and
 * `objectstack.composition.ts`, the one file that sees both packages, hands
 * them to {@link createHotCrmExpenseStack} only in a build that carries it.
 * This package never imports the module that supplies them.
 */
export type ExpenseAddOns = {
  /**
   * Per flow `name`: a predicate the flow's start condition must also meet.
   * A flow named here that this package does not register is refused, so a
   * rename cannot silently drop the guard.
   */
  readonly entryGuards?: Readonly<Record<string, { readonly source: string }>>;
  /** Columns added to this package's list views. */
  readonly columns?: readonly ExpenseColumnAddOn[];
};

/** One column added to one list view of this package. */
export type ExpenseColumnAddOn = {
  /** The list view: `list` for a view group's default list, otherwise its `listViews` key. */
  readonly view: string;
  /** The object the view group lists, which tells the groups apart. */
  readonly object: string;
  /** The field the new column follows. A field the view does not show is refused. */
  readonly after: string;
  /** The column: its field, and its width where the view's columns carry widths. */
  readonly column: { readonly field: string; readonly width?: number };
};

const both = (a: { source: string }, b: { source: string }) => ({ dialect: 'cel' as const, source: `(${a.source}) && (${b.source})` });

/** The flows with each one's start condition narrowed by its guard. */
export const withEntryGuards = (flows: readonly Flow[], guards: ExpenseAddOns['entryGuards'] = {}): Flow[] => {
  const unknown = Object.keys(guards).filter((name) => !flows.some((flow) => flow.name === name));
  if (unknown.length > 0) throw new Error(`Expense add-ons guard flows this package does not register: ${unknown.join(', ')}`);
  return flows.map((flow) => {
    const guard = guards[flow.name];
    if (!guard) return flow;
    return {
      ...flow,
      nodes: flow.nodes.map((node) => {
        const condition = (node.config as { condition?: { source: string } } | undefined)?.condition;
        if (node.type !== 'start' || !condition) return node;
        return { ...node, config: { ...node.config, condition: both(condition, guard) } };
      }),
    };
  });
};

type Column = string | { field: string; width?: number };
type ListView = { data?: { object?: string }; columns?: Column[] };
type ViewGroup = { list?: ListView; listViews?: Record<string, ListView> };

const insertAfter = (columns: Column[], add: ExpenseColumnAddOn): Column[] => {
  const at = columns.findIndex((column) => (typeof column === 'string' ? column : column.field) === add.after);
  if (at < 0) throw new Error(`Expense add-on column "${add.column.field}" follows "${add.after}", which ${add.object}.${add.view} does not show`);
  const entry: Column = typeof columns[at] === 'string' ? add.column.field : { ...add.column };
  return [...columns.slice(0, at + 1), entry, ...columns.slice(at + 1)];
};

/** The view groups with every added column in place. */
export const withColumns = <T extends object>(groups: readonly T[], columns: ExpenseAddOns['columns'] = []): T[] => {
  const placed = new Set<ExpenseColumnAddOn>();
  const result = groups.map((group) => {
    const g = group as ViewGroup;
    const object = g.list?.data?.object;
    const mine = columns.filter((add) => add.object === object);
    if (mine.length === 0) return group;
    const apply = (key: string, view: ListView | undefined): ListView | undefined => {
      if (!view?.columns) return view;
      let cols = view.columns;
      for (const add of mine.filter((a) => a.view === key)) { cols = insertAfter(cols, add); placed.add(add); }
      return cols === view.columns ? view : { ...view, columns: cols };
    };
    return {
      ...group,
      ...(g.list ? { list: apply('list', g.list) } : {}),
      ...(g.listViews ? { listViews: Object.fromEntries(Object.entries(g.listViews).map(([key, view]) => [key, apply(key, view)])) } : {}),
    } as T;
  });
  const missed = columns.filter((add) => !placed.has(add));
  if (missed.length > 0) throw new Error(`Expense add-on columns name views this package does not register: ${missed.map((a) => `${a.object}.${a.view}`).join(', ')}`);
  return result;
};

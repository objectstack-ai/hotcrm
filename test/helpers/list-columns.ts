// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import stack, { type AnyRec } from './composed-stack';

/**
 * The columns a parent's record page draws for one child list, as this app
 * authors them since spec 19.1 (hotcrm#3035). Before 19.1 they were
 * `relatedListColumns` on the child's link; 19.1 moved them to the parent's
 * layout (conversion `field-related-list-columns-to-parent`), in one of three
 * places, read here in this order:
 *
 *   1. `tableColumns` on the parent's field group that places the child as a
 *      body table (`fieldGroups[].relatedList`);
 *   2. `columns` on the parent's own `relatedLists` entry `{ list, columns }`;
 *   3. `columns` on a list placement another package writes on its object
 *      extension of the parent (`objectExtensions[].place`).
 *
 * `list` is the child object, or `child.field` where the child has several
 * links to the parent. A bare child name also matches a `child.field` entry
 * when `field` is given. Returns undefined when the app names no columns: the
 * list then derives them from the child's `highlightFields`.
 */
export function listColumns(parent: string, child: string, field?: string): string[] | undefined {
  const names = new Set([child, ...(field ? [`${child}.${field}`] : [])]);
  const matches = (entry: unknown): boolean =>
    typeof entry === 'object' && entry !== null && names.has(String((entry as AnyRec).list));

  const objects = (stack.objects ?? []) as AnyRec[];
  const owner = objects.find((o) => o.name === parent);
  if (!owner) throw new Error(`object ${parent} is not in the composed stack`);

  const group = ((owner.fieldGroups ?? []) as AnyRec[]).find((g) => names.has(String(g.relatedList)));
  if (group?.tableColumns) return group.tableColumns as string[];

  const own = ((owner.relatedLists ?? []) as unknown[]).find(matches) as AnyRec | undefined;
  if (own?.columns) return own.columns as string[];

  for (const ext of (stack.objectExtensions ?? []) as AnyRec[]) {
    if (ext.extend !== parent) continue;
    const placed = ((ext.place ?? []) as unknown[]).find(matches) as AnyRec | undefined;
    if (placed?.columns) return placed.columns as string[];
  }
  return undefined;
}

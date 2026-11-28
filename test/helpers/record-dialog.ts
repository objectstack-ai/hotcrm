// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { ExpressionEngine } from '@objectstack/formula';

type AnyRec = Record<string, any>;

/**
 * Which of an object's fields the console's New and Edit dialogs offer a
 * person, on protocol 19 (#2820).
 *
 * Since objectstack#36425 the dialogs load no internal form view: they lay the
 * record out by the object's `fieldGroups` and follow the rules on its fields.
 * This is the reading of the field metadata the suites pin THIS app's choices
 * against — which field is asked on New, which waits for Edit, which no person
 * types — and it reads only the keys the platform documents for that
 * (`@objectstack/spec` `FieldSchema`): `hidden`, `readonly`, `uiReadonly`
 * (“the create and edit dialogs … it is left off them”), `showOnCreate`
 * (“no create surface shows it”), `visibleWhen`, and the computed types a
 * create never asks for. Server-owned audit and ownership columns are drawn by
 * no dialog either; the suites here never ask about them.
 *
 * ⛔ Not a re-implementation of the renderer: it says nothing about order,
 * sections or widgets, and a suite that needs those reads the field groups.
 */
export type DialogMode = 'create' | 'edit';

const COMPUTED_TYPES = new Set(['formula', 'summary', 'autonumber', 'auto_number']);
const SERVER_OWNED = new Set(['id', 'created_at', 'created_by', 'updated_at', 'updated_by', 'owner_id', 'organization_id']);

/** Does `field`'s own `visibleWhen` hold for `record`? A field without one shows. */
export function fieldShows(name: string, field: AnyRec, record: AnyRec): boolean {
  if (field.visibleWhen === undefined) return true;
  const result = ExpressionEngine.evaluate<boolean>(field.visibleWhen as never, { record } as never);
  if (!result.ok) throw new Error(`${name}.visibleWhen did not evaluate on ${JSON.stringify(record)}: ${JSON.stringify(result)}`);
  return (result as AnyRec).value === true;
}

/** A person may type into `field` in a dialog at all: neither lock, not computed, not hidden. */
export function dialogOffers(name: string, field: AnyRec | undefined, mode: DialogMode): boolean {
  if (!field || field.hidden === true || SERVER_OWNED.has(name)) return false;
  if (field.readonly === true || field.uiReadonly === true) return false;
  if (COMPUTED_TYPES.has(field.type) || field.expression !== undefined) return false;
  if (mode === 'create' && field.showOnCreate === false) return false;
  return true;
}

/** The fields the dialog offers for `record` (a new record: `{}` plus defaults). */
export function dialogFields(object: AnyRec, mode: DialogMode, record: AnyRec = {}): string[] {
  return Object.entries((object.fields ?? {}) as Record<string, AnyRec>)
    .filter(([name, field]) => dialogOffers(name, field, mode) && fieldShows(name, field, record))
    .map(([name]) => name);
}

/** A new record as the create dialog opens it: every select at its `default: true` option. */
export function newRecordOf(object: AnyRec): AnyRec {
  return Object.fromEntries(
    Object.entries((object.fields ?? {}) as Record<string, AnyRec>)
      .map(([name, f]) => [name, (f.options ?? []).find((o: AnyRec) => o.default === true)?.value])
      .filter(([, value]) => value !== undefined),
  );
}

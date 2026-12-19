// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { fieldGroupsPlaceRelationship, isBodyTableRelationship } from '@objectstack/spec/data';
import stack, { type AnyRec } from './helpers/composed-stack';

/**
 * Where a child list sits is the parent's layout, not the link field's
 * (#3020).
 *
 * A quote's and a deal's lines used to be body tables because their link said
 * `relatedList: 'primary'` (#2382). The protocol retired that value after
 * 19.0.0 (objectstack#41693): a later parse refuses it, and the marketplace
 * publish door refuses an artifact that still carries it (422
 * `INVALID_ARTIFACT_PACKAGE_ENTRY`). The placement now comes from the parent's
 * `line_items` field group, which names the child; a master_detail link that
 * declares no `relatedList` becomes the body table of the group that names
 * it, on 19.0.0 as after it.
 *
 * Pinned here: no field of the app writes `'primary'` or `true`, and each
 * parent's group still names its lines, so the table is still drawn.
 */

const objects = (stack.objects ?? []) as AnyRec[];
const object = (name: string): AnyRec => {
  const found = objects.find((o) => o.name === name);
  if (!found) throw new Error(`object ${name} is not in the composed stack`);
  return found;
};

const PAIRS: Array<[parent: string, child: string, link: string]> = [
  ['crm_quote', 'crm_quote_line_item', 'crm_quote'],
  ['crm_opportunity', 'crm_opportunity_line_item', 'crm_opportunity'],
];

describe('no link field places its own list', () => {
  it('writes neither relatedList: \'primary\' nor relatedList: true on any field', () => {
    expect(objects.length).toBeGreaterThan(0);
    const writes = objects.flatMap((o) =>
      Object.entries((o.fields ?? {}) as AnyRec)
        .filter(([, f]) => (f as AnyRec).relatedList === 'primary' || (f as AnyRec).relatedList === true)
        .map(([name, f]) => `${o.name}.${name}: ${JSON.stringify((f as AnyRec).relatedList)}`),
    );
    expect(writes).toEqual([]);
  });
});

describe('each parent\'s field group still places its lines', () => {
  it.each(PAIRS)('%s names %s in its line_items group', (parent, child, link) => {
    const groups = object(parent).fieldGroups as AnyRec[];
    expect(groups.find((g) => g.key === 'line_items')).toMatchObject({ relatedList: child });

    const field = (object(child).fields as AnyRec)[link] as AnyRec;
    expect(field.type).toBe('master_detail');
    expect(field.reference).toBe(parent);
    expect(field.relatedList).toBeUndefined();
    // The platform's own judgement of the page: placed by the group, the
    // link is a body table.
    const placedByGroup = fieldGroupsPlaceRelationship(object(parent).fieldGroups as never, child, link);
    expect(placedByGroup).toBe(true);
    expect(isBodyTableRelationship(field as never, { placedByGroup })).toBe(true);
  });
});

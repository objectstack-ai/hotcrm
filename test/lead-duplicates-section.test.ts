// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { Lead } from '../src/sales/objects/lead.object';
import { fieldShows, newRecordOf } from './helpers/record-dialog';

type AnyRec = Record<string, any>;

/**
 * #2946 item 3 — the New Lead dialog drew a 「重复线索管理」 heading with no
 * field under it. Every field of the `duplicates` group waits on its own
 * `visibleWhen`, which holds on no new lead, so the group carries one too:
 * the union of its members'. Pinned both ways — hidden while every member
 * is, shown whenever any member is — so a member rule that changes alone
 * turns this red instead of hiding a field that should show.
 */
const group = ((Lead as AnyRec).fieldGroups as AnyRec[]).find((g) => g.key === 'duplicates')!;
const members = Object.entries((Lead as AnyRec).fields as Record<string, AnyRec>)
  .filter(([, f]) => f.group === 'duplicates');

const records: AnyRec[] = [
  newRecordOf(Lead as AnyRec),
  { status: 'new' },
  { disqualification_reason: 'duplicate' },
  { disqualification_reason: 'not_a_fit' },
  { duplicate_status: 'suspected' },
  { duplicate_of_type: 'crm_lead' },
  { duplicate_of_type: 'crm_contact', duplicate_of_contact: 'c1' },
  { duplicate_of_lead: 'l1' },
  { duplicate_of_type: 'erased' },
];

describe('the Duplicate Management section', () => {
  it('has members, each with its own visibility rule', () => {
    expect(members.length).toBeGreaterThan(0);
    for (const [name, f] of members) expect(f.visibleWhen, `${name} shows on every lead`).toBeDefined();
  });

  it('is hidden on a new lead', () => {
    expect(fieldShows('duplicates', group, newRecordOf(Lead as AnyRec))).toBe(false);
  });

  it.each(records.map((r) => [JSON.stringify(r), r]))('shows exactly when a member shows: %s', (_label, record) => {
    const anyMember = members.some(([name, f]) => fieldShows(name, f, record));
    expect(fieldShows('duplicates', group, record)).toBe(anyMember);
  });
});

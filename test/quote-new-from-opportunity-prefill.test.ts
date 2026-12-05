// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { Quote } from '../src/revenue/objects/quote.object';
import { Opportunity } from '../src/sales/objects/opportunity.object';

/**
 * New Quote from an opportunity's Related → Quotes (hotcrm#2598).
 *
 * The console fills that form from the quote's `crm_opportunity` lookup:
 * the deal itself (the related list's link), each field its `dependsOn`
 * names from the deal (objectstack#37246, so the account), and then the
 * lookup's `lookupAutofill` from the deal (objectstack#35050, so the
 * contact). The picker's "+ New" opportunity seeds the same `dependsOn`
 * account. The console's half ships in the pinned `@objectstack/*`; these are
 * the declarations it reads.
 */

type Rec = Record<string, any>;

describe('a quote opened from its opportunity', () => {
  const opportunity = Quote.fields.crm_opportunity as Rec;

  it('takes the account from the deal: the lookup depends on the quote account', () => {
    expect(opportunity.type).toBe('lookup');
    expect(opportunity.reference).toBe('crm_opportunity');
    expect(opportunity.dependsOn).toEqual(['crm_account']);
    const account = Opportunity.fields.crm_account as Rec;
    expect(account.reference, 'the deal answers the field the quote depends on').toBe('crm_account');
  });

  it("takes the contact from the deal's primary contact, filling only an empty Contact", () => {
    expect(opportunity.lookupAutofill).toEqual([{ target: 'crm_contact', source: 'primary_contact' }]);
    const source = Opportunity.fields.primary_contact as Rec;
    const target = Quote.fields.crm_contact as Rec;
    expect(source.type).toBe('lookup');
    expect(source.reference).toBe('crm_contact');
    expect(target.reference, 'source and target name the same object').toBe(source.reference);
  });
});

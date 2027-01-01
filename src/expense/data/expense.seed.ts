// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * Sample expense standards (hotcrm#3037; decision card hotcrm#3036, D1 a) —
 * one row per shape a standard can take: a limit per night, per day, per
 * receipt and per trip, a rule in words with no limit, and a retired row.
 *
 * **Every row says it is a sample, in its Name and in its Details.** The two
 * expense skills read these rows as the company's rules
 * (`../skills/expense-check.skill.ts`, `../skills/expense-filing.skill.ts`)
 * and quote a standard by its name, so the wording has to be in the row: a
 * note beside the data would reach neither them nor the approver.
 *
 * The amounts are round figures in no named currency, as every amount in the
 * demo is: the organization's currency applies to them.
 *
 * Expenses, reports and travel requests are NOT seeded: each names the person
 * who spent, and a seed cannot name a user (`objectstack.composition.ts`).
 *
 * `mode: 'ignore'` (insert once): the rows are a tenant's to edit, so a
 * restart writes nothing back over a changed limit.
 *
 * Seed doctrine lives in `src/sales/data/_shared.ts`; the two-language rule in
 * `src/sales/data/_locale.ts`.
 */
import { defineSeed } from '@objectstack/spec/data';
import { ExpenseStandard } from '../objects/expense_standard.object';
import { SEED_EN_LOCALES } from '../../sales/data/_locale';

export const expenseStandards = defineSeed(ExpenseStandard, {
  mode: 'ignore',
  locale: SEED_EN_LOCALES,
  externalId: 'name',
  records: [
    {
      name: 'Sample: hotel, tier-1 cities',
      category: 'lodging',
      limit_amount: 400,
      limit_per: 'night',
      applies_to: 'Everyone, in tier-1 cities',
      details: 'A sample, not company policy: replace it with your own rule. The limit is for the room with tax; breakfast on the hotel bill counts as a meal. A real rule lists which cities are tier-1.',
      is_active: true,
    },
    {
      name: 'Sample: hotel, other cities',
      category: 'lodging',
      limit_amount: 250,
      limit_per: 'night',
      applies_to: 'Everyone, in every city that is not tier-1',
      details: 'A sample, not company policy: replace it with your own rule. The limit is for the room with tax.',
      is_active: true,
    },
    {
      name: 'Sample: meals while traveling',
      category: 'meals',
      limit_amount: 100,
      limit_per: 'day',
      applies_to: 'Everyone, on each day of a business trip',
      details: 'A sample, not company policy: replace it with your own rule. The limit covers breakfast, lunch and dinner for one person. A meal with a client has its own standard.',
      is_active: true,
    },
    {
      // A rule in words: no limit, so no Per.
      name: 'Sample: second-class rail',
      category: 'travel',
      applies_to: 'Everyone, on train journeys',
      details: 'A sample, not company policy: replace it with your own rule. Second class on every train. First class needs the manager\'s agreement before the ticket is bought.',
      is_active: true,
    },
    {
      // Per has no "person" option, so the row counts per receipt and says in
      // words that its limit is for each person on it.
      name: 'Sample: client entertainment, per person',
      category: 'meals',
      limit_amount: 150,
      limit_per: 'item',
      applies_to: 'Meals with a client',
      details: 'A sample, not company policy: replace it with your own rule. The limit is for each person on the receipt, clients and colleagues alike: with four people, one receipt may reach four times the limit. The expense names the client and who attended.',
      is_active: true,
    },
    {
      name: 'Sample: local transport',
      category: 'travel',
      limit_amount: 200,
      limit_per: 'trip',
      applies_to: 'Everyone, for taxis and local transit on a business trip',
      details: 'A sample of a retired standard, not company policy. It is not active, so no check uses it; the row stays so that finance can bring it back.',
      is_active: false,
    },
  ],
});

// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P } from '@objectstack/spec';

/**
 * A record nobody owns is workable for the sales managers (hotcrm#3069 part B).
 *
 * Until hotcrm#3069 that came with Modify All; the record scope that replaced
 * it (`../profiles/_company-scope.ts`) changes only records that HAVE an owner,
 * so these rules give the edit back on the ones that have none: a lead that
 * waits in the queue, and an account, deal, quote, order, contract, task or
 * event whose owner was emptied or that an integration without a user wrote. The manager edits it,
 * takes it or gives it to a rep. Each rule ends by itself: the condition stops
 * matching when the record gets an owner, and from then on the scope decides.
 *
 * An edit share never opens delete (ADR-0111 D3): a manager deletes such a
 * record after giving it an owner, themselves included.
 *
 * ### Which managers, with several companies
 *
 * `withinRecordCompany`: a record keeps the company it was entered in when its
 * owner is emptied, and only that company's managers and those at the top unit
 * get the share. ⛔ Never drop the key: without it every company's managers
 * read and change that record. A record without a company goes to the managers
 * at the top unit alone. That is every lead that arrived without an owner (the
 * web form, an integration), which every sales rep also works through the
 * queue. With one company, or none, every sales manager gets the share.
 *
 * ### Why a rule on leads, and not queue membership
 *
 * The queue is the platform's own answer to "who works an unowned lead"
 * (#2395) and the reps' here, but it is also the pool the intake assigns new
 * leads from, so a manager in it would be handed leads. And a lead whose owner
 * a manager emptied is in no queue. The other objects have none. Which is
 * why `test/sharing-coverage.test.ts` names these rules as the one exception to
 * its "the queue answers that".
 *
 * `test/own-company-scope.test.ts` holds edit, take and the end of the reach;
 * `test/own-company-two-companies.test.ts` holds the company.
 */
export const unowned = (object: string, name: string, plural: string) => ({
  name: `${name}_unowned_manager_sharing`,
  label: `${plural} Without an Owner — Sales Manager Edit`,
  object,
  type: 'criteria' as const,
  condition: P`record.owner_id == null`,
  accessLevel: 'edit' as const,
  sharedWith: { type: 'position' as const, value: 'crm_sales_manager', withinRecordCompany: true },
});

export const UnownedSharingRules = [
  unowned('crm_lead', 'lead', 'Leads'),
  unowned('crm_account', 'account', 'Accounts'),
  unowned('crm_opportunity', 'opportunity', 'Opportunities'),
  // The sales documents, since they stopped following the account (part C).
  // The quote's is its module's: `src/revenue/sharing/quote.sharing.ts`.
  unowned('crm_sales_order', 'sales_order', 'Orders'),
  unowned('crm_contract', 'contract', 'Contracts'),
  unowned('crm_task', 'task', 'Tasks'),
  unowned('crm_event', 'event', 'Events'),
];

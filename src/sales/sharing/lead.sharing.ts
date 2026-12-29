// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P } from '@objectstack/spec';

/**
 * A lead nobody owns is workable for the sales managers (hotcrm#3069 part B).
 *
 * A web lead that arrives while nobody holds Sales Representative, and a lead
 * a rep gives back, wait in the queue without an owner. The manager reads,
 * edits, qualifies and assigns them. Until hotcrm#3069 that came with Modify
 * All; the record scope that replaced it (`../profiles/_company-scope.ts`)
 * changes only records that HAVE an owner, so this rule gives the edit back
 * on the ones that have none. It ends by itself: the condition stops matching
 * when somebody takes the lead, and from then on the scope decides.
 *
 * Why a rule and not queue membership, the platform's own answer to "who works
 * an unowned lead" (#2395) and the reps' here: the queue is also the pool the
 * intake assigns new leads from, so a manager in it would be handed leads.
 * Which is why `test/sharing-coverage.test.ts` names this rule as the one
 * exception to its "the queue answers that".
 *
 * An edit share never opens delete (ADR-0111 D3): a manager deletes such a
 * lead after giving it an owner, themselves included.
 *
 * With several companies it reaches every sales manager, as the queue reaches
 * every rep; a lead has the company of its owner, so one without an owner has
 * none. Rules by company are hotcrm#3069 part D.
 *
 * `test/own-company-scope.test.ts` holds edit, take and the end of the reach.
 */
export const LeadUnownedSharingRule = {
  name: 'lead_unowned_manager_sharing',
  label: 'Leads Without an Owner — Sales Manager Edit',
  object: 'crm_lead',
  type: 'criteria' as const,
  condition: P`record.owner_id == null`,
  accessLevel: 'edit' as const,
  sharedWith: { type: 'position' as const, value: 'crm_sales_manager' },
};

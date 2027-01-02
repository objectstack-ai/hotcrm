// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { O2C_ACCOUNT_FIGURE_FIELDS, O2C_ACCOUNT_QUOTA_OVER_UNREAD_REQUESTS } from './_o2c-figures';
import { READS_COMPANY } from './_company-scope';

/**
 * Service Director — watches the escalations and reassigns cases (#2490, ruled
 * A by the maintainer 2026-11-15; edit and transfer on `crm_case` added by
 * #2697, ruled 2026-11-19). The `crm_service_director` position distributes it
 * (`src/sales/sharing/positions.ts`).
 *
 * The position held no set, so a holder carried `crm_user` alone, which grants
 * nothing on `crm_case`: `case_director_sharing` (`src/service/sharing/
 * case.sharing.ts`) shares open critical cases to the position with read, but
 * a share widens rows inside an object grant and there was none to widen, so
 * every case list answered 403.
 *
 *   - `crm_case` — read, edit and transfer (Change Owner), ⛔ no create,
 *     delete or View All, `readScope: 'own'` as the agent set states it: the
 *     reach is the director share (critical and not closed), plus whatever
 *     another set the member holds already gives. Edit and transfer are the
 *     reassignment #2697 gives the director; with no `writeScope` and no Modify
 *     All they reach the cases the member may write (its own, and any shared
 *     with edit), not every case the director share lets them read. Not the
 *     agent set (#1779 bound it to the manager pool): that set creates cases,
 *     which a director does not.
 *   - `crm_account` — read, the record scope Own Company as `service_agent`
 *     has it (`_company-scope.ts`), so the case page shows the customer behind
 *     it: the object is private, so a plain read would open only the member's
 *     own. `crm_contact` follows the account.
 *   - `crm_invoice`, `crm_payment` — read, child rows: the account's Order to
 *     Cash figures sum them, and a set that reads a roll-up reads its source
 *     (`os lint` `security-rollup-source-unreadable`). Both are
 *     `controlled_by_parent` under the contract, which this set does not read,
 *     so the grant opens no invoice by itself (the same shape as
 *     `service_agent`).
 *   - The record panels read only: attachments, discussion and activity.
 *
 * ⛔ No create, delete or export anywhere in this set, and no edit or transfer
 * beyond `crm_case`. The `crm_user` floor every member holds is unchanged
 * (#2231: a member may still create and edit their OWN leads, accounts and
 * contacts); this set adds no other write to it.
 */
const READ_COMPANY = { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, ...READS_COMPANY } as const;
const READ = { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false } as const;

export const ServiceDirectorProfile = {
  name: 'service_director',
  label: 'Service Director',
  description:
    'Service leadership: reads the escalated cases shared to the service director, with the accounts and contacts behind them, and reassigns the cases it may edit.',
  // The Service app, as the service team's own set shows it (#2417).
  // Visibility, not access.
  tabPermissions: { crm_enterprise: 'hidden' as const, crm_marketing: 'hidden' as const, crm_o2c: 'hidden' as const },
  // No `crm_expense` or `crm_expense_request` row: the set is read only, and
  // its holders record their own expenses and travel requests through
  // `crm_user`, as every member does (hotcrm#2556, hotcrm#2578).
  objects: {
    crm_case:     { ...READ, allowEdit: true, allowTransfer: true, readScope: 'own' as const },
    crm_account:  READ_COMPANY,
    crm_contact:  READ,
    crm_invoice:  READ,
    // The invoice's lines per tax rate (hotcrm#3057) follow the invoice.
    crm_invoice_line: READ,
    crm_payment:  READ,
    // The account's billing info (hotcrm#3052).
    crm_billing_info: READ,
    sys_attachment: READ,
    sys_comment:    READ,
    sys_activity:   READ,
  },
  fields: {
    // The account's Order to Cash figures (#2416); this set reads no
    // contracts, so the contract's are not authored here.
    ...O2C_ACCOUNT_FIGURE_FIELDS,
    // The account's Requested over invoice requests this set does not read (hotcrm#3060).
    ...O2C_ACCOUNT_QUOTA_OVER_UNREAD_REQUESTS,
    'crm_case.is_sla_violated':       { readable: true, editable: false },
    'crm_case.resolution_time_hours': { readable: true, editable: false },
    'crm_case.internal_notes':        { readable: true, editable: false },
    'crm_account.health_score':       { readable: true, editable: false },
    // Customer Since is a sales manager's or an administrator's to correct
    // (hotcrm#3281): without this row `crm_user` opens it on the holder's own accounts.
    'crm_account.customer_since': { readable: true, editable: false },
  },
};

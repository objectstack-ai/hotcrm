// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The change order (`crm_contract_change`, hotcrm#2809, Contracts 5 of #3084).
 * `controlled_by_parent` under the contract: who reads the contract reads its
 * change orders. Who may make one, upload its agreement or void it is not a
 * grant: it is `contract_change_open` / `contract_change_progress`
 * (`../objects/contract_change.hook.ts`) — the contract's owner, a sales
 * manager or an administrator — and the approval decides the rest.
 *
 *   - {@link CONTRACT_CHANGE_REQUESTER} — sales (rep, manager): create,
 *     read and edit (edit is the agreement's upload
 *     and Void). ⛔ No delete: every change order stays on record, and an
 *     applied one is a version of its contract.
 *   - {@link CONTRACT_CHANGE_READ} — read, with the contract: the sales directors who
 *     approve the second level, and finance (Accounts Receivable is told
 *     when a change applies, and opens it).
 *   - The administrator's set grants every right, as on every object it
 *     names; the change order's API (`enable.apiMethods`) offers no delete.
 */
export const CONTRACT_CHANGE_REQUESTER = { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: false, viewAllRecords: false, modifyAllRecords: false } as const;
export const CONTRACT_CHANGE_READ = { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false } as const;

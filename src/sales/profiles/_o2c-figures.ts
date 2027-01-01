// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The Order to Cash figures on the contract and the account (#2416), as field
 * rows: every set that reads the contract or the account reads them, and none
 * edits them — they are computed (`src/o2c/extensions/`).
 *
 * The 2026-11-05 ruling on #2315 puts their access in the app package's sets
 * (reps read, finance reads; ⛔ no `readable: false` rows): a tenant that does
 * not use the module disables the package, and the fields are then served to
 * nobody (objectstack#30304, 18.4.0). Ruling C on hotcrm#2557 (comment
 * 6999611419) overrides the "no `readable: false` rows" wording for the
 * account's three: `crm_user`, the default set every member holds, hides
 * them, so the account's totals take a business role.
 *
 * Authored, not left silent, so each persona set says the figures are its to
 * read — and since ruling C an account row here is what opens the account's
 * totals (a field the default set names `readable: false` is read only by a
 * set that votes for it). Since protocol 19 View All and Modify All cast no
 * field vote, so every set that reads the totals carries the account rows,
 * `sales_manager`, `finance_controller`, `project_manager`, `system_admin`
 * and `tenant_admin` included (hotcrm#2820, ruling 1 A, comment 7239879200);
 * until 19 those five read them through View All or Modify All on the
 * account and `sales_manager` named the contract's alone. `marketing_user` and
 * `service_agent` read no contracts, so they name the account's alone (an FLS
 * row on an object the set cannot read is an orphan,
 * `test/authorization-coverage.test.ts`). `project_member` names neither:
 * the 2026-11-15 ruling (hotcrm#2481) hides the account's totals from
 * consultants with `readable: false` rows of its own.
 */
const READ = { readable: true } as const;

// Unpaid and Uninvoiced replace the Receivable Balance (the 2026-11-26
// ruling, hotcrm#2806): each set reads the two exactly where it read the
// balance, so nobody gains or loses a figure's audience. The account's four
// `*_on_orders` / `*_on_contracts` are the hidden halves its two figures are
// summed from (`src/o2c/extensions/contract-account.extension.ts`), held to
// the same audience so an API read cannot rebuild a figure a set does not see.
export const O2C_CONTRACT_FIGURE_FIELDS = {
  'crm_contract.planned_amount':     READ,
  'crm_contract.invoiced_amount':    READ,
  'crm_contract.received_amount':    READ,
  'crm_contract.unpaid_amount':      READ,
  'crm_contract.uninvoiced_amount':  READ,
  // Their overage, shown beside each when it is below 0 (hotcrm#3053): the
  // same audience as the figure it is read from.
  'crm_contract.over_received_amount': READ,
  'crm_contract.over_invoiced_amount': READ,
  // The invoice quota (hotcrm#3055): Requested and Available to Request, the
  // same audience as Uninvoiced, which Available to Request is read from.
  'crm_contract.requested_amount':     READ,
  'crm_contract.available_to_request': READ,
};

// Each half sums orders or contracts, which a set reading the account's
// totals may not read (`service_director`, `service_agent`,
// `marketing_user`): the totals are what it reads, never the rows, as for
// invoices and payments (Irene, 2026-11-17 05:08Z 「保持现在的范围」).
const HALF = {
  ...READ,
  rollupSourceUnreadableReason: 'The account\'s Unpaid and Uninvoiced are summed from these halves; a set that reads the totals reads them whether or not it reads the orders and contracts (hotcrm#2806).',
} as const;

export const O2C_ACCOUNT_FIGURE_FIELDS = {
  'crm_account.invoiced_amount':         READ,
  'crm_account.received_amount':         READ,
  'crm_account.unpaid_amount':           READ,
  'crm_account.uninvoiced_amount':       READ,
  // Their overage (hotcrm#3053), read from the two figures: the same audience.
  'crm_account.over_received_amount':    READ,
  'crm_account.over_invoiced_amount':    READ,
  // The account's invoice quota (hotcrm#3060), read from Uninvoiced: the same
  // audience, as on the contract. A set that reads the totals and not the
  // invoice requests carries `O2C_ACCOUNT_QUOTA_OVER_UNREAD_REQUESTS` below.
  'crm_account.requested_amount':        READ,
  'crm_account.available_to_request':    READ,
  'crm_account.unpaid_on_orders':        HALF,
  'crm_account.unpaid_on_contracts':     HALF,
  'crm_account.uninvoiced_on_orders':    HALF,
  'crm_account.uninvoiced_on_contracts': HALF,
};

/**
 * The account's invoice quota for a set that reads the account's totals and
 * not its invoice requests (`service_director`, `project_manager`, and the
 * two sets of {@link o2cAccountFiguresOverUnreadRows}): Requested sums the
 * requests in flight, which only sales and finance read. The audience is
 * Uninvoiced's, which Available to Request is read from (hotcrm#3060), so the
 * reason is said once here for `os lint`'s `security-rollup-source-unreadable`.
 */
const QUOTA_REASON = 'The account\'s Requested sums its invoice requests in flight, which only sales and finance read; it is read wherever the account\'s Uninvoiced is, which Available to Request is read from (hotcrm#3060).';
export const O2C_ACCOUNT_QUOTA_OVER_UNREAD_REQUESTS = {
  'crm_account.requested_amount':     { ...READ, rollupSourceUnreadableReason: QUOTA_REASON },
  'crm_account.available_to_request': { ...READ, rollupSourceUnreadableReason: QUOTA_REASON },
} as const;

/**
 * The account's figures for a set that reads them over invoice and payment
 * rows it may not read. Since hotcrm#2557 those rows hang off the account, and
 * Irene ruled 2026-11-17 05:08Z 「保持现在的范围」: service and marketing read
 * the account's totals only. `os lint` reports a roll-up over an unreadable
 * child as `security-rollup-source-unreadable`; each row here is the same
 * `readable: true` row as above plus the reason the lint quotes in its place
 * (`rollupSourceUnreadableReason`, @objectstack 18.6.0). The runtime does not
 * read the reason, so the field merge is what the plain rows give.
 */
export const o2cAccountFiguresOverUnreadRows = (reason: string) =>
  Object.fromEntries(
    Object.entries({ ...O2C_ACCOUNT_FIGURE_FIELDS, ...O2C_ACCOUNT_QUOTA_OVER_UNREAD_REQUESTS }).map(([field, row]) => [field, 'rollupSourceUnreadableReason' in row ? row : { ...READ, rollupSourceUnreadableReason: reason }]),
  );

/** Both, for the sets that read the contract and the account (see above for the others). */
export const O2C_FIGURE_FIELDS = { ...O2C_CONTRACT_FIGURE_FIELDS, ...O2C_ACCOUNT_FIGURE_FIELDS };

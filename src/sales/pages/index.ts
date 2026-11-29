// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * Sales (the app package) pages barrel.
 *
 * The doctrine for this metadata type is written once, in
 * `src/sales/pages/index.ts`; this file is the sales package's half of
 * the same file-by-file registration.
 */

// The lead, the account and the opportunity have no authored record page:
// each draws the platform's default page as is. The opportunity's two approval
// banners were dropped by maintainer ruling (#2686), and the lead's two
// duplicate banners with its page (#2740): the duplicate verdict is on the
// lead's Duplicate Management section, which opens expanded, and Convert Lead
// still warns on a suspected duplicate and refuses a confirmed one.
// The contract opens on the default page too (#2740): its print page (#2317)
// is never the page an object falls back to (objectstack PR #35461), so it is
// the one page left here.
export { ContractPrintPage } from './contract_print.page';

// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * Revenue flow barrel — the flows whose start node names `crm_quote`. See
 * `src/sales/flows/index.ts` for why the registration order is assembled in
 * `objectstack.composition.ts` rather than here.
 */
export { PriceBookAddProductsFlow } from './price-book-add-products.flow';
export { QuoteGenerationFlow } from './quote-generation.flow';
export { QuoteExpirationFlow } from './quote-expiration.flow';
export { QuoteDiscountApprovalFlow } from './quote-discount-approval.flow';
export { QuoteAcceptedContractDraftFlow } from './quote-accepted-contract-draft.flow';
export { QuoteAcceptedOrderFlow } from './quote-accepted-order.flow';
export { WonNetAmountBackfillFlow } from './won-net-amount-backfill.flow';
export { OpportunityApprovedAdvanceFlow } from './opportunity-approved-advance.flow';
export { QuotePrintStatusSyncFlow } from './quote-print-status-sync.flow';

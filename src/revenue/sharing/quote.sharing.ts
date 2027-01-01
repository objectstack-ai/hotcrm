// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { unowned } from '../../sales/sharing/unowned.sharing';

/**
 * A quote nobody owns is workable for the sales managers of its company, as
 * every other sales record (hotcrm#3069 part C). The note is in
 * `src/sales/sharing/unowned.sharing.ts`.
 */
export const QuoteUnownedSharingRule = unowned('crm_quote', 'quote', 'Quotes');

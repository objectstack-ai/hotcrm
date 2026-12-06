// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The Simplified Chinese twin of {@link salesOrderQuoteLinks} (hotcrm#2668):
 * the same link, between the Chinese story's order and quote, both named by
 * their Chinese seed identities. How a twin is built: `src/sales/data/_locale.ts`.
 */
import { salesOrderQuoteLinks } from './sales-order-quote.seed';
import { zhQuoteName } from './revenue.zh-CN.seed';
import { zhCNTwin } from '../../sales/data/_locale';
import { zhOrderName } from '../../sales/data/sales_order.zh-CN.seed';

export const salesOrderQuoteLinksZhCN = zhCNTwin(salesOrderQuoteLinks, {
  refs: { name: zhOrderName, crm_quote: zhQuoteName },
});

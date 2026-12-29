// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P } from '@objectstack/spec';

/**
 * The seller, as the header of a printed document names it (hotcrm#3066): the
 * company's legal name, and its tax number on a line of its own. One definition
 * for the quote and the contract, whose `seller_name` and `seller_tax_id` are
 * `sellerPrintFields` (`../objects/_seller-company.ts`).
 *
 * A company without a tax number prints no tax line, and a reader who may read
 * neither the company nor the organization gets no name: a block is left out
 * rather than printed empty.
 *
 * `prefix` starts the block ids, which stay unique across the app.
 */
export const sellerHeaderLines = (prefix: string) => [
  {
    type: 'element:text',
    id: `${prefix}_seller`,
    visibleWhen: P`has(record.seller_name) && !isBlank(record.seller_name)`,
    properties: { content: '${record.seller_name}' },
  },
  {
    // `element:text` content takes an inline locale map (#5728); no translation
    // bundle key reaches it, so the four locales the app ships are written here.
    type: 'element:text',
    id: `${prefix}_seller_tax`,
    visibleWhen: P`has(record.seller_tax_id) && !isBlank(record.seller_tax_id)`,
    properties: {
      variant: 'caption',
      content: {
        en: 'Tax Number: ${record.seller_tax_id}',
        'zh-CN': '税号：${record.seller_tax_id}',
        'ja-JP': '税務番号：${record.seller_tax_id}',
        'es-ES': 'Número fiscal: ${record.seller_tax_id}',
      },
    },
  },
];

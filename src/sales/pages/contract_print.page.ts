// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Page } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';
import { sellerHeaderLines } from './_seller-lines';

/**
 * Contract Print Page — the contract as a document (REQ-0008 phase 2, #2317).
 *
 * A print page is an ordinary record page with a `print` declaration
 * (objectstack#8346, ruling 「8346 B′」), built the way `quote_print_page`
 * (`src/revenue/pages/quote_print.page.ts`) is. Two consumers read it:
 *
 *  - the console draws it at the record's named-page route and its own Print
 *    button prints it through the browser;
 *  - `@objectstack/service-print` renders it in headless Chromium, AS the user
 *    who clicks Print Contract (`print_contract`,
 *    `../actions/contract.actions.ts`), and the browser downloads the PDF;
 *    nothing is filed on the contract (since 19.0.0-next.4).
 *
 * ⚠️ NOT the contract's default record page, and it must not become one: a
 * contract opens on the platform's default record page, which the console
 * draws because a print page is never the record page an object falls back
 * to (objectstack PR #35461, since 19.0.0-next.2). Until that release an
 * empty record page was declared the default only to keep this page from
 * opening as every contract's working page; it went with #2740. The door
 * prints this page by name, at its named-page route. A print page holds only
 * the printable blocks (`PRINTABLE_PAGE_COMPONENT_TYPES`; `os validate`
 * refuses any other).
 *
 * Every block is printable. The `header` region repeats on every sheet, and
 * each sheet carries its page number.
 */
/** One party's signature line, in each locale the app ships (see the signature block below). */
const SIGNATURE_LINE = {
  en: 'Signature: ____________________    Name: ____________________    Date: ______________',
  'zh-CN': '签字：____________________    姓名：____________________    日期：______________',
  'ja-JP': '署名：____________________    氏名：____________________    日付：______________',
  'es-ES': 'Firma: ____________________    Nombre: ____________________    Fecha: ______________',
};

export const ContractPrintPage: Page = {
  name: 'contract_print_page',
  label: 'Contract Document',
  description: 'The contract as a printable document: parties, term, value, billing, terms and signatures.',

  type: 'record',
  object: 'crm_contract',
  kind: 'full',

  print: {
    paperSize: 'A4',
    orientation: 'portrait',
    margins: { top: 18, bottom: 18, left: 15, right: 15 },
    repeatHeader: true,
    pageNumbers: true,
    avoidBreakInside: true,
  },

  regions: [
    {
      // The company that sells: its legal name and tax number, as on the
      // quote's document (hotcrm#3066).
      name: 'header',
      components: [
        ...sellerHeaderLines('contract_print'),
        { type: 'element:divider', id: 'contract_print_rule' },
      ],
    },
    {
      name: 'main',
      components: [
        {
          // The parties, enumerated on purpose (AGENTS.md Metadata semantics,
          // rung 3 of the layout ladder; rule 11). This block is what the
          // CUSTOMER reads, and `{ group: 'parties' }` would print
          // `crm_opportunity`, the internal deal the contract came from, with
          // it; `{ group: 'basic' }` would print the `description` and the
          // external DMS link. The seller is the header's lines and the
          // contract's owner, the person who answers for it. The section key is
          // `parties` so its label is the one the packs carry for the group.
          type: 'record:details',
          id: 'contract_print_parties',
          properties: {
            sections: [
              {
                name: 'parties',
                label: 'Parties',
                columns: 2,
                fields: ['name', 'contract_number', 'contract_type', 'crm_account', 'crm_contact', 'owner_id'],
              },
            ],
          },
        },
        {
          // The term prints whole: every member of `terms` is something the
          // customer signs, so the group reference is enough (rung 2).
          //
          // Term and value are one block each, not one block of two:
          // `avoidBreakInside` keeps a block on one page, so a single tall block left most of
          // page 1 blank and pushed the signatures onto a page of their own
          // (measured: three pages, now two).
          type: 'record:details',
          id: 'contract_print_terms',
          properties: { sections: [{ group: 'terms' }] },
        },
        {
          // Per-field enumeration, on purpose, as in the first block (rung 3;
          // rule 11): what the customer pays, when, on what terms and where the
          // bill goes. `{ group: 'value' }` printed the seller's own collection
          // figures beside them (#3115): the Order to Cash module adds its
          // roll-ups to that group (`src/o2c/extensions/`), planned, invoiced,
          // received and what is left. A field added to the group is not
          // printed until it is named here.
          //
          // Not printed when the contract carries no value to agree on
          // (#3123): 0 on an Other contract is "no amount" (an NDA), and the
          // block would print 0.00 and the list's default payment term, which
          // nobody chose. A framework agreement with 0 has no ceiling, and
          // prints the next block instead.
          type: 'record:details',
          id: 'contract_print_value',
          visibleWhen: P`!has(record.contract_form) || !(record.contract_form in ["other", "framework"])
            || (has(record.contract_value) && record.contract_value != null && double(record.contract_value) > 0.0)`,
          properties: {
            sections: [
              {
                name: 'value',
                label: 'Contract Value',
                icon: 'dollar-sign',
                columns: 2,
                fields: ['contract_value', 'billing_frequency', 'payment_terms', 'billing_address'],
              },
            ],
          },
        },
        {
          // A framework agreement without a ceiling (value 0, #3089): the same
          // block without the value, since 0.00 would read as an agreed amount
          // (#3123). How it bills and when it is paid are agreed all the same.
          // It is a block of its own because a condition belongs to a block,
          // not to one field of a section.
          //
          // Its heading cannot be the `value` section's, which names the line
          // that is left out, so the section has no `name` and its label is an
          // inline locale map, as in the signature block below.
          type: 'record:details',
          id: 'contract_print_billing',
          visibleWhen: P`has(record.contract_form) && record.contract_form == "framework"
            && !(has(record.contract_value) && record.contract_value != null && double(record.contract_value) > 0.0)`,
          properties: {
            sections: [
              {
                label: { en: 'Billing', 'zh-CN': '计费', 'ja-JP': '請求', 'es-ES': 'Facturación' },
                icon: 'dollar-sign',
                columns: 2,
                fields: ['billing_frequency', 'payment_terms', 'billing_address'],
              },
            ],
          },
        },
        // The `renewal` group is not printed at all. Renewal Notice (Days) is
        // the owner's reminder (#3115), and Auto Renewal opens a renewal deal
        // for the seller while the contract still becomes Expired at its end
        // date: a ticked box would promise the customer a renewal that does
        // not happen (#3123). Agreed renewal terms go in Special Terms.
        {
          // The signature block: a line each for the customer and for the
          // seller, left blank for ink. What comes back signed is filed as the
          // contract's Signed Copy (`signed_copy`), which Activated requires.
          //
          // `element:text` prints its `content` as plain text (measured on
          // 18.3.0: Markdown is not rendered on the printed sheet, a table's
          // pipes print as typed), so each line is its own block. Its content
          // and the card's title take an inline locale map (#5728) — no
          // translation bundle key reaches `element:text` — so the four
          // locales the app ships are written here.
          type: 'page:card',
          id: 'contract_print_signatures',
          properties: {
            title: { en: 'Signatures', 'zh-CN': '签署', 'ja-JP': '署名', 'es-ES': 'Firmas' },
            children: [
              {
                type: 'element:text',
                id: 'contract_print_sign_customer',
                properties: {
                  variant: 'h4',
                  content: { en: 'For the customer', 'zh-CN': '客户方', 'ja-JP': 'お客様', 'es-ES': 'Por el cliente' },
                },
              },
              {
                type: 'element:text',
                id: 'contract_print_sign_customer_line',
                properties: { content: SIGNATURE_LINE },
              },
              {
                type: 'element:text',
                id: 'contract_print_sign_seller',
                properties: {
                  variant: 'h4',
                  content: { en: 'For the seller', 'zh-CN': '卖方', 'ja-JP': '売主', 'es-ES': 'Por la empresa vendedora' },
                },
              },
              {
                // The company that signs (hotcrm#3066), as in the header.
                type: 'element:text',
                id: 'contract_print_sign_seller_name',
                visibleWhen: P`has(record.seller_name) && !isBlank(record.seller_name)`,
                properties: { content: '${record.seller_name}' },
              },
              {
                type: 'element:text',
                id: 'contract_print_sign_seller_line',
                properties: { content: SIGNATURE_LINE },
              },
            ],
          },
        },
      ],
    },
  ],
};

// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import artifact from '../objectstack.config';
import { PrintQuoteAction } from '../src/revenue/actions/quote.actions';
import { Quote } from '../src/revenue/objects/quote.object';

type PageLike = { name?: string; type?: string; object?: string; isDefault?: boolean; apps?: unknown; print?: unknown };

// The composed artifact keeps each package's pages on its own manifest; only
// the revenue package declares quote pages, so package order cannot reorder them.
const pages = ((artifact as { packages?: { manifest?: { pages?: PageLike[] } }[] }).packages ?? [])
  .flatMap((pkg) => pkg.manifest?.pages ?? []);
const quotePages = pages.filter((p) => p.type === 'record' && p.object === 'crm_quote');

/**
 * A quote opens on its working page, not on its print page (#2312, option B).
 *
 * Measured on 18.2.0: with the print page the quote's only record page,
 * `/crm_quote/record/ID` drew the printable blocks — no status path, no tabs —
 * because the console's fallback was the first record page. An empty page
 * declared the default held that off until objectstack PR #35461 (merge
 * `5bd72570d2`, in 19.0.0-next.2) stopped a print page being the page an
 * object falls back to; #2740 then deleted it, and the quote opens on the
 * platform's default page.
 *
 * Which page a record opens on is the platform's rule, and the platform pins
 * this exact case: `usePageAssignment.printPage-35250.test.tsx` resolves an
 * object whose only page is a print page to null, so the record route draws
 * the derived default. This repo does not re-model that pick (AGENTS.md
 * Scope rules 2–3). The same test's controls show the two ways a print page
 * still opens as the record page — declared `isDefault`, or scoped by `apps`
 * to the app the record opens in — so what HotCRM pins is its own metadata:
 * the print page is the quote's only record page, it declares `print`, and it
 * declares neither of those two.
 */
describe('the quote record page (#2312, #2740)', () => {
  it('authors one record page, the print page', () => {
    expect(quotePages.map((p) => p.name)).toEqual(['quote_print_page']);
  });

  it('keeps the print page a print page: it declares print, is no default, is scoped to no app, and the door opens it by name', () => {
    const page = quotePages.find((p) => p.name === 'quote_print_page')!;
    expect(page.print).toBeTypeOf('object');
    expect(page.print).not.toBeNull();
    expect(page.isDefault).not.toBe(true);
    expect(page.apps).toBeUndefined();
    expect(PrintQuoteAction.bodyExtra).toMatchObject({ object: 'crm_quote', page: 'quote_print_page' });
  });
});

type BlockLike = { id?: string; type?: string; properties?: { sections?: unknown; columns?: unknown } };

/**
 * The print page prints pricing and terms one block per group (#2553). The
 * page declares `print.avoidBreakInside`, which keeps a block whole on one
 * sheet, so one block carrying both groups moved whole to sheet 2 behind a
 * short quote and left sheet 1 a third blank.
 */
describe('the quote print page (#2553)', () => {
  const page = quotePages.find((p) => p.name === 'quote_print_page') as PageLike & {
    print?: { avoidBreakInside?: boolean };
    regions?: { name?: string; components?: BlockLike[] }[];
  };
  const main = page.regions?.find((r) => r.name === 'main')?.components ?? [];

  it('prints the customer, the lines, then pricing and terms as separate blocks', () => {
    expect(page.print?.avoidBreakInside).toBe(true);
    expect(main.map((c) => c.id)).toEqual(['quote_print_customer', 'quote_print_lines', 'quote_print_pricing', 'quote_print_terms']);
    expect(main.slice(2).map((c) => [c.type, c.properties?.sections])).toEqual([
      [
        'record:details',
        [
          {
            name: 'pricing',
            label: 'Pricing',
            icon: 'dollar-sign',
            columns: 2,
            // What the customer reads (#3096). The discount approval, the
            // price book and the line discount roll-up are the seller's own.
            fields: ['subtotal', 'discount', 'discount_amount', 'tax', 'shipping_handling', 'total_price'],
          },
        ],
      ],
      ['record:details', [{ group: 'terms' }]],
    ]);
  });

  // The other two blocks' fields, and the members the `terms` group reference
  // prints: a field added to that group goes to the customer, so it is decided here.
  it('prints these fields to the customer, and no others (#3096)', () => {
    const [customer, lines] = main;
    expect((customer!.properties!.sections as { fields: string[] }[]).flatMap((s) => s.fields)).toEqual([
      'quote_number', 'name', 'crm_account', 'crm_contact', 'owner_id',
    ]);
    // A bare name: an authored `label` or `type` keeps the heading in English
    // in every language.
    expect(lines!.properties!.columns).toEqual(
      ['crm_product', 'quantity', 'unit_price', 'discount', 'total_price'].map((name) => ({ name })),
    );
    expect(Object.entries(Quote.fields).filter(([, f]) => f.group === 'terms').map(([name]) => name)).toEqual([
      'quote_date', 'expiration_date', 'payment_terms', 'shipping_terms',
    ]);
  });
});

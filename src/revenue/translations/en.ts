// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { TranslationData } from '@objectstack/spec/system';
import { QUOTE_DISCOUNT_APPROVAL_PERCENT } from '../../sales/objects/_thresholds';

/**
 * English (en) — the revenue module's own translations: every row whose
 * target this package registers. Why they live here and not in the app
 * package's pack: `./index.ts`.
 */
export const en: TranslationData = {
  objects: {
    // The order's Source Quote, added by this package through
    // `objectExtensions` (hotcrm#2558).
    crm_sales_order: {
      fields: {
        crm_quote: { label: 'Source Quote' },
      },
    },
    // The opportunity's Pre-Discount Amount, added by this package through
    // `objectExtensions` (hotcrm#2952).
    crm_opportunity: {
      fields: {
        pre_discount_amount: { label: 'Pre-Discount Amount', help: 'The sum of this opportunity\'s product line totals, before the discount its quote takes off the whole. A quote\'s line items and Subtotal stay on the quote: they are not copied back to this opportunity. Accepting a quote sets Amount to the quote\'s Subtotal less its Discount Amount. What a quote is above this opportunity\'s approved amount is approved on the quote.' },
      },
    },
    crm_product: {
      label: 'Product',
      pluralLabel: 'Products',
      fields: {
        product_code: { label: 'Product Code' },
        name: { label: 'Product Name' },
        description: { label: 'Description' },
        category: {
          label: 'Category',
          options: {
            software: 'Software', hardware: 'Hardware', service: 'Service',
            subscription: 'Subscription', support: 'Support',
          },
        },
        family: {
          label: 'Product Family',
          options: {
            enterprise: 'Enterprise Solutions', smb: 'SMB Solutions',
            services: 'Professional Services', cloud: 'Cloud Services',
          },
        },
        list_price: { label: 'List Price' },
        cost: { label: 'Cost' },
        sku: { label: 'SKU' },
        is_active: { label: 'Active' },
        product_manager: { label: 'Product Manager' },
        image: { label: 'Product Image' },
        datasheet: { label: 'Datasheet' },
      },
      _views: {
        all_products: { label: 'All Products' },
        product_catalog: { label: 'Product Catalog' },
      },
      _sections: {
        basic: { label: 'Product Information' },
        pricing: { label: 'Pricing' },
        metadata: { label: 'Resources' },
      },
    },
    crm_price_book: {
      label: 'Price Book',
      pluralLabel: 'Price Books',
      description: 'A named list of product prices: the standard list, a partner or regional tier, or a promotion',
      fields: {
        owner_id: { label: 'Price Book Owner' },
        name: { label: 'Price Book Name' },
        description: { label: 'Description' },
        is_active: { label: 'Active' },
        is_standard: { label: 'Standard' },
        valid_from: { label: 'Valid From' },
        valid_to: { label: 'Valid To' },
      },
      _sections: {
        basic: { label: 'Price Book Information' },
        validity: { label: 'Validity' },
      },
      _views: {
        all_price_books: { label: 'All Price Books' },
      },
      _actions: {
        add_price_book_products: { label: 'Add Products' },
      },
    },
    crm_price_book_entry: {
      label: 'Price Book Entry',
      pluralLabel: 'Price Book Entries',
      description: "One product's price in one price book",
      fields: {
        entry_number: { label: 'Entry Number' },
        crm_price_book: { label: 'Price Book' },
        crm_product: { label: 'Product' },
        list_price: { label: 'List Price' },
        is_active: { label: 'Active' },
      },
      _sections: {
        basic: { label: 'Entry Information' },
      },
    },
    crm_quote: {
      label: 'Quote',
      pluralLabel: 'Quotes',
      _validations: {
        seller_is_company: { message: 'Seller Company must be a business unit of kind Company.' },
        seller_is_company_check: { message: 'Seller Company must be a business unit of kind Company.' },
      },
      fields: {
        quote_number: { label: 'Quote Number' },
        name: { label: 'Quote Name' },
        crm_account: { label: 'Account' },
        crm_contact: {
          label: 'Contact',
          help: 'Required on the save that moves the quote to Presented or Accepted — the order takes its contact from here, and a contract drafted from the order its Primary Contact.',
        },
        crm_opportunity: { label: 'Opportunity' },
        owner_id: { label: 'Quote Owner' },
        status: {
          label: 'Status',
          options: {
            draft: 'Draft', in_review: 'In Review', presented: 'Presented',
            accepted: 'Accepted', rejected: 'Rejected', expired: 'Expired',
          },
        },
        // The countersigned copy (#2317).
        signed_copy: {
          label: 'Signed Copy',
          help: 'The quote as the customer signed it. Required to accept the quote.',
        },
        quote_date: { label: 'Quote Date' },
        expiration_date: { label: 'Expiration Date' },
        crm_price_book: { label: 'Price Book', help: "This quote's line items take their List Price from this price book. Left empty on a new quote, it is the standard price book." },
        subtotal: { label: 'Subtotal' },
        discount: { label: 'Discount %' },
        discount_amount: { label: 'Discount Amount' },
        // Discount approval (#2751).
        max_line_discount: { label: 'Highest Line Discount %', help: "The deepest discount on any of this quote's line items." },
        line_items_total: { label: 'Line Items Total', help: 'The sum of this quote\'s line totals, before the quote\'s own discount, tax and shipping.' },
        discount_approval_status: {
          label: 'Discount Approval',
          options: { not_required: 'Not Required', pending: 'Pending', approved: 'Approved', rejected: 'Rejected' },
        },
        approved_discount: { label: 'Approved Discount %', help: 'The deepest discount against the list price that the last approval approved. A deeper one needs a new approval.' },
        approval_reason: {
          label: 'Approval Reason',
          help: 'Why the quote needs approval. Written when it is submitted for review; empty when it needs none.',
          options: { discount_over: 'Discount over 30%', discount_unknown: 'No standard price, the discount cannot be judged', over_approved_amount: "Subtotal above the opportunity's approved amount" },
        },
        approval_amount: { label: 'Approval Amount', help: 'The subtotal the quote was submitted for approval at. Empty when it needed no approval.' },
        approval_discount: { label: 'Effective Discount %', help: "The deepest discount of any line against its list price, taking the line's and the quote's discount, when the quote was submitted. Empty when a line has no list price or the quote has no lines." },
        opportunity_approved_amount: { label: 'Opportunity Approved Amount', help: "The opportunity's approved amount when the quote was submitted: 0 when the opportunity was not approved." },
        approved_subtotal: { label: 'Approved Subtotal', help: 'The subtotal the last approval approved. A higher subtotal needs a new approval.' },
        print_status: {
          label: 'Print Status',
          help: 'Whether Print Quote is offered on this quote. A quote whose opportunity needs its Large Deal Approval, or that needs a quote approval it does not have, is printed once that approval is granted.',
          options: { printable: 'Can be printed', opportunity_unapproved: 'The opportunity this quote belongs to must be approved before the quote can be printed.', quote_unapproved: 'This quote must be approved before it can be printed.' },
        },
        opportunity_needs_approval: { label: 'Opportunity Awaiting Approval', help: "Yes while the quote's opportunity needs its Large Deal Approval and does not have it yet." },
        submitted_by: { label: 'Submitted By', help: 'Who submitted the quote for approval.' },
        tax: { label: 'Tax' },
        shipping_handling: { label: 'Shipping & Handling' },
        total_price: { label: 'Total Price' },
        payment_terms: { label: 'Payment Terms' },
        shipping_terms: { label: 'Shipping Terms' },
        billing_address: { label: 'Billing Address' },
        shipping_address: { label: 'Shipping Address' },
        description: { label: 'Description' },
        internal_notes: { label: 'Internal Notes' },
        seller_company: { label: 'Seller Company', help: 'The company that sells and is named as the seller. Filled with the company this record belongs to, or with the seller of the document it is made from. It does not change who can see or edit the record.' },
        seller_signed_name: { label: 'Seller Name as Signed', help: "The seller's legal name when the document was signed. It does not change afterwards." },
        seller_signed_tax_id: { label: 'Seller Tax Number as Signed', help: "The seller's tax number when the document was signed. It does not change afterwards." },
        seller_name: { label: 'Seller', help: 'The seller the printed document names.' },
        seller_tax_id: { label: 'Seller Tax Number', help: 'The tax number of the seller the printed document names.' },
      },
      _views: {
        all_quotes: { label: 'All Quotes' },
        quote_pipeline: { label: 'Quote Pipeline' },
        quote_calendar: { label: 'Quote Calendar' },
        seller_not_owning_company: { label: 'Seller Is Not the Owning Company' },
      },
      _sections: {
        basic: { label: 'Quote Information' },
        line_items: { label: 'Quote Line Items' },
        pricing: { label: 'Pricing' },
        terms: { label: 'Terms & Validity' },
        address: { label: 'Addresses' },
        system: { label: 'System' },
        // The print page's section (`quote_print.page.ts`).
        quote: { label: 'Quote' },
      },
      _actions: {
        submit_quote_for_review: { label: 'Submit for Review', successMessage: `Quote {{ record.name }} submitted for review. A discount above ${QUOTE_DISCOUNT_APPROVAL_PERCENT}% against the list price, a discount that cannot be judged, or a subtotal above the opportunity's approved amount goes to a sales manager for approval; otherwise nobody else reviews the quote, so click Mark Presented when you send it.` },
        mark_quote_presented: { label: 'Mark Presented', successMessage: 'Quote {{ record.name }} marked as presented.' },
        accept_quote: {
          label: 'Accept',
          confirmText:
            'Accept this quote? It cannot be undone: its opportunity is closed as won and an order is created. Upload the customer\'s signed copy to Signed Copy first. A quote that needs approval must be approved first (Discount Approval: Approved). On a large deal, the opportunity must have passed its Large Deal Approval (Approval Status: Approved). Another approval still pending or rejected on the opportunity also blocks Accept.',
          successMessage: 'Quote {{ record.name }} accepted. Its order has been created: find it under Orders on this quote.',
        },
        reject_quote: { label: 'Reject', successMessage: 'Quote {{ record.name }} rejected. Revise it to make a new offer.' },
        revise_quote: { label: 'Revise', successMessage: 'Quote {{ record.name }} is back at Draft.' },
        // Print Quote (#2312).
        print_quote: { label: 'Print Quote', successMessage: 'Quote PDF downloaded.' },
      },
    },
    crm_opportunity_line_item: {
      label: 'Opportunity Line Item',
      pluralLabel: 'Opportunity Line Items',
      description: 'Per-product pricing lines under an opportunity',
      fields: {
        crm_opportunity: { label: 'Opportunity' },
        crm_product: { label: 'Product' },
        description: { label: 'Description' },
        product_title: { label: 'Product Title', help: "The product's title, kept in step with the product. It names this line." },
        quantity: { label: 'Quantity' },
        list_price: { label: 'List Price', help: "Auto-populated from the product's List Price." },
        unit_price: {
          label: 'Sales Price',
          help: 'Negotiated unit price (may differ from list price)',
        },
        discount: { label: 'Discount %' },
        total_price: { label: 'Total', help: 'Quantity × sales price, less the line discount. Computed when the line is saved.' },
        line_number: { label: 'Line #' },
        opportunity_stage: { label: 'Opportunity Stage' },
      },
      _views: {
        all_opportunity_line_items: { label: 'All Opportunity Line Items' },
      },
      _sections: {
        basic: { label: 'Line Item' },
        pricing: { label: 'Pricing' },
      },
    },
    crm_quote_line_item: {
      label: 'Quote Line Item',
      pluralLabel: 'Quote Line Items',
      description: 'Per-product pricing lines under a quote',
      fields: {
        crm_quote: { label: 'Quote' },
        crm_product: { label: 'Product' },
        description: { label: 'Description' },
        product_title: { label: 'Product Title', help: "The product's title, kept in step with the product. It names this line." },
        quantity: { label: 'Quantity' },
        list_price: { label: 'List Price', help: "This product's price in the quote's price book." },
        unit_price: { label: 'Sales Price' },
        discount: { label: 'Discount %' },
        total_price: { label: 'Total', help: 'Quantity × sales price, less the line discount. Computed when the line is saved.' },
        line_number: { label: 'Line #' },
        quote_status: { label: 'Quote Status' },
      },
      _views: {
        all_quote_line_items: { label: 'All Quote Line Items' },
      },
      _sections: {
        basic: { label: 'Line Item' },
        pricing: { label: 'Pricing' },
      },
    },
  },
  // The quote's two record pages (#2312): its working page and its print page.
  dashboards: {
    product_catalog_dashboard: {
      label: 'Product Catalog',
      description: 'Catalog list prices per product category',
      widgets: {
        top_products: { title: 'List Price by Category', description: 'Catalog list prices summed per product category, not sales' },
      },
    },
  },
  pages: {
    quote_print_page: {
      label: 'Quote Document',
      description: 'The quote as a printable document: header, customer, line items, pricing and terms.',
      components: {
        quote_print_lines: { title: 'Line Items' },
      },
    },
  },
};

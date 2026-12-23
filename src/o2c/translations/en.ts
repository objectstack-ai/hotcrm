// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { TranslationData } from '@objectstack/spec/system';

/**
 * English (en) — the Order to Cash module's own translations: every row whose
 * target this package registers. Why they live here and not in the app
 * package's pack: `./index.ts`.
 */
export const en: TranslationData = {
  objects: {
    crm_billing_milestone: {
      // Record Payment on a payment plan step (hotcrm#2947).
      _actions: {
        record_payment: { label: 'Record Payment' },
      },
      label: 'Payment Plan',
      pluralLabel: 'Payment Plans',
      description: 'One step of an account\'s collection plan, planned from an order or a contract: what is due, when, and how much of it is received',
      _validations: {
        billing_milestone_source: { message: 'Choose the order or the contract this step belongs to.' },
      },
      fields: {
        name: {
          label: 'Milestone',
          help: 'What the step is, as the contract says it: "Advance 30%", "Go-live", "Year 2".',
        },
        crm_sales_order: {
          label: 'Order',
        },
        crm_contract: {
          label: 'Contract',
        },
        crm_account: {
          label: 'Account',
        },
        planned_amount: {
          label: 'Planned Amount',
        },
        planned_date: {
          label: 'Planned Date',
        },
        accepted_date: {
          label: 'Accepted Date',
          help: 'For a step paid on acceptance: the day the customer signed it off.',
        },
        origin: {
          label: 'Created From',
          help: 'How the step was made: by hand, when its order was confirmed, or by a billing run for delivered work.',
          options: {
            manual: 'By Hand',
            order_confirmation: 'Order Confirmation',
            billing: 'Billing Run',
          },
        },
        received_amount: {
          label: 'Received',
        },
        open_amount: {
          label: 'Open',
        },
        description: {
          label: 'Notes',
        },
      },
      _views: {
        all_billing_milestones: {
          label: 'All Payment Plans',
        },
        planned_this_month: {
          label: 'Planned This Month',
        },
        overdue_billing_milestones: {
          label: 'Overdue Payment Plans',
        },
      },
      _sections: {
        basic: {
          label: 'Payment Plan',
        },
        plan: {
          label: 'Plan',
        },
        figures: {
          label: 'Collection',
        },
      },
    },
    crm_invoice: {
      label: 'Invoice',
      pluralLabel: 'Invoices',
      description: 'An invoice finance issued to an account, against its order or contract',
      _validations: {
        invoice_due_not_before_issue: { message: 'The Due Date ({{ record.due_date | date:iso }}) is before the Issue Date ({{ record.issue_date | date:iso }}). Enter a due date on or after the issue date.' },
        invoice_e_invoice_not_voided: { message: 'A fully digital e-invoice cannot be voided. Request a red-letter reversal instead.' },
        invoice_paper_void_in_issue_month: { message: 'A paper invoice can be voided only in the month it was issued ({{ record.issue_date | date:iso }}). After that month, request a red-letter reversal instead.' },
        invoice_paper_void_copies_recovered: { message: 'Tick All Copies Recovered to void a paper invoice: every copy must be back from the customer.' },
      },
      fields: {
        invoice_number: {
          label: 'Invoice Number',
          help: 'The number on the invoice, as finance issued it.',
        },
        crm_sales_order: {
          label: 'Order',
        },
        crm_contract: {
          label: 'Contract',
        },
        crm_billing_milestone: {
          label: 'Payment Plan',
        },
        crm_account: {
          label: 'Account',
        },
        invoice_type: {
          label: 'Invoice Type',
          options: {
            vat_special: 'VAT Special Invoice',
            vat_ordinary: 'VAT Ordinary Invoice',
          },
        },
        invoice_medium: {
          label: 'Invoice Medium',
          help: 'A fully digital e-invoice cannot be voided, only red-reversed. An invoice with no medium counts as paper.',
          options: {
            e_invoice: 'Fully Digital E-invoice',
            paper: 'Paper',
          },
        },
        invoice_kind: {
          label: 'Invoice Kind',
          help: 'The official name of the type and the medium together, filled in on save.',
          options: {
            e_vat_special: 'E-invoice (VAT Special Invoice)',
            e_vat_ordinary: 'E-invoice (Ordinary Invoice)',
            paper_vat_special: 'VAT Special Invoice (Paper)',
            paper_vat_ordinary: 'VAT Ordinary Invoice (Paper)',
          },
        },
        issue_date: {
          label: 'Issue Date',
        },
        due_date: {
          label: 'Due Date',
          help: 'Left empty, it is the issue date plus the payment terms of the contract, or else of the order. With neither, type it.',
        },
        status: {
          label: 'Status',
          options: {
            issued: 'Issued',
            cancelled: 'Cancelled',
          },
        },
        amount: {
          label: 'Amount',
          help: 'As issued, tax included.',
        },
        paid_amount: {
          label: 'Paid',
        },
        open_amount: {
          label: 'Open',
        },
        overpaid_amount: {
          label: 'Overpaid',
          help: 'What was paid above the amount. The invoice counts as fully paid; the excess is not set against other invoices.',
        },
        void_reason: {
          label: 'Void Reason',
          help: 'Required to void a paper invoice.',
        },
        void_date: {
          label: 'Void Date',
          help: 'In the month the invoice was issued. After that month a paper invoice is only red-reversed.',
        },
        copies_recovered: {
          label: 'All Copies Recovered',
          help: 'Every copy of the paper invoice is back from the customer. Required to void a paper invoice.',
        },
        invoice_file: {
          label: 'Invoice File',
        },
        source: {
          label: 'Source',
          help: 'Import covers a spreadsheet, an accounting package\'s export and an ERP writing through the same key.',
          options: {
            manual: 'Manual entry',
            import: 'Import',
          },
        },
        erp_ref: {
          label: 'ERP Reference',
          help: 'The invoice\'s key in finance\'s own system. Importing a row with the same reference updates this invoice.',
        },
        synced_at: {
          label: 'Synced At',
        },
      },
      _views: {
        all_invoices: {
          label: 'All Invoices',
        },
      },
      _sections: {
        basic: {
          label: 'Invoice',
        },
        void: {
          label: 'Void',
        },
        source: {
          label: 'Source',
        },
      },
    },
    // The account's billing info (hotcrm#3052).
    crm_billing_info: {
      label: 'Billing Info',
      pluralLabel: 'Billing Info',
      description: 'The details an invoice to an account is issued with: title, taxpayer ID, bank, and where the invoice is sent',
      fields: {
        invoice_title: {
          label: 'Invoice Title',
          help: 'The buyer\'s name exactly as it is printed on the invoice.',
        },
        crm_account: {
          label: 'Account',
        },
        tax_id: {
          label: 'Taxpayer ID',
          help: 'The buyer\'s unified social credit code or taxpayer identification number.',
        },
        billing_address: {
          label: 'Billing Address',
        },
        billing_phone: {
          label: 'Billing Phone',
        },
        bank_name: {
          label: 'Bank',
        },
        bank_account: {
          label: 'Bank Account',
        },
        default_invoice_type: {
          label: 'Default Invoice Type',
          options: {
            vat_special: 'VAT Special Invoice',
            vat_ordinary: 'VAT Ordinary Invoice',
          },
        },
        default_invoice_medium: {
          label: 'Default Invoice Medium',
          options: {
            e_invoice: 'Fully Digital E-invoice',
            paper: 'Paper',
          },
        },
        recipient_name: {
          label: 'Recipient',
        },
        mailing_address: {
          label: 'Mailing Address',
          help: 'Where a paper invoice is posted.',
        },
        receiving_email: {
          label: 'Receiving Email',
          help: 'Where an e-invoice is sent.',
        },
        is_default: {
          label: 'Default',
          help: 'The account\'s default billing info. Marking one clears the others; a disabled record is never the default.',
        },
        disabled: {
          label: 'Disabled',
          help: 'Kept for the record, and not offered when an invoice is requested.',
        },
        verified: {
          label: 'Verified',
          help: 'Finance checked these details. Only finance can tick it.',
        },
      },
      _views: {
        all_billing_info: {
          label: 'All Billing Info',
        },
      },
      _sections: {
        title: {
          label: 'Invoice Title',
        },
        delivery: {
          label: 'Delivery',
        },
        status: {
          label: 'Status',
        },
      },
    },
    crm_payment: {
      label: 'Payment',
      pluralLabel: 'Payments',
      description: 'Money an account paid: against a payment plan, an order, a contract, or none of them yet',
      _validations: {
        payment_amount_above_zero: { message: 'A payment\'s Amount must be more than 0.' },
      },
      fields: {
        payment_number: {
          label: 'Payment Number',
        },
        crm_sales_order: {
          label: 'Order',
        },
        crm_contract: {
          label: 'Contract',
        },
        crm_invoice: {
          label: 'Invoice',
        },
        crm_billing_milestone: {
          label: 'Payment Plan',
        },
        crm_account: {
          label: 'Account',
        },
        payment_date: {
          label: 'Payment Date',
        },
        amount: {
          label: 'Amount',
        },
        method: {
          label: 'Method',
          options: {
            bank_transfer: 'Bank Transfer',
            other: 'Other',
          },
        },
        source: {
          label: 'Source',
          options: {
            manual: 'Manual entry',
            import: 'Import',
          },
        },
        erp_ref: {
          label: 'ERP Reference',
          help: 'The receipt\'s key in finance\'s own system. Importing a row with the same reference updates this payment.',
        },
        synced_at: {
          label: 'Synced At',
        },
      },
      _views: {
        all_payments: {
          label: 'All Payments',
        },
      },
      _sections: {
        basic: {
          label: 'Payment',
        },
        source: {
          label: 'Source',
        },
      },
    },
    // The order's figures, added by this package through `objectExtensions`
    // (hotcrm#2560).
    crm_sales_order: {
      // The rules this package adds to the order (hotcrm#2827).
      _validations: {
        reconfirm_total_below_received: { message: "This order's Total Price ({{ record.total_price | number:2 }}) is below what was already received ({{ record.received_amount | number:2 }}). Deal with the overpayment first, or set a total of at least that, then confirm." },
        reconfirm_total_below_invoiced: { message: "This order's Total Price ({{ record.total_price | number:2 }}) is below what was already invoiced ({{ record.invoiced_amount | number:2 }}). Cancel or correct the invoices first, or set a total of at least that, then confirm." },
      },
      fields: {
        planned_amount: {
          label: 'Planned',
          help: 'The collection plan, summed: what the steps expect to collect.',
        },
        invoiced_amount: {
          label: 'Invoiced',
          help: 'The issued invoices, summed. A cancelled invoice is not counted.',
        },
        received_amount: {
          label: 'Received',
          help: 'The payments received, summed.',
        },
        unpaid_amount: {
          label: 'Unpaid',
          help: 'The Total Price less what was received. Below 0, more was received than the amount: Over-received shows by how much. A cancelled order reads 0.',
        },
        uninvoiced_amount: {
          label: 'Uninvoiced',
          help: 'The Total Price less what was invoiced (issued invoices). Below 0, more was invoiced than the amount: Over-invoiced shows by how much. A cancelled order reads 0.',
        },
        over_received_amount: {
          label: 'Over-received',
          help: 'More was received than the amount, by this much: Unpaid is below 0. Empty otherwise.',
        },
        over_invoiced_amount: {
          label: 'Over-invoiced',
          help: 'More was invoiced than the amount, by this much: Uninvoiced is below 0. Empty otherwise.',
        },
        plan_differs: {
          label: 'Payment Plan Differs',
          help: 'The payment plan\'s total is not the order\'s Total Price. Edit, split or add plan steps so the plan adds up to the order.',
        },
      },
    },
    // The contract's and the account's receivables figures, added by this
    // package through `objectExtensions` (#2416).
    crm_contract: {
      // The rules this package adds to the contract (hotcrm#3053).
      _validations: {
        contract_value_below_received: { message: "A multi-order contract's Contract Value cannot go below what was already received under it ({{ record.received_amount | number:2 }}). Deal with the overpayment first, or choose a value of at least that." },
        contract_value_below_invoiced: { message: "A multi-order contract's Contract Value cannot go below what was already invoiced under it ({{ record.invoiced_amount | number:2 }}). Cancel or correct the invoices first, or choose a value of at least that." },
      },
      fields: {
        planned_amount: {
          label: 'Planned',
          help: 'The collection plan, summed: what the steps expect to collect.',
        },
        invoiced_amount: {
          label: 'Invoiced',
          help: 'The issued invoices, summed. A cancelled invoice is not counted.',
        },
        received_amount: {
          label: 'Received',
          help: 'The payments received, summed.',
        },
        unpaid_amount: {
          label: 'Unpaid',
          help: 'The Order Amount when the contract has orders, else the Contract Value, less what was received. Below 0, more was received than the amount: Over-received shows by how much.',
        },
        uninvoiced_amount: {
          label: 'Uninvoiced',
          help: 'The Order Amount when the contract has orders, else the Contract Value, less what was invoiced (issued invoices). Below 0, more was invoiced than the amount: Over-invoiced shows by how much.',
        },
        over_received_amount: {
          label: 'Over-received',
          help: 'More was received than the amount, by this much: Unpaid is below 0. Empty otherwise.',
        },
        over_invoiced_amount: {
          label: 'Over-invoiced',
          help: 'More was invoiced than the amount, by this much: Uninvoiced is below 0. Empty otherwise.',
        },
        order_count: {
          label: 'Orders',
        },
      },
    },
    crm_account: {
      fields: {
        invoiced_amount: {
          label: 'Invoiced',
          help: 'The issued invoices, summed. A cancelled invoice is not counted.',
        },
        received_amount: {
          label: 'Received',
          help: 'The payments received, summed.',
        },
        unpaid_amount: {
          label: 'Unpaid',
          help: 'What the account\'s confirmed and completed orders, and its signed contracts with no order, still have to receive: each one\'s amount less what it received, summed. A deal paid above its amount counts below 0 and offsets the others; below 0 in all, Over-received shows by how much.',
        },
        uninvoiced_amount: {
          label: 'Uninvoiced',
          help: 'What the account\'s confirmed and completed orders, and its signed contracts with no order, still have to invoice: each one\'s amount less its issued invoices, summed. A deal invoiced above its amount counts below 0 and offsets the others; below 0 in all, Over-invoiced shows by how much.',
        },
        over_received_amount: {
          label: 'Over-received',
          help: 'More was received than the amount, by this much: Unpaid is below 0. Empty otherwise.',
        },
        over_invoiced_amount: {
          label: 'Over-invoiced',
          help: 'More was invoiced than the amount, by this much: Uninvoiced is below 0. Empty otherwise.',
        },
        unpaid_on_orders: {
          label: 'Unpaid on Orders',
        },
        unpaid_on_contracts: {
          label: 'Unpaid on Contracts',
        },
        uninvoiced_on_orders: {
          label: 'Uninvoiced on Orders',
        },
        uninvoiced_on_contracts: {
          label: 'Uninvoiced on Contracts',
        },
      },
    },
  },
  apps: {
    // The ids this package contributes into the Sales app: the collection
    // plan the reps write, and the manual (#2465).
    crm_enterprise: {
      navigation: {
        nav_billing_milestones: {
          label: 'Payment Plans',
        },
        nav_help_o2c: {
          label: 'Order to Cash Manual',
        },
      },
    },
    // This package's own app, finance's (#2465).
    crm_o2c: {
      label: 'Order to Cash',
      description: 'Invoices, payments and the collection plan, with the contracts and accounts they belong to',
      navigation: {
        group_receivables: { label: 'Receivables' },
        group_follow_up: { label: 'Follow-up' },
        group_customers: { label: 'Orders, Contracts and Accounts' },
        group_work: { label: 'My Work' },
        group_help: { label: 'Help' },
        nav_invoices: { label: 'Invoices' },
        nav_payments: { label: 'Payments' },
        nav_billing_info: { label: 'Billing Info' },
        nav_billing_milestones: { label: 'Payment Plans' },
        nav_overdue_billing_milestones: { label: 'Overdue Payment Plans' },
        nav_planned_this_month: { label: 'Planned This Month' },
        nav_approval_requests: { label: 'Inbox' },
        nav_help_o2c: { label: 'Order to Cash Manual' },
      },
    },
  },
  books: {
    crm_o2c_manual: {
      label: 'HotCRM Order to Cash Manual',
      description: 'The collection plan, invoices and payments: what each figure counts, and who writes it.',
      groups: {
        o2c: {
          label: 'Order to Cash',
        },
      },
    },
  },
};

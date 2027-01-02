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
        // Request Invoice on a payment plan step (hotcrm#3056).
        request_invoice: {
          label: 'Request Invoice',
          description: "Create a draft invoice request for this step's planned amount, with its account, order and contract, at the tax rate you enter.",
          submitText: 'Request Invoice',
          successMessage: 'Invoice request {{ result.output.requestNumber }} created as a draft. Check it and submit it.',
          params: {
            taxRate: {
              label: 'Tax Rate / Levy Rate',
              helpText: 'The VAT rate of the invoice line, for example 13, 9, 6 or 3. You can change it on the request.',
            },
          },
        },
      },
      label: 'Payment Plan',
      pluralLabel: 'Payment Plans',
      description: 'One step of an account\'s collection plan, planned from an order or a contract: what is due, when, and how much of it is received',
      _validations: {
        billing_milestone_source: { message: 'Choose the order or the contract this step belongs to.' },
      },
      fields: {
        owner_id: {
          label: 'Owner',
        },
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
        seller_is_company: { message: 'Seller Company must be a business unit of kind Company.' },
        seller_is_company_check: { message: 'Seller Company must be a business unit of kind Company.' },
        invoice_due_not_before_issue: { message: 'The Due Date ({{ record.due_date | date:iso }}) is before the Issue Date ({{ record.issue_date | date:iso }}). Enter a due date on or after the issue date.' },
        invoice_e_invoice_not_voided: { message: 'A fully digital e-invoice cannot be voided. Request a red-letter reversal instead.' },
        invoice_paper_void_in_issue_month: { message: 'A paper invoice can be voided only in the month it was issued ({{ record.issue_date | date:iso }}). After that month, request a red-letter reversal instead.' },
        invoice_paper_void_copies_recovered: { message: 'Tick All Copies Recovered to void a paper invoice: every copy must be back from the customer.' },
        invoice_paper_void_date_window: { message: 'The Void Date ({{ record.void_date | date:iso }}) must be on or after the Issue Date ({{ record.issue_date | date:iso }}) and no later than today.' },
        invoice_red_reversal_confirmed: { message: 'A red invoice is issued only once the confirmation form needs no confirmation or is confirmed. Wait for the other party to confirm it, or start a new form if it expired.' },
      },
      fields: {
        crm_invoice_request: {
          label: 'Invoice Request',
        },
        tax_amount: {
          label: 'Total Tax',
          help: 'The tax on the invoice\'s lines, summed.',
        },
        amount_excl_tax: {
          label: 'Total Amount (Tax Excl.)',
          help: 'Total (Tax Incl.) less Total Tax. Empty on an invoice with no lines.',
        },
        lines_amount: {
          label: 'Lines Amount',
        },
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
          label: 'Invoice Name',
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
            red_reversal_in_progress: 'Red Reversal In Progress',
            red_reversed: 'Red Reversed',
          },
        },
        amount: {
          label: 'Total (Tax Incl.)',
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
        void_late_reason: {
          label: 'Late Registration Reason',
          help: 'Only for a void registered in the month after the issue month, by the Finance Controller: why it is registered late.',
        },
        void_tax_confirmed: {
          label: 'Voided for Tax in the Issue Month',
          help: 'Only for a void registered in the month after the issue month: the invoice was already voided in the tax system in its issue month.',
        },
        red_invoice_number: {
          label: 'Red Invoice Number',
          help: 'The number of the red invoice issued in the tax platform.',
        },
        red_issue_date: {
          label: 'Red Reversal Date',
          help: 'The day the red invoice was issued.',
        },
        red_confirmation_number: {
          label: 'Red Confirmation Form Number',
          help: 'The number of the red-letter invoice information confirmation form filled in the tax platform.',
        },
        red_initiator: {
          label: 'Form Initiated By',
          options: {
            seller: 'Us (Seller)',
            buyer: 'Buyer',
          },
        },
        red_confirmation_started_at: {
          label: 'Form Initiated At',
          help: 'When the confirmation form was started in the tax platform. A form the other party has not confirmed within 72 hours is voided there, and a new one is started.',
        },
        red_confirmation_status: {
          label: 'Confirmation Status',
          help: "Not Needed when the buyer has neither confirmed the invoice's use nor booked it; otherwise the other party confirms. An unconfirmed form is voided after 72 hours, and a new one is started.",
          options: {
            not_needed: 'Not Needed',
            awaiting: 'Awaiting the Other Party',
            confirmed: 'Confirmed',
            expired: 'Expired, Voided',
          },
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
          help: 'The invoice\'s key in finance\'s own system. Importing a row with the same reference updates this invoice of the same company.',
        },
        synced_at: {
          label: 'Synced At',
        },
        owner_id: {
          label: 'Owner',
        },
        seller_company: { label: 'Seller Company', help: 'The company that sells and is named as the seller. Filled with the company this record belongs to, or with the seller of the document it is made from. It does not change who can see or edit the record.' },
      },
      // Red reversal on the invoice (hotcrm#3059).
      _actions: {
        void_invoice: {
          label: 'Void',
          description: 'Void this paper invoice once every copy is back from the customer. In the month after the issue month, only the Finance Controller registers a void, with the reason it is late.',
          submitText: 'Void',
          successMessage: 'Invoice {{ record.invoice_number }} voided. It no longer counts as invoiced.',
        },
        request_red_reversal: {
          label: 'Request Red Reversal',
          description: 'Ask to red-reverse this whole invoice. The request goes through the same approval as an invoice request.',
          submitText: 'Request Red Reversal',
          successMessage: 'Red reversal request {{ result.output.reversalNumber }} submitted for approval. The invoice is Red Reversal In Progress.',
        },
        register_red_reversal: {
          label: 'Register Red Reversal',
          description: 'Record the red invoice issued in the tax platform for this invoice. The invoice is then red-reversed and no longer counts as invoiced.',
          submitText: 'Register',
          successMessage: 'Red reversal of invoice {{ record.invoice_number }} registered. The invoice no longer counts as invoiced.',
          refusals: {
            FORBIDDEN: {
              message: 'Only finance (Accounts Receivable or Finance Controller) registers a red reversal.',
            },
            RECORD_NOT_FOUND: {
              message: 'This invoice no longer exists.',
            },
            VALIDATION_FAILED: {
              message: 'No red reversal was registered.',
              reasons: {
                not_in_progress: {
                  message: 'A red reversal is registered only on an invoice that is Red Reversal In Progress.',
                },
                not_approved: {
                  message: 'The red reversal request of this invoice is not approved yet. Register the red reversal once it is.',
                },
                details: {
                  message: 'Enter the red invoice number and date, the confirmation form number, who initiated it and its confirmation status.',
                },
              },
            },
          },
        },
      },
      _views: {
        all_invoices: {
          label: 'All Invoices',
        },
        seller_not_owning_company: { label: 'Seller Is Not the Owning Company' },
      },
      _sections: {
        red_reversal: {
          label: 'Red Reversal',
        },
        lines: {
          label: 'Lines',
        },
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
          label: 'Buyer Name',
          help: 'The buyer\'s name exactly as it is printed on the invoice.',
        },
        crm_account: {
          label: 'Account',
        },
        tax_id: {
          label: 'Buyer Taxpayer ID',
          help: 'The buyer\'s unified social credit code or taxpayer identification number.',
        },
        billing_address: {
          label: 'Buyer Address',
        },
        billing_phone: {
          label: 'Buyer Phone',
        },
        bank_name: {
          label: 'Buyer Bank',
        },
        bank_account: {
          label: 'Buyer Bank Account',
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
        recipient_mobile: {
          label: 'Recipient Mobile',
        },
        mailing_address: {
          label: 'Mailing Address',
          help: 'Where a paper invoice is posted.',
        },
        receiving_email: {
          label: 'Recipient Email',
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
        owner_id: {
          label: 'Owner',
        },
      },
      _views: {
        all_billing_info: {
          label: 'All Billing Info',
        },
      },
      _sections: {
        buyer: {
          label: 'Buyer',
        },
        recipient: {
          label: 'Recipient',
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
        owner_id: {
          label: 'Owner',
        },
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
          help: 'The receipt\'s key in finance\'s own system. Importing a row with the same reference updates this payment of the same company.',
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
    // The invoice request and its lines (hotcrm#3054).
    crm_invoice_request: {
      label: 'Invoice Request',
      pluralLabel: 'Invoice Requests',
      description: 'Sales asks finance to issue an invoice for an order or a contract, with its lines and the billing details',
      fields: {
        request_number: {
          label: 'Request Number',
        },
        crm_account: {
          label: 'Account',
        },
        crm_sales_order: {
          label: 'Order',
        },
        crm_contract: {
          label: 'Contract',
        },
        total_amount: {
          label: 'Total (Tax Incl.)',
          help: 'The lines\' totals, tax included, summed.',
        },
        total_amount_excl_tax: {
          label: 'Total Amount (Tax Excl.)',
          help: 'Total (Tax Incl.) less Total Tax: the lines\' amounts before tax, summed.',
        },
        total_tax: {
          label: 'Total Tax',
          help: 'The lines\' tax, each rounded to the cent, summed.',
        },
        unregistered_amount: {
          label: 'Not Yet Registered',
          help: "The part of the Total (Tax Incl.) not yet registered as invoices. While the request is In Approval, To Invoice or Partly Invoiced it counts in the order's and the contract's Requested.",
        },
        invoice_remarks: {
          label: 'Invoice Remarks',
          help: 'Printed in the remark box of the invoice.',
        },
        registered_amount: {
          label: 'Registered Invoice Amount',
          help: 'The invoices registered against this request, summed: issued ones, and red-reversed ones, which are requested again by a new request. A cancelled invoice is not counted.',
        },
        senior_approver: {
          label: 'Senior Approver',
          help: 'The manager of the requester\'s manager, on a request submitted before the approval took two levels. Empty on every request since.',
        },
        notes: {
          label: 'Request Notes',
          help: 'Anything finance should know when issuing the invoice.',
        },
        status: {
          label: 'Status',
          options: {
            draft: 'Draft',
            in_approval: 'In Approval',
            to_invoice: 'To Invoice',
            partly_invoiced: 'Partly Invoiced',
            invoiced: 'Invoiced',
            rejected: 'Rejected',
            withdrawn: 'Withdrawn',
            cancelled: 'Cancelled',
          },
        },
        requested_by: {
          label: 'Requested By',
        },
        approver: {
          label: 'Current Approver',
          help: 'Who decides this request now: the requester\'s manager. Empty while Accounts Receivable decides.',
        },
        available_to_request: {
          label: 'Available to Request',
          help: 'What the order (or, with no order, the contract) has available to request for this request: its Uninvoiced less what its other requests hold, never below 0.',
        },
        quota_check: {
          label: 'Quota Check',
          help: 'Over Available when the Total (Tax Incl.) is now above Available to Request: another request, a lowered order or an invoice registered directly took part of it. Finance decides whether to reject.',
          options: {
            within: 'Within Available',
            over: 'Over Available',
          },
        },
        order_check: {
          label: 'Order Check',
          help: 'Order Not Confirmed or Order Cancelled when the request\'s order went back to Draft or was cancelled after the request was submitted. The approver decides whether to reject.',
          options: {
            not_confirmed: 'Order Not Confirmed',
            cancelled: 'Order Cancelled',
          },
        },
        submitted_at: {
          label: 'Submitted At',
        },
        cancel_reason: {
          label: 'Cancellation Reason',
          help: 'Required when finance cancels a request that is To Invoice.',
        },
        invoicing_completed_at: {
          label: 'Invoicing Completed At',
        },
        crm_billing_info: {
          label: 'Billing Info',
        },
        billing_reminder: {
          label: 'Billing Details Reminder',
          help: 'What to check in these details before approving: first use of this billing info, details that differ from the last approved request, the billing info changed after the submit, or a fully digital special invoice without the address, phone, bank or account.',
          options: {
            first_use: 'First Use',
            differs_from_last: 'Differs from the Last Invoice',
            changed_after_submit: 'Billing Info Changed After Submit',
            incomplete: 'Details Incomplete',
          },
        },
        billing_differences: {
          label: 'Changed Since the Last Invoice',
          help: 'Which buyer details differ from the last request approved on this billing info.',
          options: {
            invoice_title: 'Buyer Name',
            tax_id: 'Buyer Taxpayer ID',
            billing_address: 'Buyer Address',
            billing_phone: 'Buyer Phone',
            bank_name: 'Buyer Bank',
            bank_account: 'Buyer Bank Account',
          },
        },
        billing_missing: {
          label: 'Missing Details',
          help: 'The buyer details a fully digital special invoice was submitted without. It may be issued without them.',
          options: {
            invoice_title: 'Buyer Name',
            tax_id: 'Buyer Taxpayer ID',
            billing_address: 'Buyer Address',
            billing_phone: 'Buyer Phone',
            bank_name: 'Buyer Bank',
            bank_account: 'Buyer Bank Account',
          },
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
          options: {
            e_invoice: 'Fully Digital E-invoice',
            paper: 'Paper',
          },
        },
        invoice_title: {
          label: 'Buyer Name',
        },
        tax_id: {
          label: 'Buyer Taxpayer ID',
        },
        billing_address: {
          label: 'Buyer Address',
        },
        billing_phone: {
          label: 'Buyer Phone',
        },
        bank_name: {
          label: 'Buyer Bank',
        },
        bank_account: {
          label: 'Buyer Bank Account',
        },
        recipient_name: {
          label: 'Recipient',
        },
        recipient_mobile: {
          label: 'Recipient Mobile',
        },
        mailing_address: {
          label: 'Mailing Address',
        },
        receiving_email: {
          label: 'Recipient Email',
        },
        owner_id: {
          label: 'Owner',
        },
        seller_company: { label: 'Seller Company', help: 'The company that sells and is named as the seller. Filled with the company this record belongs to, or with the seller of the document it is made from. It does not change who can see or edit the record.' },
      },
      _views: {
        all_invoice_requests: {
          label: 'All Invoice Requests',
        },
        my_invoice_requests: {
          label: 'My Invoice Requests',
        },
        invoice_requests_to_approve: {
          label: 'Awaiting My Approval',
          emptyState: {
            title: 'Nothing waiting for your approval here',
            message: 'Some approvals appear only in your Inbox, under My Work. Look there too.',
          },
        },
        invoice_requests_to_invoice: {
          label: 'To Invoice',
        },
        seller_not_owning_company: { label: 'Seller Is Not the Owning Company' },
      },
      _sections: {
        request: {
          label: 'General',
        },
        buyer: {
          label: 'Buyer',
        },
        invoice: {
          label: 'Invoice',
        },
        lines: {
          label: 'Lines',
        },
        recipient: {
          label: 'Recipient',
        },
        review: {
          label: 'Approval',
        },
      },
      _validations: {
        seller_is_company: { message: 'Seller Company must be a business unit of kind Company.' },
        seller_is_company_check: { message: 'Seller Company must be a business unit of kind Company.' },
        invoice_request_order_or_contract: {
          message: 'Choose the order or the contract this invoice is requested for.',
        },
        invoice_request_status_progression: {
          message: 'This status change is not allowed. An invoice request moves Draft → In Approval → To Invoice → Partly Invoiced → Invoiced; a rejected or withdrawn request is corrected and submitted again, or cancelled; a request To Invoice may be cancelled by finance.',
        },
      },
      _actions: {
        submit_invoice_request: {
          label: 'Submit',
          successMessage: 'Invoice request {{ record.request_number }} submitted for approval.',
        },
        cancel_invoice_request: {
          label: 'Cancel Request',
          confirmText: 'Cancel this invoice request? A cancelled request cannot be reopened.',
          cancelText: 'Back',
          successMessage: 'Invoice request {{ record.request_number }} cancelled.',
        },
        finance_cancel_invoice_request: {
          label: 'Cancel Request',
          successMessage: 'Invoice request {{ record.request_number }} cancelled.',
        },
        complete_invoicing: {
          label: 'Invoicing Complete',
          confirmText: 'Mark invoicing complete? What is not invoiced yet on this request is closed.',
          successMessage: 'Invoicing of request {{ record.request_number }} is complete.',
        },
        // Register Invoice (hotcrm#3057).
        register_invoice: {
          label: 'Register Invoice',
          description: 'Record the invoice issued for this request, with its lines per tax rate filled from the request.',
          submitText: 'Register',
          successMessage: 'An invoice was registered against request {{ record.request_number }}. Adjust its lines on the invoice if what was issued differs.',
          refusals: {
            FORBIDDEN: {
              message: 'Only finance (Accounts Receivable or Finance Controller) registers invoices.',
            },
            RECORD_NOT_FOUND: {
              message: 'This invoice request no longer exists.',
            },
            VALIDATION_FAILED: {
              message: 'No invoice was registered.',
              reasons: {
                not_to_invoice: {
                  message: 'Invoices are registered only on a request that is To Invoice or Partly Invoiced.',
                },
                number_and_date: {
                  message: 'Enter the invoice number and the issue date.',
                },
                nothing_left: {
                  message: 'Every tax rate of this request\'s lines is already registered. Correct the registered invoices\' lines, or mark invoicing complete.',
                },
              },
            },
          },
        },
        copy_order_lines: {
          label: 'Copy from Order Lines',
          description: 'Add a line for each of the order\'s lines, with its item name, quantity and unit price, at the tax rate you enter.',
          submitText: 'Copy',
          successMessage: 'The order\'s lines were copied onto invoice request {{ record.request_number }}.',
          params: {
            tax_rate: {
              label: 'Tax Rate / Levy Rate',
              helpText: 'Given to every copied line; change a line\'s rate afterwards if it differs.',
            },
          },
          refusals: {
            FORBIDDEN: {
              message: 'Only the person who requested this invoice copies lines onto it.',
            },
            RECORD_NOT_FOUND: {
              message: 'This invoice request no longer exists.',
            },
            VALIDATION_FAILED: {
              message: 'No lines were copied.',
              reasons: {
                not_open: {
                  message: 'This invoice request is submitted, so its lines are locked. Recall it from its approval to change them.',
                },
                no_order: {
                  message: 'This invoice request names no order. Choose its order first, or type the lines.',
                },
                no_rate: {
                  message: 'Enter the tax rate, from 0 to 100.',
                },
                no_order_lines: {
                  message: 'The order has no lines to copy.',
                },
              },
            },
          },
        },
      },
    },
    // The red reversal request on an invoice (hotcrm#3059).
    crm_invoice_reversal: {
      label: 'Red Reversal Request',
      pluralLabel: 'Red Reversal Requests',
      description: 'A request to red-reverse a whole issued invoice, with its reason, decided by the same approval as an invoice request',
      _validations: {
        invoice_reversal_status_progression: {
          message: 'This status change is not allowed. A red reversal request moves In Approval → Approved → Registered, or is rejected or withdrawn in approval; a rejected or withdrawn request stays as it is, and a new one is made on the invoice.',
        },
      },
      fields: {
        reversal_number: { label: 'Request Number' },
        crm_invoice: { label: 'Invoice' },
        crm_account: { label: 'Account' },
        amount: { label: 'Total (Tax Incl.)', help: "The invoice's amount, tax included: a red reversal reverses all of it." },
        reason: {
          label: 'Reason',
          options: {
            wrong_invoice: 'Wrong Invoice',
            goods_returned: 'Goods Returned',
            service_stopped: 'Service Stopped',
            sales_allowance: 'Sales Allowance',
            other: 'Other',
          },
        },
        description: { label: 'Description', help: 'What happened, for the approvers and for finance. Required when the reason is Other.' },
        attachment: { label: 'Attachment' },
        status: {
          label: 'Status',
          options: {
            in_approval: 'In Approval',
            approved: 'Approved',
            registered: 'Registered',
            rejected: 'Rejected',
            withdrawn: 'Withdrawn',
          },
        },
        requested_by: { label: 'Requested By' },
        approver: { label: 'Approver', help: 'Who decides this request now: the requester\'s manager. Empty while Accounts Receivable decides.' },
        senior_approver: { label: 'Senior Approver', help: 'The manager of the requester\'s manager, on a request submitted before the approval took two levels. Empty on every request since.' },
        submitted_at: { label: 'Submitted At' },
        registered_at: { label: 'Registered At' },
        owner_id: {
          label: 'Owner',
        },
      },
      _views: {
        all_invoice_reversals: { label: 'All Red Reversal Requests' },
        my_invoice_reversals: { label: 'My Red Reversal Requests' },
        reversals_to_register: { label: 'Reversals to Register' },
      },
      _sections: {
        request: { label: 'Request' },
        review: { label: 'Approval' },
      },
    },
    // The invoice's lines per tax rate (hotcrm#3057).
    crm_invoice_line: {
      label: 'Invoice Line',
      pluralLabel: 'Invoice Lines',
      description: 'The amount and tax an invoice carries at one tax rate',
      _validations: {
        tax_differs_from_computed: { message: 'Saved. The amount or the tax rate changed and the Tax was kept, because it was entered by hand. Check that the Tax is still the figure on the invoice.' },
      },
      fields: {
        crm_invoice: {
          label: 'Invoice',
        },
        tax_rate: {
          label: 'Tax Rate / Levy Rate',
          help: 'The VAT rate of this line, for example 13, 9, 6 or 3.',
        },
        line_title: {
          label: 'Line',
        },
        amount: {
          label: 'Total (Tax Incl.)',
          help: 'What the invoice carries at this rate, tax included.',
        },
        amount_excl_tax: {
          label: 'Amount (Tax Excl.)',
          help: 'Total (Tax Incl.) less Tax.',
        },
        tax: {
          label: 'Tax',
          help: 'The tax printed on the invoice at this rate. Left empty, it is Total (Tax Incl.) ÷ (1 + rate) × rate, rounded to the cent, and it follows a later change of the amount or the rate unless it was typed by hand.',
        },
        owner_id: {
          label: 'Owner',
        },
      },
      _sections: {
        line: {
          label: 'Line',
        },
      },
    },
    crm_invoice_request_line: {
      label: 'Invoice Request Line',
      pluralLabel: 'Invoice Request Lines',
      description: 'One line of an invoice request: item, specification, quantity, unit price and tax rate',
      fields: {
        crm_invoice_request: {
          label: 'Invoice Request',
        },
        line_number: {
          label: 'Line #',
        },
        item_name: {
          label: 'Item Name',
          help: 'The name printed on the invoice line.',
        },
        specification: {
          label: 'Specification / Model',
        },
        unit: {
          label: 'Unit',
          help: 'The unit printed on the invoice line, for example set, piece or month.',
        },
        quantity: {
          label: 'Quantity',
        },
        unit_price: {
          label: 'Unit Price (Tax Incl.)',
        },
        amount_excl_tax: {
          label: 'Amount (Tax Excl.)',
          help: 'Total (Tax Incl.) less Tax.',
        },
        tax_rate: {
          label: 'Tax Rate / Levy Rate',
          help: 'The VAT rate of this line, for example 13, 9, 6 or 3.',
        },
        amount: {
          label: 'Total (Tax Incl.)',
          help: 'Quantity × unit price, rounded to the cent. Computed when the line is saved.',
        },
        tax: {
          label: 'Tax',
          help: 'Total (Tax Incl.) ÷ (1 + tax rate) × tax rate, rounded to the cent. Computed when the line is saved.',
        },
        owner_id: {
          label: 'Owner',
        },
      },
      _sections: {
        line: {
          label: 'Line',
        },
      },
    },
    crm_sales_order: {
      // The rules this package adds to the order (hotcrm#2827).
      _validations: {
        reconfirm_total_below_received: { message: "This order's Total Price ({{ record.total_price | number:2 }}) is below what was already received ({{ record.received_amount | number:2 }}). Deal with the overpayment first, or set a total of at least that, then confirm." },
        reconfirm_total_below_invoiced: { message: "This order's Total Price ({{ record.total_price | number:2 }}) is below what was already invoiced ({{ record.invoiced_amount | number:2 }}) plus what its invoice requests in flight hold ({{ record.requested_amount | number:2 }}). Cancel or correct the invoices or the requests first, or set a total of at least the two together, then confirm." },
        cancel_with_invoices: { message: 'This order cannot be cancelled: it has invoices for {{ record.invoiced_amount | number:2 }} that still count. Request their red reversal, or have finance void them, then cancel the order. A red reversal counts once finance registers it.' },
      },
      fields: {
        planned_amount: {
          label: 'Planned',
          help: 'The collection plan, summed: what the steps expect to collect.',
        },
        invoiced_amount: {
          label: 'Invoiced',
          help: 'The issued invoices, summed, those with a red reversal in progress included. A cancelled or a red-reversed invoice is not counted.',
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
        requested_amount: {
          label: 'Requested',
          help: 'The invoice requests In Approval, To Invoice or Partly Invoiced, each by the part not yet registered as invoices, summed.',
        },
        available_to_request: {
          label: 'Available to Request',
          help: 'Uninvoiced less Requested, never below 0: what a new invoice request may still ask for.',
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
        contract_value_below_received: { message: "A framework agreement's Contract Value cannot go below what was already received under it ({{ record.received_amount | number:2 }}). Deal with the overpayment first, or choose a value of at least that." },
        contract_value_below_invoiced: { message: "A framework agreement's Contract Value cannot go below what was already invoiced under it ({{ record.invoiced_amount | number:2 }}) plus what its invoice requests in flight hold ({{ record.requested_amount | number:2 }}). Cancel or correct the invoices or the requests first, or choose a value of at least the two together." },
      },
      fields: {
        planned_amount: {
          label: 'Planned',
          help: 'The collection plan, summed: what the steps expect to collect.',
        },
        invoiced_amount: {
          label: 'Invoiced',
          help: 'The issued invoices, summed, those with a red reversal in progress included. A cancelled or a red-reversed invoice is not counted.',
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
        requested_amount: {
          label: 'Requested',
          help: 'The invoice requests In Approval, To Invoice or Partly Invoiced, each by the part not yet registered as invoices, summed.',
        },
        available_to_request: {
          label: 'Available to Request',
          help: 'Uninvoiced less Requested, never below 0: what a new invoice request may still ask for.',
        },
        order_count: {
          label: 'Orders',
        },
        // What the contract adds to its account's figures (hotcrm#3138).
        received_off_order: {
          label: 'Received Naming No Order',
        },
        invoiced_off_order: {
          label: 'Invoiced Naming No Order',
        },
        account_unpaid: {
          label: 'Unpaid for the Account',
          help: 'What the contract adds to its account\'s Unpaid: with no order, its own Unpaid; with orders, 0 less what it received naming no order.',
        },
        account_uninvoiced: {
          label: 'Uninvoiced for the Account',
          help: 'What the contract adds to its account\'s Uninvoiced: with no order, its own Uninvoiced; with orders, 0 less its issued invoices that name no order.',
        },
      },
    },
    crm_account: {
      fields: {
        invoiced_amount: {
          label: 'Invoiced',
          help: 'The issued invoices, summed, those with a red reversal in progress included. A cancelled or a red-reversed invoice is not counted.',
        },
        received_amount: {
          label: 'Received',
          help: 'The payments received, summed.',
        },
        unpaid_amount: {
          label: 'Unpaid',
          help: 'What the account\'s confirmed and completed orders, and its signed contracts with no order, still have to receive: each one\'s amount less what it received, summed, less what a contract with orders received naming no order. A deal paid above its amount counts below 0 and offsets the others; below 0 in all, Over-received shows by how much.',
        },
        uninvoiced_amount: {
          label: 'Uninvoiced',
          help: 'What the account\'s confirmed and completed orders, and its signed contracts with no order, still have to invoice: each one\'s amount less its issued invoices, summed, less the issued invoices of a contract with orders that name no order. A deal invoiced above its amount counts below 0 and offsets the others; below 0 in all, Over-invoiced shows by how much.',
        },
        over_received_amount: {
          label: 'Over-received',
          help: 'More was received than the amount, by this much: Unpaid is below 0. Empty otherwise.',
        },
        over_invoiced_amount: {
          label: 'Over-invoiced',
          help: 'More was invoiced than the amount, by this much: Uninvoiced is below 0. Empty otherwise.',
        },
        // The account's invoice quota (hotcrm#3060).
        requested_amount: {
          label: 'Requested',
          help: 'The account\'s invoice requests In Approval, To Invoice or Partly Invoiced, each by the part not yet registered as invoices, summed.',
        },
        available_to_request: {
          label: 'Available to Request',
          help: 'The account\'s Uninvoiced less Requested, never below 0. A request is still judged against its own order\'s or contract\'s Available to Request.',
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
  flows: {
    // The red reversal request's approval step names (hotcrm#3059).
    invoice_reversal_approval: {
      approvals: {
        manager_review: { label: 'Manager Review' },
        senior_review: { label: 'Senior Manager Review (requests from before two levels)' },
        finance_review: { label: 'Accounts Receivable Review' },
      },
    },
    // The step names the approval request shows (hotcrm#3057).
    invoice_request_approval: {
      approvals: {
        manager_review: { label: 'Manager Review' },
        senior_review: { label: 'Senior Manager Review (requests from before two levels)' },
        finance_review: { label: 'Accounts Receivable Review' },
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
        nav_my_invoice_requests: {
          label: 'My Invoice Requests',
        },
        nav_invoice_requests_to_approve: {
          label: 'Awaiting My Approval',
        },
        nav_my_invoice_reversals: {
          label: 'My Red Reversal Requests',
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
        group_invoice_requests: { label: 'Invoice Requests' },
        nav_invoice_requests_to_invoice: { label: 'To Invoice' },
        nav_reversals_to_register: { label: 'Reversals to Register' },
        nav_invoice_requests: { label: 'All Invoice Requests' },
        nav_my_invoice_requests: { label: 'My Invoice Requests' },
        nav_invoice_requests_to_approve: { label: 'Awaiting My Approval' },
        nav_invoice_reversals: { label: 'Red Reversal Requests' },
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

// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { ObjectTranslationData } from '@objectstack/spec/system';

/**
 * English (en) — `objects` translations for the COMMERCE family:
 * what gets sold and on what paper — quotes, contracts, products.
 *
 * Roster: `crm_quote`, `crm_quote_line_item`, `crm_contract`, `crm_sales_order`,
 * `crm_sales_order_line`, `crm_product`,
 * `crm_price_book`, `crm_price_book_entry`.
 *
 * SPLIT AXIS (#1311): translation NAMESPACE first, then CRM DOMAIN FAMILY.
 * Everything that is not `objects` lives in `./app.ts`; `objects` — 69-78% of
 * every bundle — is one file per CRM domain family, and a detail object
 * follows its master. A new row goes in the file for ITS family, never in
 * whichever file is already open: that is how one file re-grows past the 70%
 * advisory band `pnpm hygiene` prints. Full rule and rationale:
 * `src/sales/translations/en.ts`.
 */
export const commerce: Record<string, ObjectTranslationData> = {
  crm_contract: {
    label: 'Contract',
    pluralLabel: 'Contracts',
    _validations: {
      seller_is_company: { message: 'Seller Company must be a business unit of kind Company.' },
      seller_is_company_check: { message: 'Seller Company must be a business unit of kind Company.' },
    },
    fields: {
      contract_number: { label: 'Contract Number' },
      name: { label: 'Contract Name' },
      crm_account: { label: 'Account' },
      crm_contact: { label: 'Primary Contact' },
      crm_opportunity: { label: 'Related Opportunity' },
      owner_id: { label: 'Contract Owner' },
      status: {
        label: 'Status',
        options: {
          draft: 'Draft', in_approval: 'In Approval', pending_signature: 'Pending Signature', activated: 'Activated',
          expired: 'Expired', terminated: 'Terminated',
        },
      },
      contract_term_months: { label: 'Contract Term (Months)' },
      submitted_by: { label: 'Submitted By' },
      approval_amount: { label: 'Approval Amount', help: 'The amount the approval decides on: the order amount for an order contract, the contract value otherwise. Written when the contract is submitted.' },
      source_order_amount: { label: 'Source Order Amount', help: 'The Total Price of the order this framework agreement was drafted from, when the agreement was submitted.' },
      source_order_discount: { label: 'Source Order Discount %', help: 'The deepest discount on the source order against the standard price, when the agreement was submitted. Empty when a line has no standard price.' },
      status_change_reason: { label: 'Status Change Reason', help: 'Why an administrator last set the status by hand. Written by Set Status.' },
      termination_reason: { label: 'Termination Reason', help: 'Why the contract was terminated. Written by Terminate.' },
      terminated_on: { label: 'Terminated On', help: 'The day the contract became Terminated.' },
      start_date: { label: 'Start Date' },
      end_date: { label: 'End Date' },
      contract_value: { label: 'Contract Value', help: 'On a Framework Agreement, the ceiling for the orders under it; 0 means no ceiling. Once a total is agreed, set it through Change.' },
      billing_frequency: {
        label: 'Billing Frequency',
        options: {
          monthly: 'Monthly', quarterly: 'Quarterly',
          annually: 'Annually', one_time: 'One-time',
        },
      },
      payment_terms: { label: 'Payment Terms' },
      auto_renewal: { label: 'Auto Renewal' },
      renewal_notice_days: { label: 'Renewal Notice (Days)' },
      contract_type: {
        label: 'Contract Type',
        options: {
          subscription: 'Subscription', service: 'Service Agreement', license: 'License',
          partnership: 'Partnership', nda: 'NDA', msa: 'MSA',
        },
      },
      signed_date: { label: 'Signed Date' },
      signed_by: { label: 'Signed By' },
      // The countersigned copy (#2317).
      signed_copy: {
        label: 'Signed Copy',
        help: 'The contract as the customer signed it. Required to activate the contract; uploading it fills Signed Date when that is empty.',
      },
      document_url: { label: 'Contract Document' },
      special_terms: { label: 'Special Terms' },
      description: { label: 'Description' },
      automation_key: { label: 'Automation Key', help: 'Which automation drafted this contract. Written by that automation; never edit.' },
      billing_address: { label: 'Billing Address' },
      // The contract's form, an order contract's amount and Change (#2804).
      contract_form: {
        label: 'Contract Form',
        help: 'Order Contract: drafted from an order, its value is the order amount. Framework Agreement: several orders can go under one agreement, for long-term cooperation, delivery in batches or ordering in phases; its value, typed by hand, is the ceiling, and an order that takes the orders over it is saved with a warning; a value of 0 means no ceiling, and once a total is agreed it is set through Change. Other: no amount, such as an NDA.',
        options: { order: 'Order Contract', framework: 'Framework Agreement', other: 'Other' },
      },
      crm_sales_order: { label: 'Source Order', help: 'The order this contract was drafted from.' },
      order_amount: { label: 'Order Amount', help: 'The total of the confirmed and completed orders under this contract, tax included. Draft and cancelled orders do not count.' },
      linked_order_amount: { label: 'Linked Order Amount', help: 'The total of the orders under this contract that are not cancelled, tax included. An order contract follows it while it is a draft.' },
      order_amount_shown: { label: 'Order Amount', help: 'On an order contract, its order\'s amount. On a framework agreement, the total of its confirmed and completed orders; draft and cancelled orders do not count. Tax included.' },
      order_amount_differs: { label: 'Differs from the Order Amount', help: 'The contract value no longer equals the order\'s amount. Change, with Take Order Amount, makes a change order that takes the order\'s amount once it is approved and applied.' },
      remaining_quota: { label: 'Remaining Quota', help: 'The contract value less the Order Amount (confirmed and completed orders). Below zero when the orders have gone over the contract value. Empty when the contract value is 0, which means no ceiling.' },
      change_reason: { label: 'Change Reason', help: 'Why the contract was last changed. Written when a change order is applied.' },
      change_amendment: { label: 'Signed Amendment', help: 'The supplementary agreement signed for the last change. Written when a change order is applied.' },
      change_new_value: { label: 'New Contract Value', help: 'Leave empty to keep the contract value.' },
      change_new_end_date: { label: 'New End Date', help: 'Leave empty to keep the end date.' },
      change_new_payment_terms: { label: 'New Payment Terms', help: 'Leave empty to keep the payment terms.' },
      change_from_order: { label: 'Update from Order', help: 'Take the order\'s current amount as the contract value.' },
      // Versions (hotcrm#2809).
      applied_change_count: { label: "Applied Changes" },
      version: { label: "Version", help: "The contract version: 1 as signed, plus one for each change order that took effect." },
      seller_company: { label: 'Seller Company', help: 'The company that sells and is named as the seller. Filled with the company this record belongs to, or with the seller of the document it is made from. It does not change who can see or edit the record.' },
      seller_signed_name: { label: 'Seller Name as Signed', help: "The seller's legal name when the document was signed. It does not change afterwards." },
      seller_signed_tax_id: { label: 'Seller Tax Number as Signed', help: "The seller's tax number when the document was signed. It does not change afterwards." },
      seller_name: { label: 'Seller', help: 'The seller the printed document names.' },
      seller_tax_id: { label: 'Seller Tax Number', help: 'The tax number of the seller the printed document names.' },
    },
    // Print Contract (#2317).
    _actions: {
      print_contract: { label: 'Print Contract', successMessage: 'Contract PDF downloaded.' },
      // The same print, in ⋯ on Draft and In Approval (hotcrm#3198).
      print_contract_in_menu: { label: 'Print Contract', successMessage: 'Contract PDF downloaded.' },
      // Change (#2804): one action per kind of contract.
      change_contract: { label: 'Change', description: 'Makes a change order for the contract value, the end date or the payment terms, and submits it for approval. The contract keeps its values until the change order is approved and the supplementary agreement is uploaded on it. Leave a field empty to keep it.', submitText: 'Submit for Approval', successMessage: 'Change order submitted for approval. Contract {{ record.name }} keeps its values until it is approved and the supplementary agreement is uploaded.' },
      change_order_contract: { label: 'Change', description: 'Makes a change order for the end date or the payment terms of this order contract, or to take the order\'s current amount, and submits it for approval. The contract keeps its values until the change order is approved and the supplementary agreement is uploaded on it. Leave a field empty to keep it.', submitText: 'Submit for Approval', successMessage: 'Change order submitted for approval. Contract {{ record.name }} keeps its values until it is approved and the supplementary agreement is uploaded.' },
      // The status buttons and Set Status (hotcrm#3086).
      submit_contract_approval: { label: 'Submit for Approval', successMessage: 'Contract {{ record.name }} submitted for approval.' },
      contract_back_to_draft: { label: 'Back to Draft', confirmText: 'Send this contract back to Draft? Its terms can be changed again, and it must be approved again before it is signed.', successMessage: 'Contract {{ record.name }} is back in Draft.' },
      terminate_contract: { label: 'Terminate', description: 'Ends the contract now. Terminated is final: a renewal is a new contract.', submitText: 'Terminate', successMessage: 'Contract {{ record.name }} terminated.' },
      terminate_active_contract: { label: 'Terminate', description: 'Makes a change order that ends the contract, and submits it for approval. The contract stays Activated until it is approved, and is then Terminated at once. Terminated is final: a renewal is a new contract.', submitText: 'Submit for Approval', successMessage: 'Termination submitted for approval. Contract {{ record.name }} stays Activated until it is approved.' },
      set_contract_status: { label: 'Set Status', description: 'Administrators only: set the status by hand, with the reason. For importing historical contracts and fixing data; every use is recorded.', successMessage: 'Contract {{ record.name }} status set.' },
    },
    _views: {
      all_contracts: { label: 'All Contracts' },
      renewal_calendar: { label: 'Renewal Calendar' },
      contract_gantt: { label: 'Contract Terms' },
      contract_timeline: { label: 'Contract Timeline' },
      ended_to_follow_up: { label: 'Ended, to follow up' },
      seller_not_owning_company: { label: 'Seller Is Not the Owning Company' },
    },
    _sections: {
      basic: { label: 'Contract Information' },
      parties: { label: 'Parties' },
      terms: { label: 'Terms & Dates' },
      value: { label: 'Contract Value' },
      orders: { label: 'Order Totals' },
      status: { label: 'Status' },
      renewal: { label: 'Renewal' },
      change: { label: 'Last Change' },
    },
  },
  // Change orders (hotcrm#2809).
  crm_contract_change: {
    label: "Change Order",
    pluralLabel: "Change Orders",
    description: "A change to an activated contract's value, end date or payment terms, or its termination, approved before it takes effect. A change of terms applies once the supplementary agreement signed by both sides is uploaded; a termination applies once it is approved",
    fields: {
      change_number: { label: "Change Order Number" },
      crm_contract: { label: "Contract" },
      contract_form: { label: "Contract Form", options: { order: "Order Contract", framework: "Framework Agreement", other: "Other" } },
      kind: { label: 'Kind', help: 'Change of Terms: a new value, end date or payment terms. Termination: ends the contract once it is approved; the new terms stay empty.', options: { terms: 'Change of Terms', termination: 'Termination' } },
      reason: { label: "Reason", help: "Why the contract changes, for the approvers and for the record." },
      amendment: { label: "Supplementary Agreement", help: "The supplementary agreement signed by both sides. Upload it once the change order is approved: that applies the change to the contract. A termination does not wait for it; one may be attached afterwards." },
      old_value: { label: "Value Before" },
      new_value: { label: "New Value", help: "Leave empty to keep the contract value. An order contract takes its order amount instead." },
      from_order: { label: "Take Order Amount", help: "An order contract only: take the order's current amount as the contract value." },
      approval_amount: { label: "Value After Change", help: "The contract value once the change applies: the new value, or the value before when the change leaves it alone, as a termination does. The approval decides on it." },
      ordered_amount: { label: 'Ordered Amount', help: 'A framework agreement: the confirmed and completed orders under it now, tax included.' },
      remaining_quota_after: { label: 'Remaining Quota After Change', help: 'A framework agreement: the Value After Change less the Ordered Amount. Below zero when the new value is under what is already ordered. Empty when the value after the change is 0, which means no ceiling.' },
      open_order_count: { label: 'Confirmed Orders', help: 'A termination of a framework agreement: how many of its orders were confirmed and not yet completed when it was submitted.' },
      open_unpaid: { label: 'Unpaid on the Contract', help: 'A termination: the contract\'s Unpaid now.' },
      open_uninvoiced: { label: 'Uninvoiced on the Contract', help: 'A termination: the contract\'s Uninvoiced now.' },
      old_end_date: { label: "End Date Before" },
      new_end_date: { label: "New End Date", help: "Leave empty to keep the end date." },
      old_payment_terms: { label: "Payment Terms Before" },
      new_payment_terms: { label: "New Payment Terms", help: "Leave empty to keep the payment terms.", options: { net_15: 'Net 15', net_30: 'Net 30', net_60: 'Net 60', net_90: 'Net 90', due_on_receipt: 'Due on Receipt' } },
      status: { label: "Status", options: { in_approval: "In Approval", approved: "Approved", applied: "Applied", rejected: "Rejected", recalled: "Recalled", voided: "Voided" } },
      void_reason: { label: 'Why Nothing Changed', options: { contract_not_activated: 'The contract was no longer activated when the termination was approved, so it stays as it was' } },
      submitted_by: { label: "Submitted By" },
      submitted_at: { label: "Submitted At" },
      manager_approver: { label: "Approved By (Level 1)" },
      director_approver: { label: "Approved By (Sales Director)", help: "Empty when the Sales Director level was not needed." },
      applied_at: { label: "Applied At" },
      version: { label: "Version", help: "The contract version this change produced once it was applied." },
    },
    _actions: {
      void_contract_change: { label: 'Void', confirmText: 'Void this change order? Its change is not made, and the contract stays as it is. Voided is final: a new change order can then be made.', successMessage: 'Change order {{ record.change_number }} voided. The contract stays as it is.' },
    },
    _sections: {
      change: { label: "Change" },
      compare: { label: "Before and After" },
      review: { label: "Approval" },
    },
    _validations: {
      contract_change_status_progression: { message: "This status change is not allowed. A change order moves In Approval → Approved → Applied, or is rejected or recalled in approval, or voided once approved; Applied, Rejected, Recalled and Voided are final, and a new change order is made." },
      contract_change_below_ordered: { message: 'The new value is below what is already ordered under this framework agreement.' },
      contract_change_below_ordered_check: { message: 'The new value is below the Ordered Amount of this framework agreement. The change order is saved: the orders already placed stand, and Remaining Quota goes below zero once the change applies.' },
    },
  },
  // The order and its lines (REQ-0010, hotcrm#2555).
  crm_sales_order: {
    // Draft Contract (#2558).
    _actions: {
      // Asks for the contract's form on the flow's first screen, which is
      // the confirmation (hotcrm#2914, hotcrm#2961): no confirmText.
      draft_contract: {
        label: 'Draft Contract',
      },
      // Confirm / Complete / Cancel Order (#2716).
      confirm_sales_order: {
        label: 'Confirm Order',
        confirmText: 'Confirm this order? When it needs approval, it is submitted for approval instead. Its lines and its amount are then locked: to change them, click Back to Draft.',
        successMessage: 'Order {{ record.name }} is Confirmed, or In Approval when it needs approval first: its Status shows which. Once confirmed, finance invoices it in your billing system, its plan, invoices and payments show on the Payment Plans, Invoices and Payments tabs, and you click Complete Order once it is delivered.',
      },
      complete_sales_order: {
        label: 'Complete Order',
        confirmText: 'Complete this order? A completed order is final: its status and its lines can no longer change.',
        successMessage: 'Order {{ record.name }} completed.',
      },
      cancel_sales_order: {
        label: 'Cancel Order',
        confirmText: 'Cancel this order? A cancelled order is final: it cannot be reopened, and its lines can no longer change. Its payment plan is trimmed: steps with nothing received are deleted, and a partly received step is lowered to what was received.',
        successMessage: 'Order {{ record.name }} cancelled.',
      },
      // Confirm Order on an order with no contract: submits it for approval (hotcrm#3090).
      submit_sales_order_approval: {
        label: 'Confirm Order',
        confirmText: 'This order has no contract, so it is confirmed through approval. Submit it? A sales manager approves it, and a sales director too for the largest orders. Its lines and its amount are locked while it waits; once approved, it is confirmed.',
        successMessage: 'Order {{ record.name }} submitted for approval. It is confirmed once approved.',
      },
      back_to_draft_sales_order: {
        label: 'Back to Draft',
        confirmText: "Send this order back to Draft? Its lines and its amount can then be changed again, and its payment plan is kept as it is. Until it is confirmed again, the order is not counted in the account's Unpaid and Uninvoiced or in a framework agreement's Order Amount.",
        successMessage: 'Order {{ record.name }} is back at Draft.',
      },
    },
    label: 'Order',
    pluralLabel: 'Orders',
    _validations: {
      seller_is_company: { message: 'Seller Company must be a business unit of kind Company.' },
      seller_is_company_check: { message: 'Seller Company must be a business unit of kind Company.' },
    },
    fields: {
      owner_id: { label: 'Order Owner' },
      order_number: { label: 'Order Number' },
      name: { label: 'Order Name' },
      crm_account: { label: 'Account' },
      crm_contact: { label: 'Contact' },
      crm_opportunity: { label: 'Opportunity' },
      order_date: { label: 'Order Date' },
      crm_contract: { label: 'Contract' },
      customer_po_number: { label: 'Customer PO Number', help: "The number on the customer's own purchase order, as they will quote it." },
      description: { label: 'Description' },
      subtotal: { label: 'Subtotal', help: 'The sum of the order\'s lines. Typed only on an order with no lines. Locked once the order is confirmed, as are the discount, tax and shipping.' },
      discount: { label: 'Discount %' },
      discount_amount: { label: 'Discount Amount' },
      tax: { label: 'Tax' },
      shipping_handling: { label: 'Shipping & Handling' },
      total_price: { label: 'Total Price' },
      payment_terms: { label: 'Payment Terms' },
      shipped_date: { label: 'Shipped Date' },
      billing_address: { label: 'Billing Address' },
      shipping_address: { label: 'Shipping Address' },
      external_ref: { label: 'External Reference', help: "The order's number in another system. An import naming the same reference updates this order of the same company." },
      status: { label: 'Status', options: { draft: 'Draft', in_approval: 'In Approval', confirmed: 'Confirmed', completed: 'Completed', cancelled: 'Cancelled' } },
      submitted_by: { label: 'Submitted By' },
      approved_amount: { label: 'Approved Amount', help: "The Total Price the order's last approval approved. Back in Draft, the order is confirmed again without approval while its Total Price is not higher." },
      approval_reason: { label: 'Approval Reason', help: 'Why the order needs approval. Written when it is submitted.', options: { no_contract: 'No contract', discount_over: 'Discount over 30%', discount_unknown: 'No standard price, the discount cannot be judged', large_amount: 'Over 500,000', over_quota: 'Over the framework agreement\'s quota', no_ceiling: 'Framework agreement with no agreed total' } },
      approval_amount: { label: 'Approval Amount', help: 'The amount the approval decides on: the Total Price, or, over a framework agreement\'s quota, the agreement\'s orders in total with this one. Written when the order is submitted.' },
      fulfillment_status: { label: 'Fulfillment Status', options: { not_shipped: 'Not Shipped', partially_shipped: 'Partially Shipped', shipped: 'Shipped' } },
      seller_company: { label: 'Seller Company', help: 'The company that sells and is named as the seller. Filled with the company this record belongs to, or with the seller of the document it is made from. It does not change who can see or edit the record.' },
    },
    _views: {
      all_sales_orders: { label: 'All Orders' },
      order_board: { label: 'Order Board' },
      orders_to_ship: { label: 'To Ship' },
      seller_not_owning_company: { label: 'Seller Is Not the Owning Company' },
    },
    _sections: {
      basic: { label: 'Order Information' },
      pricing: { label: 'Pricing' },
      delivery: { label: 'Delivery' },
      address: { label: 'Addresses' },
      system: { label: 'System' },
    },
  },
  // The order and its lines (REQ-0010, hotcrm#2555).
  crm_sales_order_line: {
    label: 'Order Line',
    pluralLabel: 'Order Lines',
    fields: {
      crm_sales_order: { label: 'Order' },
      crm_product: { label: 'Product' },
      product_title: { label: 'Product Title', help: 'What this line sells. Filled from the product when one is chosen; type it when there is none.' },
      description: { label: 'Description' },
      quantity: { label: 'Quantity' },
      list_price: { label: 'List Price', help: "The product's list price when it was put on this line." },
      unit_price: { label: 'Sales Price' },
      discount: { label: 'Discount %' },
      total_price: { label: 'Total', help: 'Quantity × sales price, less the line discount. Computed when the line is saved.' },
      line_number: { label: 'Line #' },
      order_status: { label: 'Order Status' },
    },
    _views: {
      all_sales_order_lines: { label: 'All Order Lines' },
    },
    _sections: {
      basic: { label: 'Line' },
      pricing: { label: 'Pricing' },
    },
  },
};

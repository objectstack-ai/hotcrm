// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { EmailTemplatePack } from '../../sales/email-templates/_bundle';

/** 简体中文（zh-CN）— 订单与回款的通知模板（`invoice_request_approval`、`invoice_registered_notice`、`invoice_reversal_approval`、`invoice_reversal_registered_notice`）。 */
export const zhCN: EmailTemplatePack = {
  'crm.invoice_request_to_invoice': {
    label: '开票申请待开票',
    subject: '开票申请 {{number}} 待开票',
    bodyHtml: '<p>开票申请 {{number}} 已审批通过，进入待开票队列。请在税务平台开具发票，再在申请上点「登记发票」登记。</p>',
  },
  'crm.invoice_request_rejected': {
    label: '开票申请已驳回',
    subject: '开票申请 {{number}} 已驳回',
    bodyHtml: '<p>你的开票申请 {{number}} 已被驳回。审批意见：{{comment}}</p><p>请修改申请后重新提交，或取消申请。</p>',
  },
  'crm.invoice_registered': {
    label: '发票已登记',
    subject: '开票申请 {{number}} 已登记发票 {{invoice}}',
    bodyHtml: '<p>财务已为你的开票申请 {{number}} 登记发票 {{invoice}}。这张发票已计入订单和合同的已开票。</p>',
  },
  'crm.invoice_reversal_approved': {
    label: '红冲申请已通过',
    subject: '发票 {{invoice}} 的红冲申请 {{number}} 已通过',
    bodyHtml: '<p>发票 {{invoice}} 的红冲申请 {{number}} 已审批通过，金额 {{amount | number:2}}。请在税务平台发起红冲，再在发票上点「登记红冲」登记红字发票。登记前它在「待登记红冲」中。</p>',
  },
  'crm.invoice_reversal_rejected': {
    label: '红冲申请已驳回',
    subject: '发票 {{invoice}} 的红冲申请 {{number}} 已驳回',
    bodyHtml: '<p>你的发票 {{invoice}} 红冲申请 {{number}} 已被驳回。审批意见：{{comment}}</p><p>发票已回到「已开具」；如仍需红冲，请在发票上重新申请。</p>',
  },
  'crm.invoice_reversal_registered': {
    label: '红冲已登记',
    subject: '发票 {{invoice}} 已红冲，红字发票 {{red_invoice}}',
    bodyHtml: '<p>财务已为你的红冲申请 {{number}} 登记红字发票 {{red_invoice}}。发票 {{invoice}} 已红冲，不再计入已开票。</p>',
  },
  'crm.sales_order_cancelled': {
    label: '订单已取消',
    subject: '{{customer}} 的订单 {{order}} 已取消',
    bodyHtml: '<p>{{canceller}} 取消了 {{customer}} 的订单 {{order}}。</p><p>取消原因：{{reason}}</p><p>已回款：{{received | number:2}}。未办结的开票申请：{{requests}}。</p>',
  },
  'crm.contract_plan_adjust': {
    label: '调整合同回款计划',
    subject: '请调整 {{contract}} 的回款计划',
    bodyHtml: '<p>合同 {{contract}} 的金额现为 {{value | number:2}}。回款计划没有随之调整，因为它有多个步骤、已有回款、含开票运行生成的步骤，或新金额为 0。请手动调整回款计划，使其与新金额一致。</p>',
  },
};

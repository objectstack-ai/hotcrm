// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { EmailTemplatePack } from './_bundle';

/** 简体中文 (zh-CN) — the sales package's notification templates. See `en.ts`. */
export const zhCN: EmailTemplatePack = {
  'crm.account_approved': {
    label: '客户审批通过',
    subject: '客户已审批通过：{{name}}',
    bodyHtml: '<p>该客户已审批通过，现为正式数据。</p>',
  },
  'crm.account_approval_overdue': {
    label: '客户审批超时',
    subject: '客户审批已超时：{{name}}',
    bodyHtml: '<p>客户 {{name}} 的审批已等待 {{days}} 个工作日（自 {{since}} 起），审批人仍未处理。请督促审批人，或在审批收件箱中改派该请求。</p>',
  },
  'crm.account_approval_reminder': {
    label: '客户审批提醒',
    subject: '客户审批待处理：{{name}}',
    bodyHtml: '<p>客户 {{name}} 的审批已等待 {{days}} 个工作日（自 {{since}} 起）。请在审批收件箱中批准或驳回。</p>',
  },
  'crm.account_rejected': {
    label: '客户审批未通过',
    subject: '客户未通过审批：{{name}}',
    bodyHtml: '<p>该客户未通过审批。请修正其信息后再次提交审核。</p>',
  },
  'crm.contact_welcome': {
    label: '新联系人',
    subject: '新联系人：{{person_name}}',
    bodyHtml: '<p>{{person_name}} 已添加为联系人。请主动联系并表示欢迎。</p>',
  },
  'crm.contract_expired': {
    label: '合同已到期',
    subject: '合同已到期：{{contract}}',
    bodyHtml: '<p>合同 {{contract}} 已到达结束日期，并已标记为到期。</p>',
  },
  'crm.contract_renewal': {
    label: '合同续约提醒',
    subject: '合同待续约：{{contract}}',
    bodyHtml: '<p>合同 {{contract}} 将于 {{end_date}} 结束。请立即启动续约沟通。</p>',
  },
  'crm.deal_stalled': {
    label: '商机停滞',
    subject: '停滞商机：{{name}}',
    bodyHtml: '<p>商机 {{name}} 已在“{{stage_label.zh_CN}}”阶段停留 {{days_in_stage}} 天。请推进或重新评估。</p>',
  },
  'crm.large_deal_won': {
    label: '大额商机赢单',
    subject: '大额商机赢单：{{name}}',
    bodyHtml: '<p>{{name}} 以 {{amount | number:2}} 成交。恭喜团队。</p>',
  },
  'crm.lead_conversion_approved': {
    label: '线索转化已批准',
    subject: '线索转化已批准：{{person_name}}',
    bodyHtml: '<p>该线索已审批通过。您可以将其转化为客户、联系人和商机。</p>',
  },
  'crm.lead_conversion_rejected': {
    label: '线索转化未批准',
    subject: '线索未通过审批：{{person_name}}',
    bodyHtml: '<p>该线索的转化未获批准。请继续跟进，或注明原因将其取消资格。</p>',
  },
  'crm.lead_converted': {
    label: '线索已转化',
    subject: '线索已转化：{{person_name}}',
    bodyHtml: '<p>线索 {{person_name}} 已转化为客户和联系人。</p>',
  },
  'crm.lead_routing_hot': {
    label: '热门线索分配',
    subject: '热门线索 — 请在 24 小时内跟进：{{person_name}}',
    bodyHtml: '<p>来自 {{company}} 的 {{person_name}}（评分 {{rating}}）由您负责，请最迟明天跟进。</p>',
  },
  'crm.lead_routing_new': {
    label: '新线索分配',
    subject: '新线索已分配给您：{{person_name}}',
    bodyHtml: '<p>来自 {{company}} 的 {{person_name}} 现已分配给您，请在三天内跟进。</p>',
  },
  'crm.opportunity_approved': {
    label: '商机审批通过',
    subject: '商机已批准：{{name}}',
    bodyHtml: '<p>您的商机 {{name}} 已获批准。</p>',
  },
  'crm.opportunity_rejected': {
    label: '商机审批未通过',
    subject: '商机未批准：{{name}}',
    bodyHtml: '<p>您的商机 {{name}} 未获批准。请检查并修改后重新提交。</p>',
  },
  'crm.task_reminder': {
    label: '任务提醒',
    subject: '任务提醒：{{subject}}',
    bodyHtml: '<p>您的任务“{{subject}}”已到期（提醒时间 {{reminder_date}}）。</p>',
  },
  'crm.urgent_task': {
    label: '紧急任务',
    subject: '紧急任务：{{subject}}',
    bodyHtml: '<p>一项紧急任务“{{subject}}”已分配给您，需要尽快处理。</p>',
  },
  // Sent by `contract_drafted_notice` when accepting a quote drafts its
  // contract (#2371 row 6).
  // A change order's notices (hotcrm#2809).
  'crm.contract_change_approved': {
    label: '合同变更单已通过',
    subject: '合同变更单已通过：{{number}}',
    bodyHtml: '<p>合同 {{contract}} 的变更单 {{number}} 已审批通过。请在变更单上上传双方签字的补充协议：上传后合同才按新条款生效。</p>',
  },
  'crm.contract_change_rejected': {
    label: '合同变更单已驳回',
    subject: '合同变更单已驳回：{{number}}',
    bodyHtml: '<p>合同 {{contract}} 的变更单 {{number}} 被驳回：{{comment}}。合同保持不变；如仍需变更，请新建变更单。</p>',
  },
  'crm.contract_change_applied': {
    label: '合同变更已生效',
    subject: '合同已变更：{{contract}}',
    bodyHtml: '<p>变更单 {{number}} 已生效：合同 {{contract}} 现为第 {{version}} 版。请按新条款核对回款计划和发票。</p>',
  },
  'crm.contract_drafted': {
    label: '合同已起草',
    subject: '合同已起草：{{contract}}',
    bodyHtml: '<p>接受报价单后已起草合同 {{contract}}。其中的期限和合同类型只是初始值，激活前请先核对。</p>',
  },
  // Sent by `contract_approval` once the last level approves: the contract is
  // Pending Signature (hotcrm#3088).
  'crm.contract_signature_due': {
    label: '合同已审批通过，待签署',
    subject: '合同已审批通过，待签署：{{contract}}',
    bodyHtml: '<p>合同 {{contract}} 已审批通过，现为「待签署」。请在「签署副本」上传双方签署的合同，保存后合同自动激活。在此之前合同条款已锁定；如需修改，请先「退回草稿」再重新提交审批。</p>',
  },
  // Sent by `contract_activated_notice` when a contract enters Activated
  // (hotcrm#3088).
  'crm.contract_activated': {
    label: '合同已激活',
    subject: '合同已激活：{{contract}}',
    bodyHtml: '<p>合同 {{contract}} 已激活，可以开始下单和开票。</p>',
  },
};

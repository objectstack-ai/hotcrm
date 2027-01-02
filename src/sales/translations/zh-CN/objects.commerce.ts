// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { ObjectTranslationData } from '@objectstack/spec/system';

/**
 * 简体中文 (zh-CN) — `objects` translations for the COMMERCE family:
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
 * `src/sales/translations/zh-CN.ts`.
 */
export const commerce: Record<string, ObjectTranslationData> = {
  crm_contract: {
    _validations: {
      seller_is_company: { message: '卖方公司必须是类型为“公司”的业务单元。' },
      seller_is_company_check: { message: '卖方公司必须是类型为“公司”的业务单元。' },
      framework_total_equals_source_order: { message: '协议总金额与关联订单金额相同。' },
      framework_total_equals_source_order_check: { message: '协议总金额与关联订单金额相同，请确认是否为整份框架协议的约定总额。' },
      end_after_start: {
        message: '结束日期必须晚于开始日期',
      },
      in_approval_needs_billing_frequency: {
        message: '提交合同审批前，请先选择计费周期。',
      },
      activated_needs_billing_frequency: {
        message: '合同激活时必须有计费周期。请先选择计费周期，再把状态改为已激活。',
      },
      contract_status_progression: {
        message: '不允许这样更改状态。合同按 草稿 → 审批中 → 待签署 → 已激活 → 已过期 推进；审批中和待签署可以退回草稿，已过期之前的任何状态都可以改为已终止。已过期和已终止是最终状态：续约是一份新合同。',
      },
    },
    label: '合同',
    pluralLabel: '合同',
    description: '与客户签署的法律合同',
    fields: {
      contract_number: { label: '合同编号' },
      name: { label: '合同名称' },
      crm_account: { label: '所属客户' },
      status: {
        label: '状态',
        options: {
          draft: '草稿', in_approval: '审批中', pending_signature: '待签署', activated: '已激活',
          expired: '已过期', terminated: '已终止',
        },
      },
      submitted_by: { label: '提交人' },
      approval_amount: { label: '审批金额', help: '审批据以决定的金额：订单合同取订单金额，其他合同取合同金额。提交审批时写入。' },
      source_order_amount: { label: '来源订单金额', help: '起草这份框架协议的订单在协议提交审批时的总金额。' },
      source_order_discount: { label: '来源订单折扣 %', help: '来源订单在协议提交审批时相对标准价的最大折扣。有订单行没有标准价时为空。' },
      status_change_reason: { label: '状态变更原因', help: '管理员最近一次手工设置状态的原因。由“设置状态”写入。' },
      termination_reason: { label: '终止原因', help: '合同为什么终止。由“终止”写入。' },
      terminated_on: { label: '终止日期', help: '合同变为已终止的日期。' },
      start_date: { label: '开始日期' },
      end_date: { label: '结束日期' },
      contract_value: { label: '合同金额', help: '框架协议下订单的上限；为 0 表示不设上限。总额谈定后，通过“变更”填入。' },
      description: { label: '描述' },
      automation_key: { label: '自动化标识', help: '起草此合同的自动化。由该自动化写入，请勿编辑。' },
      crm_contact: { label: '主要联系人' },
      crm_opportunity: { label: '关联商机' },
      owner_id: { label: '合同负责人' },
      contract_term_months: { label: '合同期限（月）' },
      billing_frequency: {
        label: '计费周期',
        options: { monthly: '按月', quarterly: '按季度', annually: '按年', one_time: '一次性' },
      },
      payment_terms: { label: '付款条款' },
      auto_renewal: { label: '自动续约' },
      renewal_notice_days: { label: '续约通知（天）' },
      contract_type: {
        label: '合同类型',
        options: {
          subscription: '订阅合同', service: '服务协议', license: '授权许可',
          partnership: '合作协议', nda: '保密协议', msa: '主服务协议',
        },
      },
      signed_date: { label: '签署日期' },
      signed_by: { label: '签署人' },
      // The countersigned copy (#2317).
      signed_copy: {
        label: '签署副本',
        help: '客户签回的合同。激活合同前必须上传；上传时如签署日期为空，会自动填为当天。',
      },
      document_url: { label: '合同文档' },
      special_terms: { label: '特殊条款' },
      billing_address: { label: '账单地址' },
      // The contract's form, an order contract's amount and Change (#2804).
      contract_form: {
        label: '合同形式',
        help: '订单合同：由订单起草，金额就是订单金额。框架协议：一份协议下可挂多张订单，适合长期合作、分批交付、分期下单；合同金额为上限，手工填写，订单超出上限时照常保存并给出提示；合同金额为 0 表示不设上限，总额谈定后通过“变更”填入。其他：没有金额，例如保密协议。',
        options: { order: '订单合同', framework: '框架协议', other: '其他' },
      },
      crm_sales_order: { label: '来源订单', help: '起草这份合同的订单。' },
      order_amount: { label: '订单金额', help: '挂在这份合同下、已确认和已完成订单的含税总额。草稿和已取消的订单不计入。' },
      linked_order_amount: { label: '关联订单金额', help: '挂在这份合同下、未取消订单的含税总额。订单合同在草稿状态时跟随它。' },
      order_amount_shown: { label: '订单金额', help: '订单合同上是它的订单金额；框架协议上是已确认和已完成订单的合计，草稿和已取消的订单不计入。含税。' },
      order_amount_differs: { label: '与订单金额不一致', help: '合同金额已不等于订单金额。用“变更”并选择“取订单金额”，会生成一张变更单，审批通过并生效后取订单的当前金额。' },
      remaining_quota: { label: '剩余额度', help: '合同金额减去订单金额（已确认和已完成的订单）。订单总额超过合同金额时为负数。合同金额为 0 时为空，表示不限。' },
      change_reason: { label: '变更原因', help: '合同最近一次变更的原因。变更单生效时写入。' },
      change_amendment: { label: '签署的变更协议', help: '最近一次变更签署的补充协议。变更单生效时写入。' },
      change_new_value: { label: '新合同金额', help: '留空则保持合同金额不变。' },
      change_new_end_date: { label: '新结束日期', help: '留空则保持结束日期不变。' },
      change_new_payment_terms: { label: '新付款条款', help: '留空则保持付款条款不变。' },
      change_from_order: { label: '按订单更新', help: '把订单的当前金额作为合同金额。' },
      // Versions (hotcrm#2809).
      applied_change_count: { label: "已生效变更数" },
      version: { label: "版本", help: "合同版本：签署时为第 1 版，每生效一张变更单加一。" },
      seller_company: { label: '卖方公司', help: '签约和开票的卖方是哪家公司。自动填入本记录所属的公司，或取自来源单据的卖方。改动它不影响谁能查看或编辑这条记录。' },
      seller_signed_name: { label: '签约时的卖方名称', help: '单据签约时卖方的全称，之后不再变化。' },
      seller_signed_tax_id: { label: '签约时的卖方税号', help: '单据签约时卖方的税号，之后不再变化。' },
      seller_name: { label: '卖方', help: '打印单据上的卖方。' },
      seller_tax_id: { label: '卖方税号', help: '打印单据上卖方的税号。' },
    },
    // Print Contract (#2317).
    _actions: {
      print_contract: { label: '打印合同', successMessage: '合同 PDF 已下载。' },
      // The same print, in ⋯ on Draft and In Approval (hotcrm#3198).
      print_contract_in_menu: { label: '打印合同', successMessage: '合同 PDF 已下载。' },
      // Change (#2804): one action per kind of contract.
      change_contract: { label: '变更', description: '为合同金额、结束日期或付款条款生成一张变更单并提交审批。变更单审批通过、上传补充协议之前，合同保持原值。留空的项保持不变。', submitText: '提交审批', successMessage: '变更单已提交审批。审批通过并上传补充协议之前，合同 {{ record.name }} 保持原值。' },
      change_order_contract: { label: '变更', description: '为这份订单合同的结束日期、付款条款或取订单的当前金额生成一张变更单并提交审批。变更单审批通过、上传补充协议之前，合同保持原值。留空的项保持不变。', submitText: '提交审批', successMessage: '变更单已提交审批。审批通过并上传补充协议之前，合同 {{ record.name }} 保持原值。' },
      // The status buttons and Set Status (hotcrm#3086).
      submit_contract_approval: { label: '提交审批', successMessage: '合同 {{ record.name }} 已提交审批。' },
      contract_back_to_draft: { label: '退回草稿', confirmText: '把这份合同退回草稿？退回后可以再修改条款，签署前必须重新审批。', successMessage: '合同 {{ record.name }} 已退回草稿。' },
      terminate_contract: { label: '终止', description: '立即结束这份合同。已终止是最终状态：续约是一份新合同。', submitText: '终止', successMessage: '合同 {{ record.name }} 已终止。' },
      terminate_active_contract: { label: '终止', description: '生成一张终止合同的变更单并提交审批。审批通过之前合同保持已激活，通过后立即终止。已终止是最终状态：续约是一份新合同。', submitText: '提交审批', successMessage: '终止已提交审批。审批通过之前，合同 {{ record.name }} 保持已激活。' },
      set_contract_status: { label: '设置状态', description: '仅限管理员：手工设置状态并填写原因。用于导入历史合同和修正数据；每次使用都会记录。', successMessage: '合同 {{ record.name }} 的状态已设置。' },
    },
    _views: {
      all_contracts: { label: '全部合同' },
      renewal_calendar: { label: '续约日历' },
      contract_gantt: { label: '合同条款' },
      contract_timeline: { label: '合同时间线' },
      ended_to_follow_up: { label: '已结束待跟进' },
      seller_not_owning_company: { label: '卖方与归属公司不一致' },
    },
    _sections: {
      basic: { label: '合同信息' },
      parties: { label: '签约方' },
      terms: { label: '条款与日期' },
      value: { label: '合同金额' },
      orders: { label: '订单汇总' },
      status: { label: '状态' },
      renewal: { label: '续约' },
      change: { label: '最近一次变更' },
    },
  },
  // Change orders (hotcrm#2809).
  crm_contract_change: {
    label: "合同变更单",
    pluralLabel: "合同变更单",
    description: "对已激活合同金额、结束日期或付款条款的变更，或终止合同：都要先审批。条款变更在上传双方签字的补充协议后生效，终止在审批通过后立即生效",
    fields: {
      change_number: { label: "变更单编号" },
      crm_contract: { label: "合同" },
      contract_form: { label: "合同形式", options: { order: "订单合同", framework: "框架协议", other: "其他" } },
      kind: { label: '类型', help: '条款变更：新的金额、结束日期或付款条款。终止：审批通过后结束合同，新条款留空。', options: { terms: '条款变更', termination: '终止' } },
      reason: { label: "变更原因", help: "合同为什么变更，供审批人查看并留档。" },
      amendment: { label: "补充协议", help: "双方签字的补充协议。变更单审批通过后再上传：上传即把变更写入合同。终止不需要等它，之后可以补传。" },
      old_value: { label: "变更前金额" },
      new_value: { label: "新金额", help: "留空则保持合同金额不变。订单合同改为取订单金额。" },
      from_order: { label: "取订单金额", help: "仅限订单合同：把订单的当前金额作为合同金额。" },
      approval_amount: { label: "变更后金额", help: "变更生效后的合同金额：填了新金额取新金额，否则（终止也一样）为变更前金额。审批按它决定。" },
      ordered_amount: { label: '已下单金额', help: '框架协议：其下已确认和已完成订单的当前合计，含税。' },
      remaining_quota_after: { label: '变更后剩余额度', help: '框架协议：变更后金额减去已下单金额。新金额低于已下单金额时为负数。变更后金额为 0 时为空，表示不限。' },
      open_order_count: { label: '已确认订单数', help: '终止框架协议时：提交那一刻，其下已确认但尚未完成的订单数。' },
      open_unpaid: { label: '合同未回款', help: '终止时：合同当前的未回款金额。' },
      open_uninvoiced: { label: '合同未开票', help: '终止时：合同当前的未开票金额。' },
      old_end_date: { label: "变更前结束日期" },
      new_end_date: { label: "新结束日期", help: "留空则保持结束日期不变。" },
      old_payment_terms: { label: "变更前付款条款" },
      new_payment_terms: { label: "新付款条款", help: "留空则保持付款条款不变。", options: { net_15: '15 天账期', net_30: '30 天账期', net_60: '60 天账期', net_90: '90 天账期', due_on_receipt: '见票即付' } },
      status: { label: "状态", options: { in_approval: "审批中", approved: "已通过", applied: "已生效", rejected: "已驳回", recalled: "已撤回", voided: "已作废" } },
      void_reason: { label: '未作变更的原因', options: { contract_not_activated: '终止审批通过时，合同已不是已激活状态，因此合同保持原样' } },
      submitted_by: { label: "提交人" },
      submitted_at: { label: "提交时间" },
      manager_approver: { label: "第一级审批人" },
      director_approver: { label: "销售总监审批人", help: "无需销售总监审批时为空。" },
      applied_at: { label: "生效时间" },
      version: { label: "版本", help: "这张变更单生效后合同所处的版本。" },
    },
    _actions: {
      void_contract_change: { label: '作废', confirmText: '作废这张变更单？变更不会执行，合同保持原样。已作废是最终状态：之后可以新建一张变更单。', successMessage: '变更单 {{ record.change_number }} 已作废，合同保持原样。' },
    },
    _sections: {
      change: { label: "变更" },
      compare: { label: "变更前后" },
      review: { label: "审批" },
    },
    _validations: {
      contract_change_status_progression: { message: "不允许这样更改状态。变更单按 审批中 → 已通过 → 已生效 推进，审批中可被驳回或撤回，已通过的可以作废；已生效、已驳回、已撤回和已作废是最终状态，如需变更请新建一张变更单。" },
      contract_change_below_ordered: { message: '新金额低于这份框架协议的已下单金额。' },
      contract_change_below_ordered_check: { message: '新金额低于这份框架协议的已下单金额。变更单已保存：已下的订单不受影响，变更生效后剩余额度会变为负数。' },
    },
  },
  // The order and its lines (REQ-0010, hotcrm#2555).
  crm_sales_order: {
    // Draft Contract (#2558).
    _actions: {
      // Asks for the contract's form on the flow's first screen (hotcrm#2961).
      draft_contract: {
        label: '起草合同',
      },
      // Confirm / Complete / Cancel Order (#2716).
      confirm_sales_order: {
        label: '确认订单',
        confirmText: '确认此订单？需要审批时，将改为提交审批。确认后订单行和金额将被锁定：如需修改，请点击「退回草稿」。',
        successMessage: '订单 {{ record.name }} 已确认，或在需要审批时已进入审批中：以状态为准。确认后由财务在开票系统中开票，回款计划、发票和回款显示在「回款计划」「发票」「回款」标签页上，交付完成后请点击「完成订单」。',
      },
      complete_sales_order: {
        label: '完成订单',
        confirmText: '完成此订单？已完成的订单是最终状态：其状态和订单行都不能再更改。',
        successMessage: '订单 {{ record.name }} 已完成。',
      },
      cancel_sales_order: {
        label: '取消订单',
        confirmText: '取消此订单？已取消的订单是最终状态：无法重新打开，其订单行也不能再更改。它的回款计划随之裁减：没有收到回款的节点会被删除，已收到部分回款的节点降为已回款金额。',
        successMessage: '订单 {{ record.name }} 已取消。',
      },
      // Confirm Order on an order with no contract: submits it for approval (hotcrm#3090).
      submit_sales_order_approval: {
        label: '确认订单',
        confirmText: '这张订单没有合同，需要审批后才能确认。现在提交审批？由销售经理审批，金额最大的订单还需销售总监审批。等待审批期间订单行和金额被锁定；审批通过后订单即确认。',
        successMessage: '订单 {{ record.name }} 已提交审批，审批通过后即确认。',
      },
      back_to_draft_sales_order: {
        label: '退回草稿',
        confirmText: '把此订单退回草稿？之后可以重新修改它的订单行和金额，它的回款计划保持不变。在重新确认之前，这张订单不计入客户的「未回款」和「未开票」，也不计入框架协议的「订单金额」。',
        successMessage: '订单 {{ record.name }} 已退回草稿。',
      },
    },
    _validations: {
      seller_is_company: { message: '卖方公司必须是类型为“公司”的业务单元。' },
      seller_is_company_check: { message: '卖方公司必须是类型为“公司”的业务单元。' },
      shipped_after_order: { message: '发货日期不能早于下单日期' },
      sales_order_status_progression: { message: '不允许这样更改状态。订单按 草稿 → 已确认 → 已完成 推进，需要审批的订单先经过审批中；审批中和已确认可以退回草稿，草稿或已确认的订单可以取消。已完成和已取消是最终状态。' },
      contract_same_account: { message: '关联合同必须属于本订单的所属客户。' },
      contract_same_account_check: { message: '这份合同属于另一个客户。订单只能关联其所属客户的合同：请选择该客户的合同，或清空关联合同。' },
      framework_quota_exceeded: { message: '这张订单使框架协议超出合同金额。' },
      framework_quota_exceeded_check: { message: '算上这张订单，框架协议下的订单总额超过合同金额。订单已保存；点击「确认订单」时将提交审批。剩余额度只计入已确认和已完成的订单：这张订单确认后，剩余额度会变为负数；如果它已确认，剩余额度已经是负数。' },
      contract_term_order_date: { message: '这张订单的下单日期不在合同期限内。' },
      contract_term_order_date_check: { message: '下单日期不在合同的开始日期到结束日期之间。订单已保存：请核对日期，或确认关联的合同是否正确。' },
    },
    label: '订单',
    pluralLabel: '订单',
    description: '客户本次订购的内容、订单行与合计，以及发货进度',
    fields: {
      owner_id: { label: '订单负责人' },
      order_number: { label: '订单编号' },
      name: { label: '订单名称' },
      crm_account: { label: '所属客户' },
      crm_contact: { label: '联系人' },
      crm_opportunity: { label: '关联商机' },
      order_date: { label: '下单日期' },
      crm_contract: { label: '关联合同' },
      customer_po_number: { label: '客户采购单号', help: '客户自己采购单上的编号，按客户引用它的写法填写。' },
      description: { label: '描述' },
      subtotal: { label: '小计', help: '订单各订单行之和。只有没有订单行的订单才能手工填写。订单确认后锁定，折扣、税额和运费也一样。' },
      discount: { label: '折扣 (%)' },
      discount_amount: { label: '折扣金额' },
      tax: { label: '税额' },
      shipping_handling: { label: '运费及手续费' },
      total_price: { label: '总金额' },
      payment_terms: { label: '付款条款' },
      shipped_date: { label: '发货日期' },
      billing_address: { label: '账单地址' },
      shipping_address: { label: '收货地址' },
      external_ref: { label: '外部编号', help: '这张订单在其他系统中的编号。导入同一公司、同一编号的行会更新这张订单。' },
      status: { label: '状态', options: { draft: '草稿', in_approval: '审批中', confirmed: '已确认', completed: '已完成', cancelled: '已取消' } },
      submitted_by: { label: '提交人' },
      approved_amount: { label: '已批准金额', help: '这张订单最近一次审批批准的总金额。退回草稿后，只要总金额不高于它，订单无需审批即可再次确认。' },
      approval_reason: { label: '审批原因', help: '这张订单需要审批的原因。提交审批时写入。', options: { no_contract: '没有合同', discount_over: '折扣超过 30%', discount_unknown: '没有标准价，无法判断折扣', large_amount: '超过 50 万', over_quota: '超出框架协议额度', no_ceiling: '框架协议未约定总额' } },
      approval_amount: { label: '审批金额', help: '审批据以决定的金额：订单总金额；超出框架协议额度时，为协议下的订单连同这张订单的累计金额。提交审批时写入。' },
      fulfillment_status: { label: '发货状态', options: { not_shipped: '未发货', partially_shipped: '部分发货', shipped: '已发货' } },
      seller_company: { label: '卖方公司', help: '签约和开票的卖方是哪家公司。自动填入本记录所属的公司，或取自来源单据的卖方。改动它不影响谁能查看或编辑这条记录。' },
    },
    _views: {
      all_sales_orders: { label: '全部订单' },
      order_board: { label: '订单看板' },
      orders_to_ship: { label: '待发货' },
      seller_not_owning_company: { label: '卖方与归属公司不一致' },
    },
    _sections: {
      basic: { label: '订单信息' },
      pricing: { label: '价格' },
      delivery: { label: '发货' },
      address: { label: '地址' },
      system: { label: '系统' },
    },
  },
  // The order and its lines (REQ-0010, hotcrm#2555).
  crm_sales_order_line: {
    _validations: {
      unit_price_positive: { message: '销售单价不能为负数' },
      product_or_title: { message: '请选择产品，或填写产品标题' },
    },
    label: '订单行',
    pluralLabel: '订单行',
    description: '订单上的一行',
    fields: {
      crm_sales_order: { label: '所属订单' },
      crm_product: { label: '产品' },
      product_title: { label: '产品标题', help: '这一行卖的是什么。选了产品时自动填为产品名称；没有产品时手动填写。' },
      description: { label: '描述' },
      quantity: { label: '数量' },
      list_price: { label: '标价', help: '产品放到这一行时的标价。' },
      unit_price: { label: '销售单价' },
      discount: { label: '折扣（%）' },
      total_price: { label: '总计', help: '数量 × 销售单价，再减去本行折扣。保存明细行时计算。' },
      line_number: { label: '行号' },
      order_status: { label: '订单状态' },
    },
    _views: {
      all_sales_order_lines: { label: '全部订单行' },
    },
    _sections: {
      basic: { label: '订单行' },
      pricing: { label: '价格' },
    },
  },
};

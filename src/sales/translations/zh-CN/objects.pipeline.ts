// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { ObjectTranslationData } from '@objectstack/spec/system';

import { activityActions } from './_shared';

/**
 * 简体中文 (zh-CN) — `objects` translations for the PIPELINE family:
 * demand and the deals it becomes, plus the roll-up that forecasts them.
 *
 * Roster: `crm_lead`, `crm_opportunity`, `crm_opportunity_line_item`, `crm_forecast`.
 *
 * SPLIT AXIS (#1311): translation NAMESPACE first, then CRM DOMAIN FAMILY.
 * Everything that is not `objects` lives in `./app.ts`; `objects` — 69-78% of
 * every bundle — is one file per CRM domain family, and a detail object
 * follows its master. A new row goes in the file for ITS family, never in
 * whichever file is already open: that is how one file re-grows past the 70%
 * advisory band `pnpm hygiene` prints. Full rule and rationale:
 * `src/sales/translations/zh-CN.ts`.
 */
/**
 * The bulk Delete on every opportunity grid list (#2338 item 4, `GRID_BAR` in
 * `src/sales/views/opportunity.view.ts`), translated once and named by each view.
 */
const OPPORTUNITY_BULK_DELETE = {
  delete: {
    label: '删除',
    confirmLabel: '删除',
    confirmText: '确定要删除 {{count}} 个商机吗？删除的记录会进入回收站，管理员可以在那里恢复。',
  },
};

export const pipeline: Record<string, ObjectTranslationData> = {
  crm_lead: {
    _validations: {
      converted_only_by_conversion: {
        message: '只有“转化线索”能把线索设为已转化，因为它会创建线索转化成的客户和联系人。请选择其他状态，然后使用“转化线索”。',
      },
      converted_flag_only_by_conversion: {
        message: '只有“转化线索”能把线索标记为已转化，因为它会创建线索转化成的客户和联系人。请使用“转化线索”，不要直接勾选“已转化”。',
      },
      qualified_needs_qualification: {
        message: '一条线索要带着「需求类型」和「预计金额」才能确认。请使用“确认线索”，或在把状态设为「已确认」之前填好这两项。',
      },
      disqualification_reason_required: {
        message: '线索标记为不合格时必须填写取消资格原因',
      },
      duplicate_disqualification_requires_survivor: {
        message: '以重复为由取消线索资格时，必须指明保留的记录并将重复状态设为已确认',
      },
      email_or_phone_required: {
        message: '请填写邮箱、电话或手机，三项中至少填一项；电话或手机至少要有 7 位数字。',
      },
      // At least one name part (#2684).
      person_name_required: {
        message: '请填写姓氏或名字，至少填一项。完整姓名填在任意一项里都可以。',
      },
      lead_status_progression: {
        message: '新状态已保存，但这一步不在线索的常规路径上。请确认状态是否选对。',
      },
    },
    label: '线索',
    pluralLabel: '线索',
    description: '尚未确认资格的线索',
    fields: {
      salutation: { label: '称谓' },
      first_name: { label: '名字' },
      last_name: { label: '姓氏' },
      full_name: { label: '姓名' },
      company: { label: '公司' },
      title: { label: '职位' },
      email: { label: '邮箱' },
      phone: { label: '电话' },
      industry: { label: '行业' },
      status: {
        label: '状态',
        options: {
          // 已确认 / 未通过 是同一个动作(线索确认)的正反两面;原先的
          // 已确认 / 不合格 出自两套说法,在状态条上并排时读起来不成对。
          new: '新建', contacted: '已联系', qualified: '已确认',
          unqualified: '未通过', converted: '已转化',
        },
      },
      lead_source: { label: '线索来源' },
      owner_id: { label: '线索负责人' },
      is_converted: { label: '已转化' },
      description: { label: '描述' },
      mobile: { label: '手机' },
      phone_normalized: { label: '电话（规范化）', help: '查重的匹配键：电话只保留数字，去掉分机号和中国大陆的国家代码。由钩子维护，请勿直接编辑。' },
      mobile_normalized: { label: '手机（规范化）', help: '查重的匹配键：手机只保留数字，去掉分机号和中国大陆的国家代码。由钩子维护，请勿直接编辑。' },
      website: { label: '网站' },
      rating: { label: '线索评分', help: '留空时，新线索会根据邮箱域名、电话或手机、职位、行业和公司规模自动评分（1-5 星）。每一项加多少星，见使用手册「线索——分配与转化」一页。' },
      converted_account: { label: '转化客户' },
      converted_contact: { label: '转化联系人' },
      converted_opportunity: { label: '转化商机' },
      converted_date: { label: '转化日期' },
      address: { label: '地址' },
      annual_revenue: { label: '年营收' },
      number_of_employees: { label: '员工人数' },
      notes: { label: '备注', help: '本线索的工作备注——支持格式排版。' },
      do_not_call: { label: '禁止致电' },
      email_opt_out: { label: '拒收邮件' },
      disqualification_reason: {
        // 状态里的 unqualified 译作「未通过」,所以这里跟着叫「未通过原因」
        // 而不是「取消资格原因」—— 两个字段在同一张表单上下相邻,用词必须成对。
        label: '未通过原因',
        help: '状态为「未通过」时必填',
        options: {
          not_a_fit: '需求不匹配', no_budget: '预算不足', wrong_persona: '联系人角色不符',
          unreachable: '无法联系', duplicate: '重复线索', competitor: '选择了竞争对手',
          other: '其他',
        },
      },
      duplicate_of_type: {
        help: '保留下来的那条记录所属的对象类型。',
        label: '重复于',
        // `erased` 是墓碑值，不是可选项：表单不提供它（见
        // `src/sales/views/lead.view.ts`），但幸存记录被删除后线索会带着它，
        // 所以凡是读取记录的地方都需要标签，否则会显示原始值 `erased`。
        options: { crm_lead: '线索', crm_contact: '联系人', erased: '记录已删除' },
      },
      duplicate_of_lead: { label: '重复的线索' },
      duplicate_of_contact: { label: '重复的联系人' },
      duplicate_status: {
        help: '疑似 = 录入时自动标记；已确认 = 人工核实过匹配。',
        // 疑似 = 录入时自动标记;已确认 = 人工核对后的判定。两者是同一
        // 判断的两个阶段,所以共用一个字段而不是各占一套链接字段。
        label: '重复状态',
        options: { suspected: '疑似重复', confirmed: '已确认重复' },
      },
      duplicate_matched_by: {
        label: '匹配依据',
        help: '这条线索与它可能重复的记录，相同的是什么。',
        options: { email: '邮箱相同', phone: '电话号码相同' },
      },
      display_title: { label: '显示名称' },
      company_normalized: { label: '公司名称（规范化）', help: '线索转化的匹配键：公司名称转小写、去除首尾空格、内部连续空白合并为一个空格。由 lead_duplicate_check 钩子维护——请勿直接编辑。' },
      next_followup_date: { label: '下次跟进日期' },
      last_contacted_date: { label: '最近联系时间' },
      need_type: {
        label: '需求类型',
        help: '客户想要什么。线索分派、优先级排序和需求分析都读这个字段。',
        options: {
          new_implementation: '新建实施', expansion: '扩容增购',
          replacement: '替换迁移', renewal: '续约', consulting: '咨询服务',
          support: '运维支持', other: '其他',
        },
      },
      need_type_label: { label: '需求类型（文本）' },
      estimated_amount: {
        label: '预计金额',
        help: '资格判定之前对该需求金额的估算。转化时用于预填商机金额。',
      },
      conversion_approval_status: {
        label: '转化审批',
        help: '该线索是否已获准转化。「无需审批」表示不走审批流程——这是产品的出厂默认值。',
        options: {
          not_required: '无需审批', pending: '待审批',
          approved: '审批通过', rejected: '审批驳回',
        },
      },
    },
    _views: {
      all_leads: {
        label: '全部线索',
        emptyState: { title: '还没有线索', message: '创建第一条线索，从这里开始' },
      },
      kanban_by_status: { label: '线索流水线' },
      calendar_by_created: { label: '线索日历' },
      gallery_view: { label: '线索卡片' },
      my_leads: { label: '我的线索' },
      high_priority: { label: '高优先级' },
      hot_leads: { label: '🔥 高热度线索' },
      overdue_follow_up: {
        label: '逾期未跟进',
        emptyState: {
          title: '没有逾期未跟进的线索',
          message: '你能看到的未结线索都没有过跟进日期。',
        },
      },
      suspected_duplicates: {
        label: '疑似重复线索',
        emptyState: { title: '没有疑似重复', message: '无需复核——每个重复录入的邮箱和电话号码都已检查过。' },
      },
    },
    _sections: {
      // Object-level section keys (lead.object.ts), used by record forms and
      // by the detail page, whose sections reference these groups (#806)
      address: { label: '地址' },
      identity: { label: '身份信息' },
      company_info: { label: '公司信息' },
      contact_info: { label: '联系方式' },
      qualification: { label: '资格评估' },
      assignment: { label: '分配' },
      additional: { label: '附加信息' },
      preferences: { label: '沟通偏好' },
      conversion: { label: '转化' },
      duplicates: { label: '重复线索管理' },
      // 公开表单 Web-to-Lead 的区块名称（`form` 项 `crm_lead.web_to_lead`，
      // src/sales/forms/lead.form.ts，#1100、#2843）。新建与编辑对话框读取上面的
      // 分组（#2820），没有自己的区块名。
      tell_us_about_yourself: { label: '请介绍一下您自己' },
      about_your_company: { label: '您的公司信息' },
      how_can_we_help: {
        label: '我们能帮您什么？',
        fields: {
          description: { placeholder: '请简要描述您的需求……', helpText: '销售代表将在一个工作日内与您联系。' },
        },
      },
    },
    _actions: {
      ...activityActions,
      convert_lead: {
        label: '转化线索',
        successMessage: '线索转化成功！',
      },
      create_campaign: {
        label: '加入营销活动',
        successMessage: '{{ result.output.campaignName }}：新加入 {{ result.output.addedCount }} 人，已是成员 {{ result.output.alreadyCount }} 人。',
        params: {
          campaignId: { label: '营销活动' },
        },
      },
      qualify_lead: {
        label: '确认线索',
        successMessage: '线索已确认。',
      },
      schedule_followup: {
        label: '安排跟进',
        successMessage: '跟进任务已创建。',
      },
    },
  },
  crm_opportunity: {
    // The timeline row the stage milestones write (`activityMilestones` on the object).
    _milestones: {
      stage: {
        closed_won: { summary: '赢单 — {name}' },
        closed_lost: { summary: '丢单 — {name}' },
      },
    },
    _validations: {
      amount_positive: {
        message: '金额必须大于零',
      },
      close_date_future: {
        message: '除非商机已结束，否则预计成交日不应早于今天',
      },
      opportunity_stage_progression: {
        message: '新阶段已保存，但这一步不在商机的常规路径上。请确认阶段是否选对。',
      },
    },
    label: '商机',
    pluralLabel: '商机',
    description: '销售流程中的商机与交易',
    fields: {
      name: { label: '商机名称' },
      crm_account: { label: '所属客户' },
      primary_contact: { label: '主要联系人' },
      owner_id: { label: '商机负责人' },
      amount: { label: '金额', help: '在此手工填写；本商机有了自己的产品行之后，为这些产品行之和。' },
      expected_revenue: { label: '预期收入' },
      stage: {
        label: '阶段',
        options: {
          prospecting: '寻找客户', qualification: '资格审查',
          needs_analysis: '需求分析', proposal: '提案',
          negotiation: '谈判', closed_won: '成交', closed_lost: '失败',
        },
      },
      probability: { label: '成交概率 (%)' },
      close_date: { label: '预计成交日期' },
      type: {
        label: '类型',
        options: {
          new_business: '新业务',
          existing_upgrade: '老客户升级',
          existing_renewal: '老客户续约',
          existing_expansion: '老客户拓展',
        },
      },
      forecast_category: {
        label: '预测类别',
        options: {
          pipeline: '管道', best_case: '最佳情况',
          commit: '承诺', omitted: '已排除', closed: '已关闭',
        },
      },
      description: { label: '描述' },
      next_step: { label: '下一步' },
      lead_source: { label: '线索来源' },
      crm_campaign: { label: '营销活动', help: '带来此商机的营销活动' },
      days_in_stage: { label: '当前阶段天数' },
      stage_entry_date: { label: '进入当前阶段日期', help: '本商机进入当前阶段的日期。' },
      is_private: { label: '私密' },
      approval_status: {
        label: '审批状态',
        options: { not_required: '无需审批', pending: '审批中', approved: '已批准', rejected: '已驳回' },
      },
      approved_date: { label: '批准时间' },
      approved_amount: { label: '批准金额' },
      approval_requested: { label: '已申请审批' },
      submitted_by: { label: '提交人' },
      approval_amount: { label: '审批金额', help: '本商机提交审批时的金额。审批批准的就是这个金额，审批期间修改金额不影响它。' },
      win_reason: {
        help: '赢单原因。将商机关闭为"成交"时必填。',
        label: '赢单原因',
        options: {
          better_product: '产品更优', better_price: '价格更优', relationship: '客户关系',
          better_support: '支持更好', best_fit: '最佳契合',
          quote_accepted: '报价被接受', other: '其他',
        },
      },
      loss_reason: {
        help: '丢单原因。将商机关闭为"失败"时必填。',
        label: '丢单原因',
        options: {
          price: '价格过高', competitor: '输给竞争对手', no_budget: '无预算',
          no_decision: '未决策', timing: '时机不合适', features: '功能缺失', other: '其他',
        },
      },
      loss_details: { label: '赢/丢单详情', help: '赢单或丢单原因的补充说明。' },
      // REQ-0006 — 资格评估、客户侧采购日程、商机叙述、业务线与状态变更审批。
      will_bid: { label: '是否投标', help: '我方是否打算投标。留空表示尚未决定。' },
      controllability: { label: '可控性', options: { high: '高', medium: '中', low: '低' } },
      priority: { label: '优先级', options: { high: '高', medium: '中', low: '低' } },
      deal_level: { label: '商机级别', options: { strategic: '战略级', key: '重点', standard: '普通' } },
      is_subcontracted: { label: '涉及分包' },
      subcontracting_note: { label: '分包说明' },
      customer_initiation_date: { label: '客户立项日期' },
      expected_tender_date: { label: '预计招标日期' },
      expected_signing_date: { label: '预计签约日期' },
      expected_tender_amount: { label: '预计招标金额' },
      expected_signing_amount: { label: '预计签约金额' },
      business_line: {
        label: '业务线',
        options: { product: '产品', services: '专业服务', consulting: '咨询服务', support: '运维支持', other: '其他' },
      },
      customer_background: { label: '客户简介' },
      project_background: { label: '项目背景' },
      risk_analysis: { label: '风险分析' },
      payment_terms: { label: '付款条款' },
      requested_status: { label: '申请变更状态', options: { closed_won: '赢单', closed_lost: '丢单' } },
      status_change_approval_status: {
        label: '状态变更审批',
        options: { not_required: '无需审批', pending: '审批中', approved: '已批准', rejected: '已驳回' },
      },
      // REQ-0006 第 11 步 — 立项审批。
      qualification_requested: {
        label: '申请立项审批',
        help: '勾选后提交立项审批。审批被驳回时会自动取消勾选；再次勾选即可重新申请。',
      },
      qualification_approval_status: {
        label: '立项审批',
        options: { not_required: '无需审批', pending: '审批中', approved: '已批准', rejected: '已驳回' },
      },
    },
    _views: {
      tender_this_quarter: {
        label: '本季度预计招标',
        bulkActions: OPPORTUNITY_BULK_DELETE,
        emptyState: {
          title: '本季度暂无预计招标的商机',
          message: '本标签页列出客户侧预计招标日期落在当前季度内的进行中商机。在商机上填写“预计招标日期”后，它就会出现在这里。',
        },
      },
      open_opportunities: { label: '进行中商机', bulkActions: OPPORTUNITY_BULK_DELETE },
      all_opportunities: { label: '全部商机', bulkActions: OPPORTUNITY_BULK_DELETE },
      pipeline_kanban: { label: '销售流水线' },
      close_date_calendar: { label: '预测日历' },
      deal_timeline: { label: '商机时间线' },
      deal_gallery: { label: '商机卡片' },
      my_open_deals: { label: '我的进行中商机', bulkActions: OPPORTUNITY_BULK_DELETE },
      stale_opportunities: { label: '⚠️ 停滞商机 · 按阶段停留时间排序', bulkActions: OPPORTUNITY_BULK_DELETE },
      closing_this_quarter: {
        label: '本季度待成交商机',
        bulkActions: OPPORTUNITY_BULK_DELETE,
        emptyState: {
          title: '本季度暂无待成交商机',
          message: '本标签页列出预计成交日期落在当前季度内、且处于承诺（Commit）或最佳可能（Best Case）的进行中商机。当前没有符合条件的记录——预计成交日期更晚的商机请见“进行中商机”标签页。',
        },
      },
    },
    _sections: {
      // Object-level section keys (opportunity.object.ts), used by record forms
      // and by the detail page, whose sections reference these groups (#1452)
      crm_forecast: { label: '阶段与预测' },
      basic: { label: '基本信息' },
      line_items: { label: '商机产品明细' },
      financials: { label: '财务信息' },
      sales_process: { label: '销售流程' },
      classification: { label: '分类' },
      campaign: { label: '营销活动' },
      notes: { label: '备注与下一步' },
      qualification: { label: '资格评估' },
      narrative: { label: '商机叙述' },
    },
    _actions: {
      ...activityActions,
      clone_opportunity: {
        label: '克隆商机',
        successMessage: '已创建「{{ result.name }}」，当前页面就是这份副本。',
      },
      submit_opportunity_approval: {
        label: '提交审批',
        description: '金额达到 100,000 的商机需审批，请在提交报价单前提交审批。',
        confirmText: '确认按当前金额提交审批？审批期间可以继续修改商机，审批以提交时的金额为准。',
        successMessage: '商机 {{ record.name }} 已提交审批。',
      },
      generate_quote: {
        label: '生成报价单',
        successMessage: '已根据商机创建报价单！',
      },
      mass_update_stage: {
        label: '更新阶段',
        successMessage: '阶段已更新。',
        params: {
          stage: {
            label: '新阶段',
            options: {
              prospecting: '寻找客户', qualification: '资格审查',
              needs_analysis: '需求分析', proposal: '提案',
              negotiation: '谈判',
            },
          },
        },
      },
    },
  },
  crm_forecast: {
    _validations: {
      period_end_after_start: {
        message: '周期结束必须晚于周期开始。',
      },
      period_end_matches_calendar_period: {
        message: '周期结束必须是该周期的最后一天——例如以 2026-07-01 开始的季度对应 2026-09-30，2026 年 8 月对应 2026-08-31。',
      },
      period_start_first_of_period: {
        message: '周期开始必须是该周期的第一天——例如 2026 年 8 月对应 2026-08-01。',
      },
      quarter_starts_on_quarter_boundary: {
        message: '季度预测的「周期起始」必须在季度边界上——1 月 1 日、4 月 1 日、7 月 1 日或 10 月 1 日。',
      },
      snapshot_amounts_non_negative: {
        message: '快照金额不能为负数。',
      },
    },
    label: '销售预测',
    pluralLabel: '销售预测',
    description: '按销售负责人定期记录的管道快照，用于收入预测',
    fields: {
      owner_id: { label: '负责人' },
      period: { label: '周期', options: { month: '月度', quarter: '季度' } },
      period_start: {
        label: '周期起始',
        help: '必须是所在周期的第一天——例如 2026 年 8 月对应 2026-08-01。季度预测还必须落在季度边界上：1 月 1 日、4 月 1 日、7 月 1 日或 10 月 1 日。',
      },
      period_end: {
        label: '周期截止',
        help: '通常根据"周期"和"周期起始"自动推算。如手动填写，必须是该周期的最后一天——例如起始为 2026-07-01 的季度对应 2026-09-30，2026 年 8 月对应 2026-08-31。',
      },
      period_label: { label: '周期标签', help: '易读的周期标签，例如"Q3 2026"或"Aug 2026"。留空时根据"周期"和"周期起始"自动生成。' },
      snapshot_date: { label: '快照日期', help: '本次快照的采集日期。' },
      source: {
        label: '来源',
        options: { scheduled: '定时快照', ai: 'AI 技能', manual: '手工录入' },
      },
      quota: { label: '配额' },
      pipeline_amount: { label: '管道金额', help: '本周期内所有预计结单的进行中商机金额合计（不限阶段）。' },
      best_case_amount: { label: '最佳情况', help: '预测类别为"最佳情况"或"承诺"的进行中商机。' },
      commit_amount: { label: '承诺金额', help: '预测类别为"承诺"的进行中商机（负责人已承诺）。' },
      closed_amount: { label: '已成交金额', help: '本周期内已赢单的金额。' },
      expected_amount: { label: '预期金额', help: '已成交 + 承诺——负责人合理预期能拿下的金额。' },
      attainment_pct: { label: '达成率（%）', help: '已成交 ÷ 配额 × 100。配额为正数之前显示 0%。' },
      coverage_ratio: { label: '覆盖倍数', help: '管道金额 ÷（配额 − 已成交）——判断剩余缺口是否有足够管道覆盖。配额已达成时显示 0。' },
      notes: { label: '备注' },
      display_title: { label: '显示名称' },
      owner_name: { label: '负责人姓名', help: '负责人的姓名，与用户记录保持一致。它是预测标题的一部分。' },
      seed_key: { label: '种子标识', help: '演示数据标识。仅由种子加载器写入；真实快照上始终为空。' },
    },
    _views: {
      all_forecasts: { label: '全部预测' },
      this_quarter_forecasts: {
        label: '本季度',
        emptyState: {
          title: '本季度尚无快照',
          message: '季度快照由每晚的预测扫描任务写入。在它为当前季度首次跑完之前，本视图为空——已结束的季度请见“全部”标签页。',
        },
      },
      my_forecast: { label: '我的预测' },
    },
    _sections: {
      basic: { label: '快照' },
      amounts: { label: '金额' },
      meta: { label: '来源' },
    },
  },
};

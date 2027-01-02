// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { TranslationData } from '@objectstack/spec/system';

/**
 * 简体中文 (zh-CN) — the marketing module's own translations: every row whose
 * target this package registers. Why they live here and not in the app
 * package's pack: `./index.ts`.
 */
export const zhCN: TranslationData = {
  // This package's name and description on Setup's package list (`packages.MANIFEST_ID`).
  packages: {
    'app.objectstack.hotcrm.marketing': {
      name: 'HotCRM 营销',
      description: 'HotCRM 营销模块——营销活动及其成员。',
    },
  },
  objects: {
    crm_campaign: {
      _validations: {
        end_not_before_start: {
          message: '结束日期不能早于开始日期',
        },
        actual_cost_within_budget: {
          message: '实际成本超出预算成本',
        },
      },
      label: '营销活动',
      pluralLabel: '营销活动',
      description: '市场营销活动与推广',
      fields: {
        campaign_code: { label: '活动代码' },
        name: { label: '活动名称' },
        type: {
          label: '类型',
          options: {
            email: '邮件营销', webinar: '线上研讨会', trade_show: '展会',
            conference: '行业会议', direct_mail: '直邮', social_media: '社交媒体',
            content: '内容营销', partner: '伙伴联合营销',
          },
        },
        status: {
          label: '状态',
          options: {
            planning: '规划中', in_progress: '进行中',
            completed: '已完成', aborted: '已中止',
          },
        },
        start_date: { label: '开始日期' },
        end_date: { label: '结束日期' },
        expected_revenue: { label: '预期收入' },
        description: { label: '描述' },
        channel: {
          label: '主要渠道',
          options: { digital: '数字渠道', social: '社交媒体', email: '邮件', events: '线下活动', partner: '合作伙伴' },
        },
        budgeted_cost: { label: '预算成本' },
        actual_cost: { label: '实际成本' },
        actual_revenue: { label: '实际收入' },
        target_size: { label: '目标人数', help: '目标线索/联系人数量' },
        num_sent: { label: '发送数量' },
        num_responses: { label: '响应数量' },
        num_leads: { label: '线索数量' },
        num_converted_leads: { label: '已转化线索数' },
        num_opportunities: { label: '已创建商机数' },
        num_won_opportunities: { label: '已赢得商机' },
        response_rate: { label: '响应率（%）' },
        roi: { label: '投资回报率（%）' },
        owner_id: { label: '活动负责人' },
        landing_page_url: { label: '着陆页' },
        is_active: { label: '是否启用' },
      },
      _sections: {
        basic: { label: '活动信息' },
        schedule: { label: '日程安排' },
        budget: { label: '预算与投资回报' },
        metrics: { label: '效果数据' },
        assignment: { label: '归属' },
        assets: { label: '活动素材' },
      },
      _views: {
        all_campaigns: { label: '全部营销活动' },
        campaign_gantt: { label: '活动排期' },
        campaign_calendar: { label: '活动日历' },
        campaign_timeline: { label: '营销时间线' },
      },
      _actions: {
        enroll_leads: { label: '批量加入成员' },
      },
    },
    crm_campaign_member: {
      _validations: {
        lead_or_contact_required: {
          message: '营销活动成员必须关联线索或联系人之一',
        },
        lead_and_contact_exclusive: {
          message: '营销活动成员只能关联线索或联系人之一，不能同时关联两者',
        },
      },
      // 「营销活动成员」, not 「活动成员」: this object's master is `crm_campaign`
      // (营销活动), while 「活动」 is already this pack's label for `crm_event` and
      // 「活动参与者」 its child `crm_event_attendee`. Dropping 「营销」 put a
      // marketing object inside the calendar family's name space (#810).
      label: '营销活动成员',
      pluralLabel: '营销活动成员',
      description: '营销活动所触达的线索与联系人及其响应状态',
      fields: {
        member_number: { label: '成员编号' },
        crm_campaign: { label: '营销活动' },
        crm_lead: { label: '线索', help: '成员加入时身份为线索的，记录在此' },
        crm_contact: { label: '联系人', help: '成员为已有联系人的，记录在此' },
        status: {
          label: '状态',
          options: {
            sent: '已发送', responded: '已响应',
            converted: '已转化', unsubscribed: '已退订',
          },
        },
        added_date: { label: '加入时间' },
        response_date: { label: '响应时间' },
        has_responded: { label: '已响应' },
      },
      _sections: {
        basic: { label: '基本信息' },
        response: { label: '响应跟踪' },
      },
      _actions: {
        mark_responded: {
          label: '标记为已响应',
          successMessage: '已记录该营销活动成员的响应。',
        },
      },
    },
  },
  apps: {
    crm_marketing: {
      label: '营销',
      description: '营销活动及其触达的线索、联系人和客户',
      navigation: {
        group_audience: { label: '受众' },
        group_work: { label: '我的工作' },
        group_reports: { label: '报表' },
        group_help: { label: '帮助' },
        nav_approval_requests: { label: '待我审批' },
        nav_campaign: { label: '营销活动' },
        nav_help_marketing: { label: '营销手册' },
      },
    },
  },
  hooks: {
    campaign_validation: {
      refusals: {
        VALIDATION_FAILED: {
          message: '营销活动的开始日期（{{start}}）不能晚于结束日期（{{end}}）。',
          reasons: {
            in_progress_dates: { message: '营销活动必须同时填写开始日期和结束日期，才能设为“进行中”。' },
          },
        },
      },
    },
    campaign_member_enrollment_gate: {
      refusals: {
        VALIDATION_FAILED: {
          message: '所选营销活动未开放报名，或已不存在：只有“规划中”或“进行中”的营销活动可以加入成员。没有人被加入。',
          reasons: {
            named: { message: '{{campaign}}未开放报名，或已不存在：只有“规划中”或“进行中”的营销活动可以加入成员。没有人被加入。' },
          },
        },
        FORBIDDEN: {
          message: '{{lead}}已拒收邮件，因此这个线索没有加入营销活动。',
          reasons: {
            contact: { message: '这个联系人已拒收邮件，因此这个联系人没有加入营销活动。' },
            contact_named: { message: '{{contact}}已拒收邮件，因此这个联系人没有加入营销活动。' },
          },
        },
      },
    },
    campaign_member_enrollment_gate_update: {
      refusals: {
        VALIDATION_FAILED: {
          message: '所选营销活动未开放报名，或已不存在：只有“规划中”或“进行中”的营销活动可以加入成员。没有人被加入。',
          reasons: {
            named: { message: '{{campaign}}未开放报名，或已不存在：只有“规划中”或“进行中”的营销活动可以加入成员。没有人被加入。' },
          },
        },
        FORBIDDEN: {
          message: '{{lead}}已拒收邮件，因此这个线索没有加入营销活动。',
          reasons: {
            contact: { message: '这个联系人已拒收邮件，因此这个联系人没有加入营销活动。' },
            contact_named: { message: '{{contact}}已拒收邮件，因此这个联系人没有加入营销活动。' },
          },
        },
      },
    },
    campaign_member_unique: {
      refusals: {
        DUPLICATE_VALUE: { message: '{{ person }} 已是 {{ campaign }} 的成员。请打开已有的那条成员记录，不要再添加一条。' },
      },
    },
    campaign_member_unique_update: {
      refusals: {
        DUPLICATE_VALUE: { message: '{{ person }} 已是 {{ campaign }} 的成员。请打开已有的那条成员记录，不要再添加一条。' },
      },
    },
  },
  flows: {
    campaign_enrollment: {
      label: '将成员加入营销活动',
      successMessage: '营销活动成员加入已完成。',
      refusals: {
        end_refused: {
          message:
            '有 {{refusedCount}} 人被拒绝加入：新加入 {{enrolledCount}} 人，已是成员 {{alreadyCount}} 人，因拒收邮件或没有邮箱地址而跳过 {{skippedCount}} 人，被拒绝 {{refusedCount}} 人。被拒绝的人没有加入营销活动；流程运行日志记录了每个人被拒绝的原因。',
        },
        refuse_not_open: {
          message:
            '这个营销活动未开放报名，或已不存在：只有“规划中”或“进行中”的营销活动可以加入成员。没有人被加入。',
        },
      },
      screens: {
        screen_1: {
          title: '加入条件',
          fields: {
            memberSource: { label: '加入的成员类型', options: { leads: '线索', contacts: '联系人' } },
            leadStatus: { label: '加入以下状态的线索', options: { new: '新建', contacted: '已联系', qualified: '已确认' } },
            contactDepartment: {
              label: '加入以下部门的联系人',
              options: { executive: '管理层', sales: '销售部', marketing: '市场部', engineering: '工程部', support: '支持部', finance: '财务部', hr: '人力资源', operations: '运营部' },
            },
          },
        },
        confirm: {
          title: '确认加入',
          description: '将有 {{enrollCount}} 人新加入{{ campaignRecord.name }}，已是成员 {{alreadyCount}} 人，因拒收邮件或没有邮箱地址而跳过 {{skippedCount}} 人。目前还没有加入任何人。在此期间被别人加入的人不会被重复加入。每次运行最多加入 1000 人；要加入更多人，请再运行一次。',
          fields: { confirmChoice: { label: '接下来', options: { enroll: '确认：把他们加入营销活动', back: '返回：修改条件' } } },
        },
        nobody: {
          title: '没有可加入的人',
          description: '没有人可以加入{{ campaignRecord.name }}：已是成员 {{alreadyCount}} 人，因拒收邮件或没有邮箱地址而跳过 {{skippedCount}} 人。点击“下一步”返回修改条件。',
        },
        result: {
          title: '加入结果',
          description: '新加入营销活动 {{enrolledCount}} 人，已是成员 {{alreadyCount}} 人，因拒收邮件或没有邮箱地址而跳过 {{skippedCount}} 人。',
          fields: { campaignLink: { label: '营销活动' } },
        },
      },
    },
    campaign_lead_member_enroll: {
      refusals: {
        refuse_campaign_not_open: {
          message:
            '{{ campaignRecord.name | default: "所选营销活动" }}未开放报名，或已不存在：只有“规划中”或“进行中”的营销活动可以加入成员。没有人被加入。',
        },
        refuse_lead_opted_out: {
          message: '{{ leadRecord.full_name }}已拒收邮件，因此这个线索没有加入营销活动。',
        },
      },
    },
    campaign_contact_member_enroll: {
      refusals: {
        refuse_campaign_not_open: {
          message:
            '{{ campaignRecord.name | default: "所选营销活动" }}未开放报名，或已不存在：只有“规划中”或“进行中”的营销活动可以加入成员。没有人被加入。',
        },
        refuse_contact_opted_out: {
          message: '{{ contactRecord.full_name | default: "这个联系人" }}已拒收邮件，因此这个联系人没有加入营销活动。',
        },
      },
    },
  },
  books: {
    crm_marketing_manual: {
      label: 'HotCRM 营销手册',
      description: '营销活动：各项数字统计的是什么，以及哪些环节会自动运行。',
      groups: {
        marketing: { label: '营销活动' },
      },
    },
  },
};

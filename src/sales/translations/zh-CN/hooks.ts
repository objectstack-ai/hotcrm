// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { TranslationData } from '@objectstack/spec/system';
import { restoredLinkRefusals } from './restored-link';
import { sellerCompanyRefusals } from './seller-company';

/**
 * 简体中文 (zh-CN) — the Sales hooks' refusal sentences (#2496).
 *
 * Keyed `hooks.<hook>.refusals.<CODE>[.reasons.<REASON>].message`, one entry
 * per sentence the hook's `refusals` catalogue declares; the English sentence
 * is the declared message itself. `test/hook-refusal-catalogue.test.ts` holds
 * every declared sentence to a translation here, with only declared holes.
 */
export const hooks: NonNullable<TranslationData['hooks']> = {
  account_protection: {
    refusals: {
      VALIDATION_FAILED: {
        message: '网站必须以 http:// 或 https:// 开头。',
        reasons: {
          annual_revenue: {
            message: '年营收必须大于或等于 0。',
          },
          converted_from_lead: {
            message: '来源线索只能由“转化线索”在创建客户时填写。请留空；这个客户会作为新客户提交审批。',
          },
        },
      },
      DELETE_RESTRICTED: {
        message: '无法删除客户：仍有 1 个商机（无论是否已关闭）引用它。请先删除这个商机，或把客户标记为不活跃，以代替删除。',
        reasons: {
          opportunities: {
            message: '无法删除客户：仍有 {{count}} 个商机（无论是否已关闭）引用它。请先删除这些商机，或把客户标记为不活跃，以代替删除。',
          },
          contract: {
            message: '无法删除客户：仍有 1 份已激活的合同引用它。请先终止或转移这份合同。',
          },
          contracts: {
            message: '无法删除客户：仍有 {{count}} 份已激活的合同引用它。请先终止或转移这些合同。',
          },
        },
      },
    },
  },
  contact_integrity: {
    refusals: {
      DUPLICATE_VALUE: {
        message: '已有另一个联系人使用邮箱 {{email}}。',
        reasons: {
          named: {
            message: '已有另一个联系人（{{contact}}）使用邮箱 {{email}}。',
          },
        },
      },
      DELETE_RESTRICTED: {
        message: '联系人{{contact}}仍被{{opportunities}} 个未结商机、{{quotes}} 个未结报价单和{{contracts}} 份有效合同引用，因此不能删除；它所属的客户也不能删除，因为删除客户会同时删除其联系人。要释放这个联系人，请关闭每个未结商机，或为其指定其他主要联系人；为每个未结报价单指定其他联系人，或将其拒绝；为每份合同指定其他主要联系人（合同结束后仍保留其主要联系人）。',
        reasons: {
          opportunities: {
            message: '联系人{{contact}}仍被{{opportunities}} 个未结商机引用，因此不能删除；它所属的客户也不能删除，因为删除客户会同时删除其联系人。要释放这个联系人，请关闭每个未结商机，或为其指定其他主要联系人。',
          },
          quotes: {
            message: '联系人{{contact}}仍被{{quotes}} 个未结报价单引用，因此不能删除；它所属的客户也不能删除，因为删除客户会同时删除其联系人。要释放这个联系人，请为每个未结报价单指定其他联系人，或将其拒绝。',
          },
          contracts: {
            message: '联系人{{contact}}仍被{{contracts}} 份有效合同引用，因此不能删除；它所属的客户也不能删除，因为删除客户会同时删除其联系人。要释放这个联系人，请为每份合同指定其他主要联系人（合同结束后仍保留其主要联系人）。',
          },
          opportunities_quotes: {
            message: '联系人{{contact}}仍被{{opportunities}} 个未结商机和{{quotes}} 个未结报价单引用，因此不能删除；它所属的客户也不能删除，因为删除客户会同时删除其联系人。要释放这个联系人，请关闭每个未结商机，或为其指定其他主要联系人；为每个未结报价单指定其他联系人，或将其拒绝。',
          },
          opportunities_contracts: {
            message: '联系人{{contact}}仍被{{opportunities}} 个未结商机和{{contracts}} 份有效合同引用，因此不能删除；它所属的客户也不能删除，因为删除客户会同时删除其联系人。要释放这个联系人，请关闭每个未结商机，或为其指定其他主要联系人；为每份合同指定其他主要联系人（合同结束后仍保留其主要联系人）。',
          },
          quotes_contracts: {
            message: '联系人{{contact}}仍被{{quotes}} 个未结报价单和{{contracts}} 份有效合同引用，因此不能删除；它所属的客户也不能删除，因为删除客户会同时删除其联系人。要释放这个联系人，请为每个未结报价单指定其他联系人，或将其拒绝；为每份合同指定其他主要联系人（合同结束后仍保留其主要联系人）。',
          },
          all: {
            message: '联系人{{contact}}仍被{{opportunities}} 个未结商机、{{quotes}} 个未结报价单和{{contracts}} 份有效合同引用，因此不能删除；它所属的客户也不能删除，因为删除客户会同时删除其联系人。要释放这个联系人，请关闭每个未结商机，或为其指定其他主要联系人；为每个未结报价单指定其他联系人，或将其拒绝；为每份合同指定其他主要联系人（合同结束后仍保留其主要联系人）。',
          },
        },
      },
    },
  },
  // Change orders (hotcrm#2809).
  contract_change_open: {
    refusals: {
      VALIDATION_FAILED: {
        message: "变更单用于变更已激活的合同。这份合同未激活。",
        reasons: {
          open: { message: "这份合同已有一张未完结的变更单。请等它审批完或生效，或先撤回、作废它，再新建。" },
          termination_terms: { message: '终止不变更任何条款。请把新金额、取订单金额、新结束日期和新付款条款留空。' },
          nothing: { message: "变更单要变更金额、结束日期或付款条款。请至少给出一项与合同不同的新条款。" },
          order_value: { message: "订单合同的金额就是订单金额：请选择“取订单金额”，不要手工填写金额。" },
          not_order: { message: "“取订单金额”只适用于订单合同。请直接填写新金额。" },
        },
      },
      FORBIDDEN: { message: "只有合同负责人、销售经理或管理员可以为它新建变更单。" },
    },
  },
  contract_change_progress: {
    refusals: {
      RECORD_LOCKED: {
        message: "变更单保持提交时的条款不变。请撤回、驳回或作废它，再新建一张。",
        reasons: {
          not_approved: { message: "变更单审批通过后才能上传补充协议。" },
          attached: { message: '这张变更单已有补充协议，不能替换。' },
          order_moved: { message: "这张变更单审批通过后，订单金额又变了。请作废它，用“取订单金额”新建一张变更单。" },
        },
      },
      FORBIDDEN: {
        message: "变更单的状态由审批、上传补充协议和作废推进。",
        reasons: {
          void: { message: "只有提交人或销售经理可以作废变更单。" },
          upload: { message: "只有提交人、合同负责人、销售经理或管理员可以上传补充协议。" },
        },
      },
    },
  },
  contract_change_effect: {
    refusals: {
      VALIDATION_FAILED: {
        message: "框架协议的合同金额不能低于该合同下已开票的金额（{{invoiced}}）与开票申请占用金额（{{requested}}）之和。请先作废或更正发票、撤回或取消开票申请，或把合同金额设为不低于两者之和。",
        reasons: {
          below_received: { message: "框架协议的合同金额不能低于该合同下已回款的金额（{{received}}）。请先处理多收的款项，或把合同金额设为不低于该金额。" },
        },
      },
    },
  },
  // Contract approval (hotcrm#3086).
  contract_approval_status: {
    refusals: {
      FORBIDDEN: {
        message: '合同状态不能手工设置：“提交审批”“退回草稿”和“终止”推进它，审批决定它，上传签署副本会激活它。',
        reasons: {
          insert: { message: '新合同从草稿开始。准备好后再提交审批。' },
          approval: { message: '只有审批通过后，合同才会进入待签署。请提交审批。' },
          activate: { message: '审批通过、合同处于待签署后，上传签署副本即可激活合同。' },
          reason_field: { message: '只有管理员可以手工设置状态，需使用“设置状态”并填写原因。' },
          terminate: { message: '已激活的合同只能经审批终止：请点击“终止”并填写原因。生成的变更单审批通过后，合同即终止。如果您看不到这个按钮，请联系合同负责人或销售经理。' },
          termination_reason: { message: '终止原因由“终止”写入，之后不能修改。' },
          locked: { message: '销售代表只能在合同是草稿时编辑它。提交后由审批决定；激活后只能用“变更”或“终止”，两者都会生成变更单提交审批。' },
        },
      },
      VALIDATION_FAILED: {
        message: '请填写手工设置状态的原因。',
        reasons: { termination_reason: { message: '请填写终止合同的原因。' } },
      },
      RECORD_LOCKED: { message: '这份合同已审批通过，正在等待签署，条款已锁定。如需修改，请先退回草稿，再重新提交审批。' },
    },
  },
  // The contract's form, an order contract's value and Change (#2804).
  contract_form_and_change: {
    refusals: {
      FORBIDDEN: {
        message: '订单合同只能在订单上用“起草合同”生成。请选择框架协议或其他。',
        reasons: {
          change_order: { message: '合同的变更内容只能由已生效的变更单写入。请用“变更”生成变更单：审批通过并在变更单上上传补充协议后，合同才会改变。' },
        },
      },
      RECORD_LOCKED: {
        message: '订单合同的金额就是订单金额：请修改订单，草稿合同会随之更新。',
        reasons: {
          form: { message: '合同形式只能在草稿时选择，订单合同始终是订单合同。' },
          contract_value: { message: '已激活合同的合同金额只能通过变更单修改：请用“变更”生成变更单，审批通过并上传补充协议后生效。' },
          end_date: { message: '已激活合同的结束日期只能通过变更单修改：请用“变更”生成变更单，审批通过并上传补充协议后生效。' },
          payment_terms: { message: '已激活合同的付款条款只能通过变更单修改：请用“变更”生成变更单，审批通过并上传补充协议后生效。' },
          start_date: { message: '已激活合同的开始日期以签署的合同为准，不能直接修改，只能通过变更单修改：请用“变更”生成变更单，审批通过并上传补充协议后生效。' },
          contract_term_months: { message: '已激活合同的合同期限（月）以签署的合同为准，不能直接修改，只能通过变更单修改：请用“变更”生成变更单，审批通过并上传补充协议后生效。' },
          billing_frequency: { message: '已激活合同的计费周期以签署的合同为准，不能直接修改，只能通过变更单修改：请用“变更”生成变更单，审批通过并上传补充协议后生效。' },
          contract_type: { message: '已激活合同的合同类型以签署的合同为准，不能直接修改，只能通过变更单修改：请用“变更”生成变更单，审批通过并上传补充协议后生效。' },
          special_terms: { message: '已激活合同的特殊条款以签署的合同为准，不能直接修改，只能通过变更单修改：请用“变更”生成变更单，审批通过并上传补充协议后生效。' },
          crm_account: { message: '已激活合同的所属客户以签署的合同为准，不能直接修改，只能通过变更单修改：请用“变更”生成变更单，审批通过并上传补充协议后生效。' },
          signed_date: { message: '已激活合同的签署日期以签署的合同为准，不能直接修改，只能通过变更单修改：请用“变更”生成变更单，审批通过并上传补充协议后生效。' },
          signed_by: { message: '已激活合同的签署人以签署的合同为准，不能直接修改，只能通过变更单修改：请用“变更”生成变更单，审批通过并上传补充协议后生效。' },
          signed_copy: { message: '已激活合同的签署副本就是签署的合同，不能替换：补充协议请上传在变更单上。请用“变更”生成变更单，审批通过并上传补充协议后生效。' },
          expired: { message: '已过期的合同按签署时的内容保留在记录中：条款、客户和签署信息都不能修改。续约请新建合同。' },
        },
      },
      VALIDATION_FAILED: {
        message: '变更单生效需要变更原因和新上传的补充协议。',
        reasons: {
          not_activated: { message: '变更单只适用于已激活的合同，这份合同目前不是“已激活”状态。' },
          order_value: { message: '订单合同的变更不填写金额：选择“取订单金额”以取订单金额。' },
        },
      },
    },
  },
  contract_validation: {
    refusals: {
      VALIDATION_FAILED: {
        message: '合同期限（{{term}} 个月）与日期范围不符（从 {{start}} 到 {{end}} 为 {{calc}} 个月）。',
        reasons: {
          end_before_start: { message: '结束日期（{{end}}）早于开始日期（{{start}}）。请选择晚于开始日期的结束日期。' },
        },
      },
    },
  },
  // A person's delete of an Activated or Expired contract (#2875).
  contract_delete_guard: {
    refusals: {
      RECORD_LOCKED: {
        message: '合同“{{contract}}”已激活，因此不能删除。请先终止它。',
        reasons: {
          expired: { message: '合同“{{contract}}”已过期，因此不能删除：已过期的合同会保留在记录中。' },
          submitted: { message: '合同“{{contract}}”已提交过审批，因此不能删除：提交过的合同会保留在记录中。请改为终止它。' },
          not_draft: { message: '合同“{{contract}}”不是草稿，因此不能删除：只有从未提交审批的草稿可以删除。' },
        },
      },
    },
  },
  event_do_not_call_guard: {
    refusals: {
      FORBIDDEN: {
        message: '这个线索已标记为“禁止致电”，因此不能为其安排电话。如果电话已经打过，请记录为已举行；也可以改为预约会议，或先在记录上取消“禁止致电”。',
        reasons: {
          contact: {
            message: '这个联系人已标记为“禁止致电”，因此不能为其安排电话。如果电话已经打过，请记录为已举行；也可以改为预约会议，或先在记录上取消“禁止致电”。',
          },
        },
      },
    },
  },
  event_attendee_unique: {
    refusals: {
      DUPLICATE_VALUE: { message: '{{ person }} 已是 {{ event }} 的参与者。请打开已有的那条参与者记录，不要再添加一条。' },
    },
  },
  task_completion: {
    refusals: {
      VALIDATION_FAILED: {
        message: '提醒时间（{{reminder}}）晚于截止日期（{{due}}）；提醒应在截止之前触发。',
      },
    },
  },
  task_do_not_call_guard: {
    refusals: {
      FORBIDDEN: {
        message: '这个线索已标记为“禁止致电”，因此不能为其安排电话任务。如果电话已经打过，请记录一条已完成的电话；也可以选择非电话的任务类型，或先在记录上取消“禁止致电”。',
        reasons: {
          contact: {
            message: '这个联系人已标记为“禁止致电”，因此不能为其安排电话任务。如果电话已经打过，请记录一条已完成的电话；也可以选择非电话的任务类型，或先在记录上取消“禁止致电”。',
          },
        },
      },
    },
  },
  opportunity_lifecycle: {
    refusals: {
      RECORD_LOCKED: {
        message: '这个商机的状态变更需要审批：请改为设置“申请变更状态”（以及赢单或丢单原因）。申请获批后阶段才会生效。',
        reasons: {
          qualification_stage: {
            message: '这个商机需要先通过立项审批：请勾选“申请立项审批”。获批后才能修改阶段。',
          },
          qualification_requested_status: {
            message: '这个商机需要先通过立项审批：请勾选“申请立项审批”。获批后才能修改申请变更状态。',
          },
          qualification_both: {
            message: '这个商机需要先通过立项审批：请勾选“申请立项审批”。获批后才能修改阶段和申请变更状态。',
          },
          large_create: {
            message: '金额达到 {{amount}} 的商机需审批通过后才能成交。请在未结阶段创建并提交审批。只有管理员可以直接创建已成交的商机。',
          },
          large_pending: { message: '金额达到 {{amount}} 的商机需审批通过后才能成交。' },
          large_rejected: { message: '金额达到 {{amount}} 的商机需审批通过后才能成交。' },
          large_unsent: { message: '金额达到 {{amount}} 的商机需审批通过后才能成交。' },
          bulk_raise_unrecorded: {
            message: '这笔已批准商机的批准金额尚未记录，不能通过批量更新提高它的金额（{{value}}）。请在商机本身上修改。',
          },
          large_above_approved: { message: '商机金额已超过批准金额，请重新提交审批。' },
          large_stage: { message: '该商机需审批通过后才能进入此阶段。' },
          closed_won: {
            message: '商机{{name}}已关闭（成交）；只能修改它的描述和下一步。',
          },
          closed_lost: {
            message: '商机{{name}}已关闭（失败）；只能修改它的描述和下一步。',
          },
        },
      },
      VALIDATION_FAILED: {
        message: '成交概率 (%) 随阶段而定，不能单独设置。请不要填写它，或把商机移到相符的阶段。',
        reasons: {
          submit_closed: { message: '已关闭的商机不能提交审批。' },
          submit_under_line: { message: '金额低于 {{amount}} 的商机无需审批。' },
          submit_pending: { message: '该商机已在审批中。' },
          submit_approved: { message: '该商机已按 {{approved}} 获批，当前金额未超过批准金额。' },
          submit_other_pending: { message: '该商机有立项审批或状态变更审批正在进行，请在该审批有结果后再提交审批。' },
        },
      },
    },
  },
  // The account-approval gate on a new order and a new contract (hotcrm#2981): names no account.
  sales_order_account_approval: {
    refusals: {
      VALIDATION_FAILED: {
        message: '该客户尚未通过客户审批，暂不能创建订单。请联系审批人在审批中心处理后再试。',
        reasons: {
          account_rejected: { message: '该客户的审批已被驳回，请修改客户信息后重新提交审批。' },
        },
      },
    },
  },
  contract_account_approval: {
    refusals: {
      VALIDATION_FAILED: {
        message: '该客户尚未通过客户审批，暂不能创建合同。请联系审批人在审批中心处理后再试。',
        reasons: {
          account_rejected: { message: '该客户的审批已被驳回，请修改客户信息后重新提交审批。' },
        },
      },
    },
  },
  opportunity_account_capability: {
    refusals: {
      VALIDATION_FAILED: {
        message: '不能在这个客户下新建商机：它的商务能力是“仅结算”，只能用于开票和收款，不能再登记新业务。请选择其他客户，或先把这个客户的商务能力改为“完整”。',
      },
    },
  },
  // The closed-won activation task's title (#2522); the private title names no deal.
  opportunity_promote_account: {
    texts: {
      activation_named: { message: '激活新客户：商机{{ opportunity }}' },
      activation_private: { message: '激活新客户（私密商机）' },
      activation_untitled: { message: '激活新客户' },
    },
  },
  lead_automation: {
    texts: {
      follow_up_named: { message: '跟进已确认线索：{{ lead }}' },
      follow_up_untitled: { message: '跟进已确认线索' },
    },
    refusals: {
      RECORD_LOCKED: {
        message: '已转化线索{{lead}}只能修改描述和备注。请在转化生成的记录上修改。',
        reasons: {
          convert_pending: {
            message: '无法转化线索{{lead}}：它的转化仍在等待审批。审批人批准后才能转化，线索上的“转化审批”字段会显示进度。',
          },
          convert_rejected: {
            message: '无法转化线索{{lead}}：它的转化已被驳回。审批人批准后才能转化，线索上的“转化审批”字段会显示进度。',
          },
        },
      },
    },
  },
  // The order's line lock, header amount lock (#2826), delete guard (#2862) and line fill (REQ-0010, hotcrm#2555).
  sales_order_workflow: {
    refusals: {
      RECORD_LOCKED: {
        message: '订单{{order}}已确认，因此不能再添加、修改或删除它的订单行。请先点击「退回草稿」再修改。',
        reasons: {
          completed: {
            message: '订单{{order}}已完成，因此不能再添加、修改或删除它的订单行。',
          },
          cancelled: {
            message: '订单{{order}}已取消，因此不能再添加、修改或删除它的订单行。',
          },
          in_approval: {
            message: '订单{{order}}正在审批中，因此不能再添加、修改或删除它的订单行。请撤回审批后再修改。',
          },
          amount_confirmed: {
            message: '订单{{order}}已确认，因此不能再修改它的金额。请先点击「退回草稿」。',
          },
          amount_completed: {
            message: '订单{{order}}已完成，因此不能再修改它的金额。',
          },
          amount_cancelled: {
            message: '订单{{order}}已取消，因此不能再修改它的金额。',
          },
          amount_in_approval: {
            message: '订单{{order}}正在审批中，因此不能再修改它的金额。请先撤回审批。',
          },
          seller_confirmed: { message: '订单{{order}}已确认，因此不能再修改它的卖方公司。请先点击「退回草稿」。' },
          seller_completed: { message: '订单{{order}}已完成，因此不能再修改它的卖方公司。' },
          seller_cancelled: { message: '订单{{order}}已取消，因此不能再修改它的卖方公司。' },
          seller_in_approval: { message: '订单{{order}}正在审批中，因此不能再修改它的卖方公司。请先撤回审批。' },
          delete_confirmed: {
            message: '订单{{order}}已确认，因此不能删除。请先点击「退回草稿」或「取消订单」。',
          },
          delete_completed: {
            message: '订单{{order}}已完成，因此不能删除：已完成的订单会保留在记录中。',
          },
          delete_in_approval: {
            message: '订单{{order}}正在审批中，因此不能删除。请先撤回审批。',
          },
          contract_in_approval: { message: '订单{{order}}的合同正在审批中，订单行不能再新增、修改或删除。请等待合同审批，或撤回合同审批。' },
          amount_contract_in_approval: { message: '订单{{order}}的合同正在审批中，订单金额不能再修改。请等待合同审批，或撤回合同审批。' },
          seller_contract_in_approval: { message: '订单{{order}}的合同正在审批中，订单的卖方公司不能再修改。请等待合同审批，或撤回合同审批。' },
        },
      },
      VALIDATION_FAILED: {
        message: '订单{{order}}有订单行，因此它的小计是各订单行之和，不能手工填写。请改为修改订单行。',
      },
    },
  },
  sales_order_line_fill: {
    refusals: {
      VALIDATION_FAILED: {
        message: '请为这一行填写销售单价，或选择一个产品以采用它的标价。',
      },
    },
  },
  // Which company may be named as the seller (hotcrm#3066).
  sales_order_seller_company: sellerCompanyRefusals,
  contract_seller_company: sellerCompanyRefusals,
  // A settled record takes back only the link a delete took from it (hotcrm#3192).
  opportunity_restored_link: restoredLinkRefusals,
  lead_restored_link: restoredLinkRefusals,
  // Which contract a person may link an order to (hotcrm#2917).
  sales_order_contract_link: {
    refusals: {
      VALIDATION_FAILED: {
        message: '合同{{contract}}不能关联到这张订单。只能选择同一客户、已激活的框架协议：请另选一份，或清空关联合同。',
      },
    },
  },
  sales_order_total_rollup: {
    refusals: {
      RECORD_LOCKED: {
        message: '订单{{order}}已确认，因此不能再添加、修改或删除它的订单行。请先点击「退回草稿」再修改。',
        reasons: {
          completed: {
            message: '订单{{order}}已完成，因此不能再添加、修改或删除它的订单行。',
          },
          cancelled: {
            message: '订单{{order}}已取消，因此不能再添加、修改或删除它的订单行。',
          },
          in_approval: {
            message: '订单{{order}}正在审批中，因此不能再添加、修改或删除它的订单行。请撤回审批后再修改。',
          },
        },
      },
    },
  },
  // An order with no contract is confirmed through its approval (hotcrm#3090).
  sales_order_approval_status: {
    refusals: {
      FORBIDDEN: {
        message: '订单{{order}}没有合同，需要审批后才能确认：请点击「确认订单」提交审批。',
        reasons: {
          insert: { message: '新订单从草稿开始。准备好后再确认。' },
          in_approval: { message: '订单{{order}}正在审批中：审批会确认它或把它退回草稿。如需现在修改，请撤回审批。' },
          contract: { message: '订单{{order}}挂在合同下，无需单独审批：请点击「确认订单」。' },
          contract_pending: { message: '订单{{order}}的订单合同尚未审批通过。请等待合同审批通过后再确认订单。' },
          contract_amount: { message: '订单{{order}}的总金额与合同金额不一致。请把合同退回草稿（草稿合同会取订单金额），重新提交审批，然后再确认订单。' },
          contract_change: { message: '订单{{order}}的总金额与已激活合同的金额不一致。请按这个金额提交合同变更，变更审批通过后即可确认订单。' },
          contract_closed: { message: '订单{{order}}的订单合同已过期或已终止，不能确认。' },
          agreement_pending: { message: '订单{{order}}随由它起草的框架协议一起审批，而该协议尚未审批通过。请等待协议审批通过后再确认订单。' },
        },
      },
    },
    texts: {
      submitted: { message: '订单{{order}}需要审批，因此已提交审批而不是直接确认。审批原因见订单；审批通过后即确认。' },
    },
  },
};

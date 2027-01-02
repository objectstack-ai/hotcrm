// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { TranslationData } from '@objectstack/spec/system';
import { OWNER_FILL_LIMIT } from '../flows/billing-owner-fill.flow';
import { sellerCompanyRefusals } from '../../sales/translations/zh-CN/seller-company';

/**
 * 简体中文 (zh-CN) — the Order to Cash module's own translations: every row whose
 * target this package registers. Why they live here and not in the app
 * package's pack: `./index.ts`.
 */
export const zhCN: TranslationData = {
  // This package's name and description on Setup's package list (`packages.MANIFEST_ID`).
  packages: {
    'app.objectstack.hotcrm.o2c': {
      name: 'HotCRM 订单与回款',
      description: 'HotCRM 订单与回款模块——合同上的回款计划、发票和回款状态。',
    },
  },
  hooks: {
    // Voiding a paper invoice (hotcrm#3141): when it is registered, and a voided invoice stays voided.
    invoice_void_guard: {
      refusals: {
        FORBIDDEN: {
          message: '这张发票已作废，只有管理员可以修改它的状态。',
          reasons: {
            controller_only: { message: '开票次月只有财务主管可以补登作废。' },
          },
        },
        VALIDATION_FAILED: {
          message: '纸质发票须在开票当月登记作废，或由财务主管在次月补登。这张发票已不能作废，请申请红冲。',
          reasons: {
            late_details: { message: '开票次月补登作废，请填写补登原因，并勾选「已于开票当月在税务系统作废」。' },
          },
        },
      },
    },
    // Red reversal (hotcrm#3059): the invoice's status guard and the request's insert rule.
    invoice_red_reversal_guard: {
      refusals: {
        FORBIDDEN: {
          message: '发票红冲须通过「申请红冲」发起并经审批，发票状态随红冲申请变化。',
          reasons: {
            register_reversal: { message: '红冲由财务在红冲申请审批通过后，通过「登记红冲」登记。' },
            in_progress: { message: '这张发票正在红冲中，红冲申请处理完之前不能作废或改回。' },
            reversed: { message: '这张发票已红冲，状态不能再改。' },
          },
        },
      },
    },
    invoice_reversal_open: {
      refusals: {
        VALIDATION_FAILED: {
          message: '只有已开具的发票才能红冲，已作废的发票不能红冲。',
          reasons: {
            in_progress: { message: '这张发票已在红冲中。请等待审批结果，或等待财务登记红冲。' },
            reversed: { message: '这张发票已经红冲。' },
          },
        },
      },
    },
    // Registering invoices against a request (hotcrm#3057).
    invoice_request_register: {
      refusals: {
        VALIDATION_FAILED: {
          message: '只有「待开票」或「部分开票」的开票申请才能登记发票。',
          reasons: {
            over_request: {
              message: '这张发票的价税合计（{{amount}}）超过了所属开票申请尚未登记的金额（{{unregistered}}）。请把它减少到不超过该金额。',
            },
          },
        },
      },
    },
    invoice_line_cap: {
      refusals: {
        VALIDATION_FAILED: {
          message: '这张发票的明细合计将超过所属开票申请尚未登记的金额。请减少这一行。',
          reasons: {
            over_request: {
              message: '这张发票的明细合计将为 {{amount}}，超过了所属开票申请尚未登记的金额（{{unregistered}}）。请把这一行减少到不超过该金额。',
            },
          },
        },
      },
    },
    // Which company may be named as the seller (hotcrm#3066).
    invoice_request_seller_company: sellerCompanyRefusals,
    invoice_seller_company: sellerCompanyRefusals,
    // The invoice request's refusals (hotcrm#3054); the row stamp's are the invoice's own sentences.
    invoice_request_row_stamp: {
      refusals: {
        VALIDATION_FAILED: {
          message: '这份合同属于另一个客户。请选择这个客户的合同，或不填客户、由合同带出。',
          reasons: {
            named: { message: '{{contract}}属于另一个客户。请选择这个客户的合同，或不填客户、由合同带出。' },
          order_named: { message: '{{order}}属于另一个客户。请选择这个客户的订单，或不填客户、由订单带出。' },
          order_contract: { message: '{{order}}归在另一份合同下。请不填合同、由订单带出，或选择订单自己的合同。' },
          apart: { message: '{{order}}和{{contract}}属于不同的客户。请选择同一客户的订单和合同。' },
          order_outside: { message: '{{order}}没有归在{{contract}}下。请先把订单归到这份合同下，它的回款计划和回款会随之带入；或不填合同。' },
          },
        },
      },
    },
    invoice_request_billing: {
      refusals: {
        VALIDATION_FAILED: {
          message: '这条开票信息属于另一个客户。请选择这张申请所属客户的开票信息。',
          reasons: {
            billing_info_disabled: {
              message: '这条开票信息已停用。请选择该客户未停用的开票信息。',
            },
          },
        },
      },
    },
    invoice_request_status_guard: {
      refusals: {
        FORBIDDEN: {
          message: '只有这张开票申请的申请人或负责人可以提交、撤回或取消它。',
          reasons: {
            approval_decides: {
              message: '开票申请提交后，由审批人在审批中心批准或驳回。',
            },
            invoices_derive: {
              message: '「部分开票」由已登记到这张申请的发票自动得出，不能手工设置。',
            },
            finance_cancels: {
              message: '待开票的申请由财务（应收会计或财务主管）填写原因后取消。',
            },
            finance_completes: {
              message: '只有财务（应收会计或财务主管）可以标记开票完成。',
            },
          },
        },
        VALIDATION_FAILED: {
          message: '提交前请至少添加一行明细。',
        },
      },
    },
    invoice_request_quota: {
      refusals: {
        VALIDATION_FAILED: {
          message: '申请的价税合计超过了可申请额。请把明细减少到不超过可申请额。',
          reasons: {
            over_order: {
              message: '本申请的价税合计（{{amount}}）超过了所属订单的可申请额（{{available}}，即订单未开票减去其他开票申请占用的金额）。请把明细减少到不超过该金额。',
            },
            over_contract: {
              message: '本申请的价税合计（{{amount}}）超过了所属合同的可申请额（{{available}}，即合同未开票减去其他开票申请占用的金额）。请把明细减少到不超过该金额。',
            },
            order_not_confirmed: {
              message: '订单尚未确认，不能提交开票申请。请先确认订单。',
            },
            order_cancelled: {
              message: '订单已取消，不能提交开票申请。',
            },
            contract_not_active: {
              message: '合同尚未生效，不能提交开票申请。',
            },
          },
        },
      },
    },
    invoice_request_account_approval: {
      refusals: {
        VALIDATION_FAILED: {
          message: '该客户尚未通过客户审批，暂不能申请开票。请联系审批人在审批中心处理后再试。',
          reasons: {
            account_rejected: {
              message: '该客户的审批已被驳回，请修改客户信息后重新提交审批。',
            },
          },
        },
      },
    },
    invoice_request_line_lock: {
      refusals: {
        RECORD_LOCKED: {
          message: '开票申请 {{request}} 审批中，明细已锁定。撤回后才能修改。',
          reasons: {
            frozen: {
              message: '开票申请 {{request}} 已审批通过或已结束，明细不能再修改。',
            },
          },
        },
      },
    },
    payment_plan_step_stamp: {
      refusals: {
        VALIDATION_FAILED: {
          message: '这张发票属于另一个客户。请选择这笔回款所属客户的发票。',
          reasons: {
            named: { message: '{{invoice}}属于另一个客户。请选择这笔回款所属客户的发票。' },
            milestone_named: { message: '{{milestone}}属于另一个客户。请选择这笔回款所属客户的回款计划。' },
            invoice_milestone: { message: '{{invoice}}计入的回款计划{{milestone}}属于另一个客户。请更正这张发票的回款计划，或选择另一张发票。' },
          },
        },
      },
    },
    billing_milestone_row_stamp: {
      refusals: {
        VALIDATION_FAILED: {
          message: '这份合同属于另一个客户。请选择这个客户的合同，或不填客户、由合同带出。',
          reasons: {
            named: { message: '{{contract}}属于另一个客户。请选择这个客户的合同，或不填客户、由合同带出。' },
          order_named: { message: '{{order}}属于另一个客户。请选择这个客户的订单，或不填客户、由订单带出。' },
          order_contract: { message: '{{order}}归在另一份合同下。请不填合同、由订单带出，或选择订单自己的合同。' },
          apart: { message: '{{order}}和{{contract}}属于不同的客户。请选择同一客户的订单和合同。' },
          order_outside: { message: '{{order}}没有归在{{contract}}下。请先把订单归到这份合同下，它的回款计划和回款会随之带入；或不填合同。' },
          },
        },
      },
    },
    invoice_row_stamp: {
      refusals: {
        VALIDATION_FAILED: {
          message: '这份合同属于另一个客户。请选择这个客户的合同，或不填客户、由合同带出。',
          reasons: {
            named: { message: '{{contract}}属于另一个客户。请选择这个客户的合同，或不填客户、由合同带出。' },
          order_named: { message: '{{order}}属于另一个客户。请选择这个客户的订单，或不填客户、由订单带出。' },
          order_contract: { message: '{{order}}归在另一份合同下。请不填合同、由订单带出，或选择订单自己的合同。' },
          apart: { message: '{{order}}和{{contract}}属于不同的客户。请选择同一客户的订单和合同。' },
          order_outside: { message: '{{order}}没有归在{{contract}}下。请先把订单归到这份合同下，它的回款计划和回款会随之带入；或不填合同。' },
          },
        },
      },
    },
    invoice_number_unique: {
      refusals: {
        DUPLICATE_VALUE: { message: '发票 {{ number }} 已开给 {{ account }}。请打开那张发票；要重新使用这个号码，先把它作废。' },
      },
    },
    invoice_number_unique_unseen: {
      refusals: {
        DUPLICATE_VALUE: { message: '发票号码 {{ number }} 已用在这个客户的另一张发票上，而那张发票你无法打开。请核对号码，或联系管理员。' },
      },
    },
    invoice_named_source_open: {
      refusals: {
        VALIDATION_FAILED: { message: '这条记录填写的开票申请、订单、合同或客户不存在，或者你无法打开。请选择你能打开的记录。' },
      },
    },
    invoice_request_named_source_open: {
      refusals: {
        VALIDATION_FAILED: { message: '这条记录填写的开票申请、订单、合同或客户不存在，或者你无法打开。请选择你能打开的记录。' },
      },
    },
    invoice_source_unseen: {
      refusals: {
        VALIDATION_FAILED: { message: '这条记录计入了当前客户的一张发票或一个回款计划，而它你无法打开，因此不能改到另一个客户。请联系管理员。' },
      },
    },
    payment_source_unseen: {
      refusals: {
        VALIDATION_FAILED: { message: '这条记录计入了当前客户的一张发票或一个回款计划，而它你无法打开，因此不能改到另一个客户。请联系管理员。' },
      },
    },
    invoice_plan_step_guard: {
      refusals: {
        VALIDATION_FAILED: {
          message: '这个回款计划属于另一个客户。请选择这张发票所属客户的回款计划。',
          reasons: {
            milestone_named: { message: '{{milestone}}属于另一个客户。请选择这张发票所属客户的回款计划。' },
          },
        },
      },
    },
    payment_row_stamp: {
      refusals: {
        VALIDATION_FAILED: {
          message: '这份合同属于另一个客户。请选择这个客户的合同，或不填客户、由合同带出。',
          reasons: {
            named: { message: '{{contract}}属于另一个客户。请选择这个客户的合同，或不填客户、由合同带出。' },
          order_named: { message: '{{order}}属于另一个客户。请选择这个客户的订单，或不填客户、由订单带出。' },
          order_contract: { message: '{{order}}归在另一份合同下。请不填合同、由订单带出，或选择订单自己的合同。' },
          apart: { message: '{{order}}和{{contract}}属于不同的客户。请选择同一客户的订单和合同。' },
          order_outside: { message: '{{order}}没有归在{{contract}}下。请先把订单归到这份合同下，它的回款计划和回款会随之带入；或不填合同。' },
          },
        },
      },
    },
  },
  objects: {
    crm_billing_milestone: {
      // Record Payment on a payment plan step (hotcrm#2947).
      _actions: {
        record_payment: { label: '登记回款' },
        // Request Invoice on a payment plan step (hotcrm#3056).
        request_invoice: {
          label: '申请开票',
          description: '按这一期的计划金额生成开票申请草稿，带出客户、订单和合同，税率按你填写的。',
          submitText: '申请开票',
          successMessage: '开票申请 {{ result.output.requestNumber }} 已生成为草稿，请核对后提交。',
          params: {
            taxRate: {
              label: '税率/征收率',
              helpText: '开票明细的增值税税率，例如 13、9、6 或 3。生成后可在开票申请上修改。',
            },
          },
        },
      },
      label: '回款计划',
      pluralLabel: '回款计划',
      description: '客户回款计划中的一步，按订单或合同制定：应收多少、何时收，以及其中已回款的金额',
      _validations: {
        billing_milestone_source: { message: '请选择这个节点所属的订单或合同。' },
      },
      fields: {
        owner_id: {
          label: '负责人',
        },
        name: {
          label: '节点名称',
          help: '合同里这一步的说法，例如「预付款 30%」「上线」「第二年」。',
        },
        crm_sales_order: {
          label: '订单',
        },
        crm_contract: {
          label: '合同',
        },
        crm_account: {
          label: '客户',
        },
        planned_amount: {
          label: '计划金额',
        },
        planned_date: {
          label: '计划日期',
        },
        accepted_date: {
          label: '验收日期',
          help: '按验收付款的节点：客户签字验收的日期。',
        },
        origin: {
          label: '创建方式',
          help: '这一步是怎么来的：手工填写、订单确认时自动生成，或为已交付的工作开票时生成。',
          options: {
            manual: '手工',
            order_confirmation: '订单确认',
            billing: '开票',
          },
        },
        received_amount: {
          label: '已回款',
        },
        open_amount: {
          label: '未回款',
        },
        description: {
          label: '备注',
        },
      },
      _views: {
        all_billing_milestones: {
          label: '全部回款计划',
        },
        planned_this_month: {
          label: '本月计划回款',
        },
        overdue_billing_milestones: {
          label: '逾期回款计划',
        },
      },
      _sections: {
        basic: {
          label: '回款计划',
        },
        plan: {
          label: '计划',
        },
        figures: {
          label: '回款情况',
        },
      },
    },
    crm_invoice: {
      label: '发票',
      pluralLabel: '发票',
      description: '财务开给客户的发票，挂在订单或合同上',
      _validations: {
        seller_is_company: { message: '卖方公司必须是类型为“公司”的业务单元。' },
        seller_is_company_check: { message: '卖方公司必须是类型为“公司”的业务单元。' },
        invoice_due_not_before_issue: { message: '到期日（{{ record.due_date | date:iso }}）早于开票日期（{{ record.issue_date | date:iso }}）。请填写开票日期当天或之后的到期日。' },
        invoice_e_invoice_not_voided: { message: '数电发票不能作废，请申请红冲' },
        invoice_paper_void_in_issue_month: { message: '纸质发票只能在开票当月（{{ record.issue_date | date:iso }}）作废。跨月后请申请红冲。' },
        invoice_paper_void_copies_recovered: { message: '作废纸质发票须勾选「全部联次已收回」：发票的每一联都须从客户处收回。' },
        invoice_paper_void_date_window: { message: '作废日期（{{ record.void_date | date:iso }}）不能早于开票日期（{{ record.issue_date | date:iso }}），也不能晚于今天。' },
        invoice_red_reversal_confirmed: { message: '红字确认单无需确认或已确认后才能开具红字发票。请等待对方确认；确认单已超时作废的，请重新发起。' },
      },
      fields: {
        crm_invoice_request: {
          label: '开票申请',
        },
        tax_amount: {
          label: '税额合计',
          help: '发票各明细的税额合计。',
        },
        amount_excl_tax: {
          label: '金额合计（不含税）',
          help: '价税合计减去税额合计。没有明细的发票为空。',
        },
        lines_amount: {
          label: '明细金额',
        },
        invoice_number: {
          label: '发票号码',
          help: '财务开具的发票上的号码。',
        },
        crm_sales_order: {
          label: '订单',
        },
        crm_contract: {
          label: '合同',
        },
        crm_billing_milestone: {
          label: '回款计划',
        },
        crm_account: {
          label: '客户',
        },
        invoice_type: {
          label: '发票类型',
          options: {
            vat_special: '增值税专用发票',
            vat_ordinary: '增值税普通发票',
          },
        },
        invoice_medium: {
          label: '发票介质',
          help: '数电发票不能作废，只能红冲。未填介质的发票按纸质发票处理。',
          options: {
            e_invoice: '数电发票',
            paper: '纸质发票',
          },
        },
        invoice_kind: {
          label: '发票名称',
          help: '发票类型与介质合起来的正式名称，保存时自动填写。',
          options: {
            e_vat_special: '电子发票（增值税专用发票）',
            e_vat_ordinary: '电子发票（普通发票）',
            paper_vat_special: '增值税专用发票（纸质）',
            paper_vat_ordinary: '增值税普通发票（纸质）',
          },
        },
        issue_date: {
          label: '开票日期',
        },
        due_date: {
          label: '到期日',
          help: '留空时，为开票日期加上合同的付款条款；没有合同或合同未填付款条款时，取订单的付款条款。两者都没有时请填写。',
        },
        status: {
          label: '状态',
          options: {
            issued: '已开具',
            cancelled: '已作废',
            red_reversal_in_progress: '红冲中',
            red_reversed: '已红冲',
          },
        },
        amount: {
          label: '价税合计',
          help: '开票金额，含税。',
        },
        paid_amount: {
          label: '已付',
        },
        open_amount: {
          label: '未付',
        },
        overpaid_amount: {
          label: '多付',
          help: '实际付款超出发票金额的部分。发票按已付清处理；多付的金额不会冲抵其他发票。',
        },
        void_reason: {
          label: '作废原因',
          help: '作废纸质发票时必填。',
        },
        void_date: {
          label: '作废日期',
          help: '须在开票当月。跨月后纸质发票只能红冲。',
        },
        copies_recovered: {
          label: '全部联次已收回',
          help: '纸质发票的每一联都已从客户处收回。作废纸质发票时必须勾选。',
        },
        void_late_reason: {
          label: '补登原因',
          help: '仅在开票次月由财务主管补登作废时填写：为什么晚于开票当月登记。',
        },
        void_tax_confirmed: {
          label: '已于开票当月在税务系统作废',
          help: '仅在开票次月补登作废时勾选：这张发票已在开票当月于税务系统作废。',
        },
        red_invoice_number: {
          label: '红字发票号码',
          help: '在税务平台开具的红字发票的号码。',
        },
        red_issue_date: {
          label: '红冲日期',
          help: '红字发票的开具日期。',
        },
        red_confirmation_number: {
          label: '红字确认单编号',
          help: '在税务平台填开的《红字发票信息确认单》的编号。',
        },
        red_initiator: {
          label: '确认单发起方',
          options: {
            seller: '我方（销售方）',
            buyer: '对方（购买方）',
          },
        },
        red_confirmation_started_at: {
          label: '确认单发起时间',
          help: '在税务平台发起确认单的时间。对方 72 小时内未确认的，确认单在平台上自动作废，需重新发起。',
        },
        red_confirmation_status: {
          label: '确认状态',
          help: '购买方未做用途确认、也未入账的，无需确认；已确认用途或已入账的，需对方确认。72 小时未确认自动作废，可重新发起。',
          options: {
            not_needed: '无需确认',
            awaiting: '待对方确认',
            confirmed: '已确认',
            expired: '已超时作废',
          },
        },
        invoice_file: {
          label: '发票文件',
        },
        source: {
          label: '来源',
          help: '导入包括电子表格、财务软件的导出文件，以及 ERP 按同一编号写入。',
          options: {
            manual: '手工录入',
            import: '导入',
          },
        },
        erp_ref: {
          label: 'ERP 编号',
          help: '这张发票在财务系统中的编号。导入同一公司、同一编号的行会更新这张发票。',
        },
        synced_at: {
          label: '同步时间',
        },
        owner_id: {
          label: '负责人',
        },
        seller_company: { label: '卖方公司', help: '签约和开票的卖方是哪家公司。自动填入本记录所属的公司，或取自来源单据的卖方。改动它不影响谁能查看或编辑这条记录。' },
      },
      // Red reversal on the invoice (hotcrm#3059).
      _actions: {
        void_invoice: {
          label: '作废',
          description: '发票各联全部收回后作废这张纸质发票。开票次月只有财务主管可以补登作废，并须填写补登原因。',
          submitText: '作废',
          successMessage: '发票 {{ record.invoice_number }} 已作废，不再计入已开票。',
        },
        request_red_reversal: {
          label: '申请红冲',
          description: '申请将整张发票红冲。红冲申请与开票申请走同样的审批。',
          submitText: '申请红冲',
          successMessage: '红冲申请 {{ result.output.reversalNumber }} 已提交审批，发票现为「红冲中」。',
        },
        register_red_reversal: {
          label: '登记红冲',
          description: '登记在税务平台为这张发票开具的红字发票。登记后发票为「已红冲」，不再计入已开票。',
          submitText: '登记',
          successMessage: '发票 {{ record.invoice_number }} 的红冲已登记，不再计入已开票。',
          refusals: {
            FORBIDDEN: {
              message: '只有财务（应收会计或财务主管）可以登记红冲。',
            },
            RECORD_NOT_FOUND: {
              message: '这张发票已不存在。',
            },
            VALIDATION_FAILED: {
              message: '没有登记红冲。',
              reasons: {
                not_in_progress: {
                  message: '只有「红冲中」的发票才能登记红冲。',
                },
                not_approved: {
                  message: '这张发票的红冲申请尚未审批通过。审批通过后再登记红冲。',
                },
                details: {
                  message: '请填写红字发票号码和红冲日期、红字确认单编号、发起方和确认状态。',
                },
              },
            },
          },
        },
      },
      _views: {
        all_invoices: {
          label: '全部发票',
        },
        seller_not_owning_company: { label: '卖方与归属公司不一致' },
      },
      _sections: {
        red_reversal: {
          label: '红冲',
        },
        lines: {
          label: '明细',
        },
        basic: {
          label: '发票',
        },
        void: {
          label: '作废',
        },
        source: {
          label: '来源',
        },
      },
    },
    // The account's billing info (hotcrm#3052).
    crm_billing_info: {
      label: '开票信息',
      pluralLabel: '开票信息',
      description: '给客户开票所用的信息：发票抬头、纳税人识别号、开户行，以及发票寄送到哪里',
      fields: {
        invoice_title: {
          label: '购买方名称',
          help: '购买方名称，与发票上印的完全一致。',
        },
        crm_account: {
          label: '客户',
        },
        tax_id: {
          label: '购买方纳税人识别号',
          help: '购买方的统一社会信用代码或纳税人识别号。',
        },
        billing_address: {
          label: '购买方地址',
        },
        billing_phone: {
          label: '购买方电话',
        },
        bank_name: {
          label: '购买方开户银行',
        },
        bank_account: {
          label: '购买方银行账号',
        },
        default_invoice_type: {
          label: '默认发票类型',
          options: {
            vat_special: '增值税专用发票',
            vat_ordinary: '增值税普通发票',
          },
        },
        default_invoice_medium: {
          label: '默认发票介质',
          options: {
            e_invoice: '数电发票',
            paper: '纸质发票',
          },
        },
        recipient_name: {
          label: '收票人',
        },
        recipient_mobile: {
          label: '收票手机',
        },
        mailing_address: {
          label: '邮寄地址',
          help: '纸质发票寄到这里。',
        },
        receiving_email: {
          label: '收票邮箱',
          help: '数电发票发到这里。',
        },
        is_default: {
          label: '默认',
          help: '客户的默认开票信息。勾选一条会取消其他各条的默认；已停用的开票信息不会是默认。',
        },
        disabled: {
          label: '已停用',
          help: '保留作记录，申请开票时不再提供。',
        },
        owner_id: {
          label: '负责人',
        },
      },
      _views: {
        all_billing_info: {
          label: '全部开票信息',
        },
      },
      _sections: {
        buyer: {
          label: '购买方信息',
        },
        recipient: {
          label: '收票信息',
        },
        status: {
          label: '状态',
        },
      },
    },
    crm_payment: {
      label: '回款',
      pluralLabel: '回款',
      description: '客户付来的款项：对应回款计划、订单、合同，或暂时都不对应',
      _validations: {
        payment_amount_above_zero: { message: '回款的金额必须大于 0。' },
      },
      fields: {
        owner_id: {
          label: '负责人',
        },
        payment_number: {
          label: '回款编号',
        },
        crm_sales_order: {
          label: '订单',
        },
        crm_contract: {
          label: '合同',
        },
        crm_invoice: {
          label: '发票',
        },
        crm_billing_milestone: {
          label: '回款计划',
        },
        crm_account: {
          label: '客户',
        },
        payment_date: {
          label: '回款日期',
        },
        amount: {
          label: '金额',
        },
        method: {
          label: '方式',
          options: {
            bank_transfer: '银行转账',
            other: '其他',
          },
        },
        source: {
          label: '来源',
          options: {
            manual: '手工录入',
            import: '导入',
          },
        },
        erp_ref: {
          label: 'ERP 编号',
          help: '这笔回款在财务系统中的编号。导入同一公司、同一编号的行会更新这笔回款。',
        },
        synced_at: {
          label: '同步时间',
        },
      },
      _views: {
        all_payments: {
          label: '全部回款',
        },
      },
      _sections: {
        basic: {
          label: '回款',
        },
        source: {
          label: '来源',
        },
      },
    },
    // The order's figures, added by this package through `objectExtensions`
    // (hotcrm#2560).
    // The invoice request and its lines (hotcrm#3054).
    crm_invoice_request: {
      label: '开票申请',
      pluralLabel: '开票申请',
      description: '销售请财务为订单或合同开具发票，附明细行和开票信息',
      fields: {
        request_number: {
          label: '申请编号',
        },
        crm_account: {
          label: '客户',
        },
        crm_sales_order: {
          label: '订单',
        },
        crm_contract: {
          label: '合同',
        },
        total_amount: {
          label: '价税合计',
          help: '各明细行的价税合计之和。',
        },
        total_amount_excl_tax: {
          label: '金额合计（不含税）',
          help: '价税合计减去税额合计，即各明细行不含税金额之和。',
        },
        total_tax: {
          label: '税额合计',
          help: '各明细行税额（逐行四舍五入到分）之和。',
        },
        unregistered_amount: {
          label: '未登记金额',
          help: '价税合计中尚未登记为发票的部分。申请处于审批中、待开票或部分开票时，计入订单和合同的「申请中」。',
        },
        invoice_remarks: {
          label: '发票备注',
          help: '打印在发票备注栏的内容。',
        },
        registered_amount: {
          label: '已登记发票金额',
          help: '登记到这张申请的发票金额合计：已开具的，以及已红冲的（红冲后由新的开票申请重新申请）。已作废的发票不计入。',
        },
        senior_approver: {
          label: '上级主管',
          help: '审批改为两级之前提交的申请上，申请人直属上级的上级。此后提交的申请为空。',
        },
        notes: {
          label: '申请备注',
          help: '财务开票时需要知道的事项。',
        },
        status: {
          label: '状态',
          options: {
            draft: '草稿',
            in_approval: '审批中',
            to_invoice: '待开票',
            partly_invoiced: '部分开票',
            invoiced: '已开票',
            rejected: '已驳回',
            withdrawn: '已撤回',
            cancelled: '已取消',
          },
        },
        requested_by: {
          label: '申请人',
        },
        approver: {
          label: '当前审批人',
          help: '当前审批这张申请的人：申请人的直属上级。应收会计审批时为空。',
        },
        available_to_request: {
          label: '可申请额',
          help: '订单（没有订单时为合同）可供本申请使用的额度：未开票减去其他申请占用的金额，最低为 0。',
        },
        quota_check: {
          label: '额度检查',
          help: '「超出可申请额」表示申请的价税合计已高于可申请额：其他申请、订单改小或直接登记的发票占用了一部分。由财务决定是否驳回。',
          options: {
            within: '在可申请额内',
            over: '超出可申请额',
          },
        },
        order_check: {
          label: '订单检查',
          help: '「订单未确认」或「订单已取消」表示申请提交后，所属订单退回了草稿或被取消。由审批人决定是否驳回。',
          options: {
            not_confirmed: '订单未确认',
            cancelled: '订单已取消',
          },
        },
        submitted_at: {
          label: '提交时间',
        },
        cancel_reason: {
          label: '取消原因',
          help: '财务取消待开票的申请时必填。',
        },
        invoicing_completed_at: {
          label: '开票完成时间',
        },
        crm_billing_info: {
          label: '开票信息',
        },
        billing_reminder: {
          label: '开票资料提醒',
          help: '审批前需要留意的开票资料：该开票信息首次使用、与上次审批通过的申请不一致、提交后账户的开票信息被修改，或数电专票缺少地址、电话、开户行或账号。只提醒，不拦截。',
          options: {
            first_use: '首次使用',
            differs_from_last: '与上次开票不一致',
            changed_after_submit: '提交后开票信息已修改',
            incomplete: '资料不全',
          },
        },
        billing_differences: {
          label: '与上次开票不同的项',
          help: '与该开票信息上一次审批通过的申请相比，哪些购买方信息不同。',
          options: {
            invoice_title: '购买方名称',
            tax_id: '购买方纳税人识别号',
            billing_address: '购买方地址',
            billing_phone: '购买方电话',
            bank_name: '购买方开户银行',
            bank_account: '购买方银行账号',
          },
        },
        billing_missing: {
          label: '缺少的资料',
          help: '数电专票提交时缺少的购买方信息。缺少也可以开票。',
          options: {
            invoice_title: '购买方名称',
            tax_id: '购买方纳税人识别号',
            billing_address: '购买方地址',
            billing_phone: '购买方电话',
            bank_name: '购买方开户银行',
            bank_account: '购买方银行账号',
          },
        },
        invoice_type: {
          label: '发票类型',
          options: {
            vat_special: '增值税专用发票',
            vat_ordinary: '增值税普通发票',
          },
        },
        invoice_medium: {
          label: '发票介质',
          options: {
            e_invoice: '数电发票',
            paper: '纸质发票',
          },
        },
        invoice_title: {
          label: '购买方名称',
        },
        tax_id: {
          label: '购买方纳税人识别号',
        },
        billing_address: {
          label: '购买方地址',
        },
        billing_phone: {
          label: '购买方电话',
        },
        bank_name: {
          label: '购买方开户银行',
        },
        bank_account: {
          label: '购买方银行账号',
        },
        recipient_name: {
          label: '收票人',
        },
        recipient_mobile: {
          label: '收票手机',
        },
        mailing_address: {
          label: '邮寄地址',
        },
        receiving_email: {
          label: '收票邮箱',
        },
        owner_id: {
          label: '负责人',
        },
        seller_company: { label: '卖方公司', help: '签约和开票的卖方是哪家公司。自动填入本记录所属的公司，或取自来源单据的卖方。改动它不影响谁能查看或编辑这条记录。' },
      },
      _views: {
        all_invoice_requests: {
          label: '全部开票申请',
        },
        my_invoice_requests: {
          label: '我的开票申请',
        },
        invoice_requests_to_approve: {
          label: '待我审批的开票申请',
          emptyState: {
            title: '这里没有待你审批的内容',
            message: '有些审批只出现在「我的工作」下的「待我审批」里，也请到那里查看。',
          },
        },
        invoice_requests_to_invoice: {
          label: '待开票',
        },
        seller_not_owning_company: { label: '卖方与归属公司不一致' },
      },
      _sections: {
        request: {
          label: '通用',
        },
        buyer: {
          label: '购买方信息',
        },
        invoice: {
          label: '发票信息',
        },
        lines: {
          label: '明细行',
        },
        recipient: {
          label: '收票信息',
        },
        review: {
          label: '审批',
        },
      },
      _validations: {
        seller_is_company: { message: '卖方公司必须是类型为“公司”的业务单元。' },
        seller_is_company_check: { message: '卖方公司必须是类型为“公司”的业务单元。' },
        invoice_request_order_or_contract: {
          message: '请选择这张发票所对应的订单或合同。',
        },
        invoice_request_status_progression: {
          message: '不允许这样更改状态。开票申请按 草稿 → 审批中 → 待开票 → 部分开票 → 已开票 推进；被驳回或已撤回的申请修改后重新提交，或取消；待开票的申请可由财务取消。',
        },
      },
      _actions: {
        submit_invoice_request: {
          label: '提交',
          successMessage: '开票申请 {{ record.request_number }} 已提交审批。',
        },
        cancel_invoice_request: {
          label: '取消申请',
          confirmText: '取消这张开票申请？取消后不能重新打开。',
          cancelText: '返回',
          successMessage: '开票申请 {{ record.request_number }} 已取消。',
        },
        finance_cancel_invoice_request: {
          label: '取消申请',
          successMessage: '开票申请 {{ record.request_number }} 已取消。',
        },
        complete_invoicing: {
          label: '开票完成',
          confirmText: '标记开票完成？这张申请尚未开票的部分将收口。',
          successMessage: '开票申请 {{ record.request_number }} 已开票完成。',
        },
        // Register Invoice (hotcrm#3057).
        register_invoice: {
          label: '登记发票',
          description: '登记为这张申请开出的发票，分税率明细从申请带出。',
          submitText: '登记',
          successMessage: '已为申请 {{ record.request_number }} 登记一张发票。实际开票与明细不同时，请在发票上调整明细。',
          refusals: {
            FORBIDDEN: {
              message: '只有财务（应收会计或财务主管）可以登记发票。',
            },
            RECORD_NOT_FOUND: {
              message: '这张开票申请已不存在。',
            },
            VALIDATION_FAILED: {
              message: '没有登记发票。',
              reasons: {
                not_to_invoice: {
                  message: '只有「待开票」或「部分开票」的申请才能登记发票。',
                },
                number_and_date: {
                  message: '请填写发票号码和开票日期。',
                },
                nothing_left: {
                  message: '这张申请各税率的明细都已登记。请更正已登记发票的明细，或标记开票完成。',
                },
              },
            },
          },
        },
        copy_order_lines: {
          label: '从订单明细带入',
          description: '为订单的每一行明细添加一行，带入项目名称、数量和单价（含税），税率按你填写的。',
          submitText: '带入',
          successMessage: '订单明细已带入开票申请 {{ record.request_number }}。',
          params: {
            tax_rate: {
              label: '税率/征收率',
              helpText: '带入的每一行都使用这个税率；有不同税率的行，带入后再逐行修改。',
            },
          },
          refusals: {
            FORBIDDEN: {
              message: '只有这张开票申请的申请人或负责人可以带入明细。',
            },
            RECORD_NOT_FOUND: {
              message: '这张开票申请已不存在。',
            },
            VALIDATION_FAILED: {
              message: '没有带入任何明细。',
              reasons: {
                not_open: {
                  message: '这张开票申请已提交，明细已锁定。撤回后才能修改。',
                },
                no_order: {
                  message: '这张开票申请没有选择订单。请先选择订单，或手工填写明细。',
                },
                no_rate: {
                  message: '请填写税率，0 到 100 之间。',
                },
                no_order_lines: {
                  message: '这张订单没有可带入的明细。',
                },
              },
            },
          },
        },
      },
    },
    // The red reversal request on an invoice (hotcrm#3059).
    crm_invoice_reversal: {
      label: '红冲申请',
      pluralLabel: '红冲申请',
      description: '申请将一张已开具的发票整张红冲，写明原因，与开票申请走同样的审批',
      _validations: {
        invoice_reversal_status_progression: {
          message: '不允许这样改变状态。红冲申请按 审批中 → 已通过 → 已登记 流转，或在审批中被驳回、撤回；已驳回、已撤回的申请保持原状，需要时在发票上重新申请。',
        },
      },
      fields: {
        reversal_number: { label: '申请编号' },
        crm_invoice: { label: '发票' },
        crm_account: { label: '客户' },
        amount: { label: '价税合计', help: '发票的含税金额：红冲冲销整张发票。' },
        reason: {
          label: '红冲原因',
          options: {
            wrong_invoice: '开票有误',
            goods_returned: '销货退回',
            service_stopped: '服务中止',
            sales_allowance: '销售折让',
            other: '其他',
          },
        },
        description: { label: '说明', help: '发生了什么，供审批人和财务参考。红冲原因为「其他」时必填。' },
        attachment: { label: '附件' },
        status: {
          label: '状态',
          options: {
            in_approval: '审批中',
            approved: '已通过',
            registered: '已登记',
            rejected: '已驳回',
            withdrawn: '已撤回',
          },
        },
        requested_by: { label: '申请人' },
        approver: { label: '当前审批人', help: '当前审批这张申请的人：申请人的直属上级。应收会计审批时为空。' },
        senior_approver: { label: '上级主管', help: '审批改为两级之前提交的申请上，申请人直属上级的上级。此后提交的申请为空。' },
        submitted_at: { label: '提交时间' },
        registered_at: { label: '登记时间' },
        owner_id: {
          label: '负责人',
        },
      },
      _views: {
        all_invoice_reversals: { label: '全部红冲申请' },
        my_invoice_reversals: { label: '我的红冲申请' },
        reversals_to_register: { label: '待登记红冲' },
      },
      _sections: {
        request: { label: '申请' },
        review: { label: '审批' },
      },
    },
    // The invoice's lines per tax rate (hotcrm#3057).
    crm_invoice_line: {
      label: '发票明细',
      pluralLabel: '发票明细',
      description: '一张发票在某一税率下的金额和税额',
      _validations: {
        tax_differs_from_computed: { message: '已保存。金额或税率已变动，税额是手工填写的，因此保留未改。请核对税额是否仍与发票上的一致。' },
      },
      fields: {
        crm_invoice: {
          label: '发票',
        },
        tax_rate: {
          label: '税率/征收率',
          help: '这一行的增值税税率，例如 13、9、6 或 3。',
        },
        line_title: {
          label: '明细',
        },
        amount: {
          label: '价税合计',
          help: '这张发票在该税率下的价税合计。',
        },
        amount_excl_tax: {
          label: '金额（不含税）',
          help: '价税合计减去税额。',
        },
        tax: {
          label: '税额',
          help: '发票上该税率的税额。留空时按 价税合计 ÷ (1 + 税率) × 税率 计算，四舍五入到分；之后价税合计或税率变动时随之重算，手工填写的税额除外。',
        },
        owner_id: {
          label: '负责人',
        },
      },
      _sections: {
        line: {
          label: '明细',
        },
      },
    },
    crm_invoice_request_line: {
      label: '开票申请明细',
      pluralLabel: '开票申请明细',
      description: '开票申请的一行：品名、规格、数量、单价和税率',
      fields: {
        crm_invoice_request: {
          label: '开票申请',
        },
        line_number: {
          label: '行号',
        },
        item_name: {
          label: '项目名称',
          help: '发票该行上打印的名称。',
        },
        specification: {
          label: '规格型号',
        },
        unit: {
          label: '单位',
          help: '发票该行上打印的单位，例如套、个、月。',
        },
        quantity: {
          label: '数量',
        },
        unit_price: {
          label: '单价（含税）',
        },
        amount_excl_tax: {
          label: '金额（不含税）',
          help: '价税合计减去税额。',
        },
        tax_rate: {
          label: '税率/征收率',
          help: '这一行的增值税税率，例如 13、9、6 或 3。',
        },
        amount: {
          label: '价税合计',
          help: '数量 × 单价（含税），四舍五入到分。保存时计算。',
        },
        tax: {
          label: '税额',
          help: '价税合计 ÷ (1 + 税率) × 税率，四舍五入到分。保存时计算。',
        },
        owner_id: {
          label: '负责人',
        },
      },
      _sections: {
        line: {
          label: '明细',
        },
      },
    },
    crm_sales_order: {
      // The rules this package adds to the order (hotcrm#2827).
      _validations: {
        reconfirm_total_below_received: { message: '本订单的总金额（{{ record.total_price | number:2 }}）低于已回款金额（{{ record.received_amount | number:2 }}）。请先处理多收的款项，或把总金额设为不低于该金额，再确认订单。' },
        reconfirm_total_below_invoiced: { message: '本订单的总金额（{{ record.total_price | number:2 }}）低于已开票金额（{{ record.invoiced_amount | number:2 }}）与开票申请占用金额（{{ record.requested_amount | number:2 }}）之和。请先作废或更正发票、撤回或取消开票申请，或把总金额设为不低于两者之和，再确认订单。' },
      },
      fields: {
        planned_amount: {
          label: '计划回款',
          help: '回款计划各节点的计划金额合计。',
        },
        invoiced_amount: {
          label: '已开票',
          help: '已开具发票的金额合计，红冲中的发票也计入；已作废、已红冲的发票不计入。',
        },
        received_amount: {
          label: '已回款',
          help: '已收到回款的金额合计。',
        },
        unpaid_amount: {
          label: '未回款',
          help: '总金额减去已回款。低于 0 表示回款超过了金额，「多收」显示多收了多少。已取消的订单为 0。',
        },
        uninvoiced_amount: {
          label: '未开票',
          help: '总金额减去已开票（已开具的发票）。低于 0 表示开票超过了金额，「多开」显示多开了多少。已取消的订单为 0。',
        },
        over_received_amount: {
          label: '多收',
          help: '回款超过金额的部分：未回款低于 0 时显示，否则为空。',
        },
        over_invoiced_amount: {
          label: '多开',
          help: '开票超过金额的部分：未开票低于 0 时显示，否则为空。',
        },
        requested_amount: {
          label: '申请中',
          help: '审批中、待开票、部分开票的开票申请中尚未登记为发票的金额合计。',
        },
        available_to_request: {
          label: '可申请额',
          help: '未开票减去申请中，最低为 0：新的开票申请还能申请的金额。',
        },
        plan_differs: {
          label: '回款计划与订单金额不符',
          help: '回款计划的合计不等于订单总价。请修改、拆分或新增回款计划，使合计等于订单金额。',
        },
      },
    },
    // The contract's and the account's receivables figures, added by this
    // package through `objectExtensions` (#2416).
    crm_contract: {
      // The rules this package adds to the contract (hotcrm#3053).
      _validations: {
        contract_value_below_received: { message: '框架协议的合同金额不能低于该合同下已回款的金额（{{ record.received_amount | number:2 }}）。请先处理多收的款项，或把合同金额设为不低于该金额。' },
        contract_value_below_invoiced: { message: '框架协议的合同金额不能低于该合同下已开票的金额（{{ record.invoiced_amount | number:2 }}）与开票申请占用金额（{{ record.requested_amount | number:2 }}）之和。请先作废或更正发票、撤回或取消开票申请，或把合同金额设为不低于两者之和。' },
      },
      fields: {
        planned_amount: {
          label: '计划回款',
          help: '回款计划各节点的计划金额合计。',
        },
        invoiced_amount: {
          label: '已开票',
          help: '已开具发票的金额合计，红冲中的发票也计入；已作废、已红冲的发票不计入。',
        },
        received_amount: {
          label: '已回款',
          help: '已收到回款的金额合计。',
        },
        unpaid_amount: {
          label: '未回款',
          help: '合同有订单时为订单金额，没有订单时为合同金额，减去已回款。低于 0 表示回款超过了金额，「多收」显示多收了多少。',
        },
        uninvoiced_amount: {
          label: '未开票',
          help: '合同有订单时为订单金额，没有订单时为合同金额，减去已开票（已开具的发票）。低于 0 表示开票超过了金额，「多开」显示多开了多少。',
        },
        over_received_amount: {
          label: '多收',
          help: '回款超过金额的部分：未回款低于 0 时显示，否则为空。',
        },
        over_invoiced_amount: {
          label: '多开',
          help: '开票超过金额的部分：未开票低于 0 时显示，否则为空。',
        },
        requested_amount: {
          label: '申请中',
          help: '审批中、待开票、部分开票的开票申请中尚未登记为发票的金额合计。',
        },
        available_to_request: {
          label: '可申请额',
          help: '未开票减去申请中，最低为 0：新的开票申请还能申请的金额。',
        },
        order_count: {
          label: '订单数',
        },
        // What the contract adds to its account's figures (hotcrm#3138).
        received_off_order: {
          label: '未关联订单的回款',
        },
        invoiced_off_order: {
          label: '未关联订单的开票',
        },
        account_unpaid: {
          label: '计入客户的未回款',
          help: '合同计入客户「未回款」的部分：没有订单时为合同自己的未回款；有订单时为 0 减去未关联订单的回款。',
        },
        account_uninvoiced: {
          label: '计入客户的未开票',
          help: '合同计入客户「未开票」的部分：没有订单时为合同自己的未开票；有订单时为 0 减去未关联订单的已开具发票。',
        },
      },
    },
    crm_account: {
      fields: {
        invoiced_amount: {
          label: '已开票',
          help: '已开具发票的金额合计，红冲中的发票也计入；已作废、已红冲的发票不计入。',
        },
        received_amount: {
          label: '已回款',
          help: '已收到回款的金额合计。',
        },
        unpaid_amount: {
          label: '未回款',
          help: '客户已确认和已完成的订单，以及没有订单的已签合同，各自还未收回的金额（各自金额减已回款）之和，再减去有订单的合同上未关联订单的回款。多收的单子按负数计入，抵减其他单子；合计低于 0 时，「多收」显示多收了多少。',
        },
        uninvoiced_amount: {
          label: '未开票',
          help: '客户已确认和已完成的订单，以及没有订单的已签合同，各自还未开票的金额（各自金额减已开具发票）之和，再减去有订单的合同上未关联订单的已开具发票。多开的单子按负数计入，抵减其他单子；合计低于 0 时，「多开」显示多开了多少。',
        },
        over_received_amount: {
          label: '多收',
          help: '回款超过金额的部分：未回款低于 0 时显示，否则为空。',
        },
        over_invoiced_amount: {
          label: '多开',
          help: '开票超过金额的部分：未开票低于 0 时显示，否则为空。',
        },
        // The account's invoice quota (hotcrm#3060).
        requested_amount: {
          label: '申请中',
          help: '该客户审批中、待开票、部分开票的开票申请中尚未登记为发票的金额合计。',
        },
        available_to_request: {
          label: '可申请额',
          help: '该客户的未开票减去申请中，最低为 0。每张开票申请仍按所选订单或合同自己的可申请额校验。',
        },
        unpaid_on_orders: {
          label: '订单未回款',
        },
        unpaid_on_contracts: {
          label: '合同未回款',
        },
        uninvoiced_on_orders: {
          label: '订单未开票',
        },
        uninvoiced_on_contracts: {
          label: '合同未开票',
        },
      },
    },
  },
  // Record Payment's screens (hotcrm#2947); the step names are in
  // `./flow-steps.ts`.
  flows: {
    billing_owner_fill: {
      refusals: {
        end_truncated: { message: `本次运行读取了 ${OWNER_FILL_LIMIT} 条同一种没有负责人的记录，这是一次运行可读的上限，可能还有剩余。一小时后的下一次运行会继续处理。如果每次都这样结束，说明有记录被拒绝：在本次运行的步骤里查看是哪些，先改正它们。` },
      },
    },
    // The red reversal request's approval step names, and Request Red Reversal's refusals (hotcrm#3059).
    invoice_reversal_approval: {
      approvals: {
        manager_review: { label: '直属上级审批' },
        senior_review: { label: '上级主管审批（两级审批前提交的申请）' },
        finance_review: { label: '应收会计审批' },
      },
    },
    // Void's refusals (hotcrm#3141).
    invoice_void: {
      refusals: {
        refuse_missing: { message: '这张发票已不存在，或你无权打开它。没有作废。' },
        refuse_not_issued: { message: '只有已开具的发票才能作废。没有作废。' },
        refuse_e_invoice: { message: '数电发票不能作废，请申请红冲' },
      },
    },
    invoice_request_red_reversal: {
      refusals: {
        refuse_missing: { message: '这张发票已不存在，或你无权打开它。没有申请红冲。' },
        refuse_in_progress: { message: '这张发票已在红冲中。没有重复申请。' },
        refuse_not_issued: { message: '只有已开具的发票才能红冲。没有申请红冲。' },
      },
    },
    // The step names the approval request shows (hotcrm#3057).
    invoice_request_approval: {
      approvals: {
        manager_review: { label: '直属上级审批' },
        senior_review: { label: '上级主管审批（两级审批前提交的申请）' },
        finance_review: { label: '应收会计审批' },
      },
    },
    // Request Invoice's refusals and the line's item name (hotcrm#3056); the
    // item is stored text, picked in the organization's language.
    billing_milestone_request_invoice: {
      refusals: {
        refuse_missing: { message: '这个回款计划节点已不存在，或你无权打开它。没有生成开票申请。' },
        refuse_rate: { message: '请填写税率，范围 0 到 100。没有生成开票申请。' },
      },
      records: {
        create_line: { fields: { item_name: '{{ sourceName | truncate:170 }} {{ stepRecord.name }}' } },
      },
    },
    billing_milestone_record_payment: {
      refusals: {
        refuse_missing: { message: '这个回款计划节点已不存在，或你无权打开它。没有登记回款。' },
        refuse_cancelled: { message: '这个回款计划节点所属的订单已取消。没有登记回款。' },
        refuse_received: { message: '这个回款计划节点已全部回款。没有登记回款。' },
      },
      screens: {
        payment_form: {
          title: '登记回款',
          description: '这笔回款登记在这个回款计划节点上；节点有订单或合同时，也一并登记在它们上。',
          fields: {
            stepLink: { label: '回款计划' },
            orderLink: { label: '订单' },
            contractLink: { label: '合同' },
            paymentDate: { label: '回款日期' },
            amount: { label: '金额' },
            method: { label: '方式', options: { bank_transfer: '银行转账', other: '其他' } },
          },
        },
        result: {
          title: '回款已登记',
          description: '这笔回款已登记在这个回款计划节点上，节点的「已回款」和「未回款」已计入它。',
          fields: { paymentLink: { label: '打开回款' } },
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
          label: '回款计划',
        },
        nav_my_invoice_requests: {
          label: '我的开票申请',
        },
        nav_invoice_requests_to_approve: {
          label: '待我审批的开票申请',
        },
        nav_my_invoice_reversals: {
          label: '我的红冲申请',
        },
        nav_help_o2c: {
          label: '订单与回款手册',
        },
      },
    },
    // This package's own app, finance's (#2465).
    crm_o2c: {
      label: '订单与回款',
      description: '发票、回款和回款计划，以及它们所属的合同和客户',
      navigation: {
        group_receivables: { label: '应收' },
        group_follow_up: { label: '跟进' },
        group_customers: { label: '订单、合同与客户' },
        group_work: { label: '我的工作' },
        group_help: { label: '帮助' },
        nav_invoices: { label: '发票' },
        nav_payments: { label: '回款' },
        nav_billing_info: { label: '开票信息' },
        group_invoice_requests: { label: '开票申请' },
        nav_invoice_requests_to_invoice: { label: '待开票' },
        nav_reversals_to_register: { label: '待登记红冲' },
        nav_invoice_requests: { label: '全部开票申请' },
        nav_my_invoice_requests: { label: '我的开票申请' },
        nav_invoice_requests_to_approve: { label: '待我审批的开票申请' },
        nav_invoice_reversals: { label: '红冲申请' },
        nav_billing_milestones: { label: '回款计划' },
        nav_overdue_billing_milestones: { label: '逾期回款计划' },
        nav_planned_this_month: { label: '本月计划回款' },
        nav_approval_requests: { label: '待我审批' },
        nav_help_o2c: { label: '订单与回款手册' },
      },
    },
  },
  books: {
    crm_o2c_manual: {
      label: 'HotCRM 订单与回款手册',
      description: '回款计划、发票与回款：每个数字统计的是什么，由谁录入。',
      groups: {
        o2c: {
          label: '订单与回款',
        },
      },
    },
  },
  // An import mapping's label, as the import wizard offers it (a key
  // since 18.6.0; before it the wizard showed the English text in every locale).
  mappings: {
    crm_invoice_import: { label: '发票导入（CSV）' },
    crm_payment_import: { label: '回款导入（CSV）' },
  },
};

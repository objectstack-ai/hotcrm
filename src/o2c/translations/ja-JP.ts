// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { TranslationData } from '@objectstack/spec/system';
import { OWNER_FILL_LIMIT } from '../flows/billing-owner-fill.flow';
import { sellerCompanyRefusals } from '../../sales/translations/ja-JP/seller-company';

/**
 * 日本語 (ja-JP) — the Order to Cash module's own translations: every row whose
 * target this package registers. Why they live here and not in the app
 * package's pack: `./index.ts`.
 */
export const jaJP: TranslationData = {
  // This package's name and description on Setup's package list (`packages.MANIFEST_ID`).
  packages: {
    'app.objectstack.hotcrm.o2c': {
      name: 'HotCRM 受注から入金',
      description: 'HotCRM 受注から入金モジュール——契約の入金計画、請求書、入金状況。',
    },
  },
  hooks: {
    // Voiding a paper invoice (hotcrm#3141): when it is registered, and a voided invoice stays voided.
    invoice_void_guard: {
      refusals: {
        FORBIDDEN: {
          message: 'この請求書は取消済みです。ステータスを変更できるのは管理者だけです。',
          reasons: {
            controller_only: { message: '発行月の翌月に取消を登録できるのは財務管理者だけです。' },
          },
        },
        VALIDATION_FAILED: {
          message: '紙の請求書の取消は発行月のうちに登録するか、翌月に財務管理者が登録します。この請求書はもう取消できません。赤字訂正（紅冲）を申請してください。',
          reasons: {
            late_details: { message: '発行月の翌月に取消を登録するには、「遅延登録の理由」を入力し、「発行月に税務システムで取消済み」にチェックを入れてください。' },
          },
        },
      },
    },
    // Red reversal (hotcrm#3059): the invoice's status guard and the request's insert rule.
    invoice_red_reversal_guard: {
      refusals: {
        FORBIDDEN: {
          message: '請求書の赤字訂正は「赤字訂正を申請」から行い、承認を経ます。ステータスは赤字訂正依頼に従って変わります。',
          reasons: {
            register_reversal: { message: '赤字訂正は、依頼の承認後に財務が「赤字訂正を登録」で登録します。' },
            in_progress: { message: 'この請求書は赤字訂正中です。依頼が決着するまで取消や差し戻しはできません。' },
            reversed: { message: 'この請求書は赤字訂正済みです。ステータスはこれ以上変わりません。' },
          },
        },
      },
    },
    invoice_reversal_open: {
      refusals: {
        VALIDATION_FAILED: {
          message: '赤字訂正できるのは発行済みの請求書だけです。取消済みの請求書はできません。',
          reasons: {
            in_progress: { message: 'この請求書はすでに赤字訂正中です。承認の結果、または財務による登録をお待ちください。' },
            reversed: { message: 'この請求書はすでに赤字訂正済みです。' },
          },
        },
      },
    },
    // Registering invoices against a request (hotcrm#3057).
    invoice_request_register: {
      refusals: {
        VALIDATION_FAILED: {
          message: '請求書は「発行待ち」または「一部発行済み」の請求書発行依頼にのみ登録できます。',
          reasons: {
            over_request: {
              message: 'この請求書の税込合計（{{amount}}）が、請求書発行依頼の未登録額（{{unregistered}}）を超えています。それ以下にしてください。',
            },
          },
        },
      },
    },
    invoice_line_cap: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'この請求書の明細の合計が、請求書発行依頼の未登録額を超えます。この行を減らしてください。',
          reasons: {
            over_request: {
              message: 'この請求書の明細の合計が {{amount}} となり、請求書発行依頼の未登録額（{{unregistered}}）を超えます。この行をそれ以下にしてください。',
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
          message: 'この契約は別の取引先のものです。この取引先の契約を選ぶか、取引先を空欄にして契約から設定してください。',
          reasons: {
            named: { message: '{{contract}}は別の取引先のものです。この取引先の契約を選ぶか、取引先を空欄にして契約から設定してください。' },
          order_named: { message: '{{order}}は別の取引先のものです。この取引先の注文を選ぶか、取引先を空欄にして注文から設定してください。' },
          order_contract: { message: '{{order}}は別の契約に属しています。契約を空欄にして注文から設定するか、注文自身の契約を選んでください。' },
          apart: { message: '{{order}}と{{contract}}は別の取引先のものです。同じ取引先の注文と契約を選んでください。' },
          order_outside: { message: '{{order}}は{{contract}}に属していません。先に注文をこの契約に紐付けてください。支払計画と入金も一緒に移ります。または契約を空欄にしてください。' },
          },
        },
      },
    },
    invoice_request_billing: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'この請求先情報は別の取引先のものです。この依頼の取引先の請求先情報を選択してください。',
          reasons: {
            billing_info_disabled: {
              message: 'この請求先情報は無効です。取引先の有効な請求先情報を選択してください。',
            },
          },
        },
      },
    },
    invoice_request_status_guard: {
      refusals: {
        FORBIDDEN: {
          message: 'この請求書発行依頼を提出、取り下げ、取消できるのは依頼者と所有者だけです。',
          reasons: {
            approval_decides: {
              message: '請求書発行依頼は提出後、承認者が受信トレイから承認または却下します。',
            },
            invoices_derive: {
              message: '「一部発行済み」はこの依頼に登録された請求書から自動的に決まり、手動では設定できません。',
            },
            finance_cancels: {
              message: '発行待ちの依頼は、財務（売掛金担当または財務管理者）が理由を入力して取り消します。',
            },
            finance_completes: {
              message: '発行完了にできるのは財務（売掛金担当または財務管理者）だけです。',
            },
          },
        },
        VALIDATION_FAILED: {
          message: '提出する前に明細を1行以上追加してください。',
        },
      },
    },
    invoice_request_quota: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'この依頼の税込合計が依頼可能額を超えています。明細を依頼可能額以下に減らしてください。',
          reasons: {
            over_order: {
              message: 'この依頼の税込合計（{{amount}}）が、受注の依頼可能額（{{available}}：受注の未請求から他の請求書発行依頼が確保している額を引いたもの）を超えています。明細をその額以下に減らしてください。',
            },
            over_contract: {
              message: 'この依頼の税込合計（{{amount}}）が、契約の依頼可能額（{{available}}：契約の未請求から他の請求書発行依頼が確保している額を引いたもの）を超えています。明細をその額以下に減らしてください。',
            },
            order_not_confirmed: {
              message: '注文がまだ確定していないため、請求書発行依頼を提出できません。先に注文を確定してください。',
            },
            order_cancelled: {
              message: '注文がキャンセルされているため、請求書発行依頼を提出できません。',
            },
            contract_not_active: {
              message: '契約がまだ有効になっていないため、請求書発行依頼を提出できません。',
            },
          },
        },
      },
    },
    invoice_request_account_approval: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'この取引先はまだ取引先承認を通過していないため、請求書の発行を依頼できません。承認者に受信トレイで判断してもらってから、もう一度お試しください。',
          reasons: {
            account_rejected: {
              message: 'この取引先の承認は却下されました。取引先の情報を修正し、再度承認に提出してください。',
            },
          },
        },
      },
    },
    invoice_request_line_lock: {
      refusals: {
        RECORD_LOCKED: {
          message: '請求書発行依頼 {{request}} は承認中のため、明細はロックされています。変更するには取り下げてください。',
          reasons: {
            frozen: {
              message: '請求書発行依頼 {{request}} は承認済みまたは終了しているため、明細は確定しています。',
            },
          },
        },
      },
    },
    payment_plan_step_stamp: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'この請求書は別の取引先のものです。この入金の取引先の請求書を選んでください。',
          reasons: {
            named: { message: '{{invoice}}は別の取引先のものです。この入金の取引先の請求書を選んでください。' },
            milestone_named: { message: '{{milestone}}は別の取引先のものです。この入金の取引先の入金計画を選んでください。' },
            invoice_milestone: { message: '{{invoice}}が計上される{{milestone}}は別の取引先の入金計画です。請求書の入金計画を修正するか、別の請求書を選んでください。' },
          },
        },
      },
    },
    billing_milestone_row_stamp: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'この契約は別の取引先のものです。この取引先の契約を選ぶか、取引先を空欄にして契約から設定してください。',
          reasons: {
            named: { message: '{{contract}}は別の取引先のものです。この取引先の契約を選ぶか、取引先を空欄にして契約から設定してください。' },
          order_named: { message: '{{order}}は別の取引先のものです。この取引先の注文を選ぶか、取引先を空欄にして注文から設定してください。' },
          order_contract: { message: '{{order}}は別の契約に属しています。契約を空欄にして注文から設定するか、注文自身の契約を選んでください。' },
          apart: { message: '{{order}}と{{contract}}は別の取引先のものです。同じ取引先の注文と契約を選んでください。' },
          order_outside: { message: '{{order}}は{{contract}}に属していません。先に注文をこの契約に紐付けてください。支払計画と入金も一緒に移ります。または契約を空欄にしてください。' },
          },
        },
      },
    },
    invoice_row_stamp: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'この契約は別の取引先のものです。この取引先の契約を選ぶか、取引先を空欄にして契約から設定してください。',
          reasons: {
            named: { message: '{{contract}}は別の取引先のものです。この取引先の契約を選ぶか、取引先を空欄にして契約から設定してください。' },
          order_named: { message: '{{order}}は別の取引先のものです。この取引先の注文を選ぶか、取引先を空欄にして注文から設定してください。' },
          order_contract: { message: '{{order}}は別の契約に属しています。契約を空欄にして注文から設定するか、注文自身の契約を選んでください。' },
          apart: { message: '{{order}}と{{contract}}は別の取引先のものです。同じ取引先の注文と契約を選んでください。' },
          order_outside: { message: '{{order}}は{{contract}}に属していません。先に注文をこの契約に紐付けてください。支払計画と入金も一緒に移ります。または契約を空欄にしてください。' },
          },
        },
      },
    },
    invoice_number_unique: {
      refusals: {
        DUPLICATE_VALUE: { message: '請求書 {{ number }} はすでに {{ account }} に発行されています。その請求書を開くか、番号を再発行する前に取り消してください。' },
      },
    },
    invoice_number_unique_unseen: {
      refusals: {
        DUPLICATE_VALUE: { message: '請求書番号 {{ number }} は、この取引先の、あなたが開けない請求書ですでに使われています。番号を確認するか、管理者に問い合わせてください。' },
      },
    },
    invoice_named_source_open: {
      refusals: {
        VALIDATION_FAILED: { message: 'このレコードが指定した請求書発行依頼、受注、契約または取引先は、存在しないか、あなたが開けないものです。開けるレコードを選んでください。' },
      },
    },
    invoice_request_named_source_open: {
      refusals: {
        VALIDATION_FAILED: { message: 'このレコードが指定した請求書発行依頼、受注、契約または取引先は、存在しないか、あなたが開けないものです。開けるレコードを選んでください。' },
      },
    },
    invoice_source_unseen: {
      refusals: {
        VALIDATION_FAILED: { message: 'このレコードは、現在の取引先の、あなたが開けない請求書または入金計画に計上されているため、別の取引先には変更できません。管理者に問い合わせてください。' },
      },
    },
    payment_source_unseen: {
      refusals: {
        VALIDATION_FAILED: { message: 'このレコードは、現在の取引先の、あなたが開けない請求書または入金計画に計上されているため、別の取引先には変更できません。管理者に問い合わせてください。' },
      },
    },
    invoice_plan_step_guard: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'この入金計画は別の取引先のものです。この請求書の取引先の入金計画を選んでください。',
          reasons: {
            milestone_named: { message: '{{milestone}}は別の取引先のものです。この請求書の取引先の入金計画を選んでください。' },
          },
        },
      },
    },
    payment_row_stamp: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'この契約は別の取引先のものです。この取引先の契約を選ぶか、取引先を空欄にして契約から設定してください。',
          reasons: {
            named: { message: '{{contract}}は別の取引先のものです。この取引先の契約を選ぶか、取引先を空欄にして契約から設定してください。' },
          order_named: { message: '{{order}}は別の取引先のものです。この取引先の注文を選ぶか、取引先を空欄にして注文から設定してください。' },
          order_contract: { message: '{{order}}は別の契約に属しています。契約を空欄にして注文から設定するか、注文自身の契約を選んでください。' },
          apart: { message: '{{order}}と{{contract}}は別の取引先のものです。同じ取引先の注文と契約を選んでください。' },
          order_outside: { message: '{{order}}は{{contract}}に属していません。先に注文をこの契約に紐付けてください。支払計画と入金も一緒に移ります。または契約を空欄にしてください。' },
          },
        },
      },
    },
  },
  objects: {
    crm_billing_milestone: {
      // Record Payment on a payment plan step (hotcrm#2947).
      _actions: {
        record_payment: { label: '入金を登録' },
        // Request Invoice on a payment plan step (hotcrm#3056).
        request_invoice: {
          label: '請求書発行を依頼',
          description: 'このステップの予定金額で請求書発行依頼の下書きを作成します。取引先・注文・契約を引き継ぎ、税率は入力した値を使います。',
          submitText: '依頼を作成',
          successMessage: '請求書発行依頼 {{ result.output.requestNumber }} を下書きとして作成しました。内容を確認して提出してください。',
          params: {
            taxRate: {
              label: '税率／徴収率',
              helpText: '請求明細の付加価値税率（例：13、9、6、3）。作成後に依頼上で変更できます。',
            },
          },
        },
      },
      label: '入金計画',
      pluralLabel: '入金計画',
      description: '受注または契約から立てた、取引先の入金計画の 1 ステップ：いつ、いくら入金予定で、そのうちいくら入金済か',
      _validations: {
        billing_milestone_source: { message: 'このステップが属する注文または契約を選択してください。' },
      },
      fields: {
        owner_id: {
          label: '所有者',
        },
        name: {
          label: 'マイルストーン',
          help: '契約上のこのステップの呼び名。例：「前払い 30%」「稼働開始」「2 年目」。',
        },
        crm_sales_order: {
          label: '注文',
        },
        crm_contract: {
          label: '契約',
        },
        crm_account: {
          label: '取引先',
        },
        planned_amount: {
          label: '予定金額',
        },
        planned_date: {
          label: '予定日',
        },
        accepted_date: {
          label: '検収日',
          help: '検収時払いのステップ：顧客が検収した日。',
        },
        origin: {
          label: '作成元',
          help: 'このステップの作成方法：手入力、受注確定時の自動作成、または納品済み作業の請求処理。',
          options: {
            manual: '手入力',
            order_confirmation: '受注確定',
            billing: '請求処理',
          },
        },
        received_amount: {
          label: '入金済',
        },
        open_amount: {
          label: '未入金',
        },
        description: {
          label: 'メモ',
        },
      },
      _views: {
        all_billing_milestones: {
          label: 'すべての入金計画',
        },
        planned_this_month: {
          label: '今月の入金予定',
        },
        overdue_billing_milestones: {
          label: '期日超過の入金計画',
        },
      },
      _sections: {
        basic: {
          label: '入金計画',
        },
        plan: {
          label: '計画',
        },
        figures: {
          label: '回収状況',
        },
      },
    },
    crm_invoice: {
      label: '請求書',
      pluralLabel: '請求書',
      description: '経理が取引先に発行した請求書（受注または契約にひも付く）',
      _validations: {
        seller_is_company: { message: '販売会社には、種別が「会社」のビジネスユニットを指定してください。' },
        seller_is_company_check: { message: '販売会社には、種別が「会社」のビジネスユニットを指定してください。' },
        invoice_due_not_before_issue: { message: '支払期日（{{ record.due_date | date:iso }}）が発行日（{{ record.issue_date | date:iso }}）より前です。発行日以降の支払期日を入力してください。' },
        invoice_e_invoice_not_voided: { message: '全面デジタル化電子インボイス（数電発票）は取消できません。赤字訂正（紅冲）を申請してください。' },
        invoice_paper_void_in_issue_month: { message: '紙の請求書は発行月（{{ record.issue_date | date:iso }}）のうちにのみ取消できます。翌月以降は赤字訂正（紅冲）を申請してください。' },
        invoice_paper_void_copies_recovered: { message: '紙の請求書を取消すには「全片回収済み」にチェックを入れてください。すべての片を顧客から回収する必要があります。' },
        invoice_paper_void_date_window: { message: '取消日（{{ record.void_date | date:iso }}）は発行日（{{ record.issue_date | date:iso }}）以降、かつ今日以前の日付にしてください。' },
        invoice_red_reversal_confirmed: { message: '赤字の請求書は、確認書の確認が不要か確認済みになってから発行されます。相手方の確認を待つか、期限切れの場合は確認書を新たに起票してください。' },
      },
      fields: {
        crm_invoice_request: {
          label: '請求書発行依頼',
        },
        tax_amount: {
          label: '税額合計',
          help: '請求書の明細の税額の合計。',
        },
        amount_excl_tax: {
          label: '税抜金額合計',
          help: '税込合計から税額合計を差し引いた額。明細のない請求書では空欄。',
        },
        lines_amount: {
          label: '明細金額',
        },
        invoice_number: {
          label: '請求書番号',
          help: '経理が発行した請求書の番号。',
        },
        crm_sales_order: {
          label: '注文',
        },
        crm_contract: {
          label: '契約',
        },
        crm_billing_milestone: {
          label: '入金計画',
        },
        crm_account: {
          label: '取引先',
        },
        invoice_type: {
          label: '請求書種別',
          options: {
            vat_special: '増値税専用発票',
            vat_ordinary: '増値税普通発票',
          },
        },
        invoice_medium: {
          label: '請求書媒体',
          help: '全面デジタル化電子インボイスは取消できず、赤字訂正のみです。媒体が空の請求書は紙として扱います。',
          options: {
            e_invoice: '全面デジタル化電子インボイス',
            paper: '紙',
          },
        },
        invoice_kind: {
          label: '請求書名称',
          help: '種別と媒体を合わせた正式名称。保存時に自動で入力されます。',
          options: {
            e_vat_special: '電子発票（増値税専用発票）',
            e_vat_ordinary: '電子発票（普通発票）',
            paper_vat_special: '増値税専用発票（紙）',
            paper_vat_ordinary: '増値税普通発票（紙）',
          },
        },
        issue_date: {
          label: '発行日',
        },
        due_date: {
          label: '支払期日',
          help: '空欄の場合、発行日に契約の支払条件、契約にない場合は注文の支払条件を加えた日。どちらもない場合は入力してください。',
        },
        status: {
          label: 'ステータス',
          options: {
            issued: '発行済',
            cancelled: '取消',
            red_reversal_in_progress: '赤字訂正中',
            red_reversed: '赤字訂正済み',
          },
        },
        amount: {
          label: '税込合計',
          help: '発行額（税込）。',
        },
        paid_amount: {
          label: '入金済',
        },
        open_amount: {
          label: '未入金',
        },
        overpaid_amount: {
          label: '過入金',
          help: '請求額を超えて入金された額です。請求書は全額入金済みとして扱われ、超過分は他の請求書に充当されません。',
        },
        void_reason: {
          label: '取消理由',
          help: '紙の請求書を取消すときは必須です。',
        },
        void_date: {
          label: '取消日',
          help: '請求書の発行月内の日付。翌月以降、紙の請求書は赤字訂正のみです。',
        },
        copies_recovered: {
          label: '全片回収済み',
          help: '紙の請求書のすべての片を顧客から回収しました。紙の請求書を取消すときは必須です。',
        },
        void_late_reason: {
          label: '遅延登録の理由',
          help: '発行月の翌月に財務管理者が取消を登録する場合のみ：登録が遅れた理由。',
        },
        void_tax_confirmed: {
          label: '発行月に税務システムで取消済み',
          help: '発行月の翌月に取消を登録する場合のみ：この請求書は発行月のうちに税務システムで取消済みです。',
        },
        red_invoice_number: {
          label: '赤字請求書番号',
          help: '税務プラットフォームで発行された赤字請求書の番号。',
        },
        red_issue_date: {
          label: '赤字訂正日',
          help: '赤字請求書の発行日。',
        },
        red_confirmation_number: {
          label: '赤字確認書番号',
          help: '税務プラットフォームで起票した赤字発票情報確認書の番号。',
        },
        red_initiator: {
          label: '確認書の起票者',
          options: {
            seller: '当社（売手）',
            buyer: '相手方（買手）',
          },
        },
        red_confirmation_started_at: {
          label: '確認書の起票日時',
          help: '税務プラットフォームで確認書を起票した日時。相手方が 72 時間以内に確認しない確認書はプラットフォーム上で自動的に無効となり、新たに起票します。',
        },
        red_confirmation_status: {
          label: '確認状況',
          help: '買手が用途確認も記帳もしていなければ確認不要、そうでなければ相手方が確認します。72 時間確認されない確認書は無効となり、新たに起票します。',
          options: {
            not_needed: '確認不要',
            awaiting: '相手方の確認待ち',
            confirmed: '確認済み',
            expired: '期限切れ・無効',
          },
        },
        invoice_file: {
          label: '請求書ファイル',
        },
        source: {
          label: 'ソース',
          help: 'インポートには、スプレッドシート、会計ソフトのエクスポート、同じキーで書き込む ERP が含まれます。',
          options: {
            manual: '手入力',
            import: 'インポート',
          },
        },
        erp_ref: {
          label: 'ERP 参照番号',
          help: '経理システムでのこの請求書のキー。同じ会社の同じ参照番号の行をインポートすると、この請求書が更新されます。',
        },
        synced_at: {
          label: '同期日時',
        },
        owner_id: {
          label: '所有者',
        },
        seller_company: { label: '販売会社', help: '販売し、売主として記載される会社。このレコードが属する会社、または作成元の書類の売主が自動で入ります。変更しても、レコードを閲覧・編集できる人は変わりません。' },
      },
      // Red reversal on the invoice (hotcrm#3059).
      _actions: {
        void_invoice: {
          label: '取消',
          description: 'すべての片を顧客から回収したら、この紙の請求書を取消します。発行月の翌月は、財務管理者だけが遅延の理由を添えて取消を登録できます。',
          submitText: '取消',
          successMessage: '請求書 {{ record.invoice_number }} を取消しました。請求済には含まれなくなります。',
        },
        request_red_reversal: {
          label: '赤字訂正を申請',
          description: 'この請求書全体の赤字訂正を申請します。依頼は請求書発行依頼と同じ承認を経ます。',
          submitText: '赤字訂正を申請',
          successMessage: '赤字訂正依頼 {{ result.output.reversalNumber }} を承認に提出しました。請求書は赤字訂正中です。',
        },
        register_red_reversal: {
          label: '赤字訂正を登録',
          description: '税務プラットフォームでこの請求書に対して発行された赤字請求書を登録します。登録後、請求書は赤字訂正済みとなり、請求済に含まれなくなります。',
          submitText: '登録',
          successMessage: '請求書 {{ record.invoice_number }} の赤字訂正を登録しました。請求済には含まれなくなります。',
          refusals: {
            FORBIDDEN: {
              message: '赤字訂正を登録できるのは財務（売掛金担当または財務管理者）だけです。',
            },
            RECORD_NOT_FOUND: {
              message: 'この請求書はもう存在しません。',
            },
            VALIDATION_FAILED: {
              message: '赤字訂正は登録されませんでした。',
              reasons: {
                not_in_progress: {
                  message: '赤字訂正を登録できるのは、赤字訂正中の請求書だけです。',
                },
                not_approved: {
                  message: 'この請求書の赤字訂正依頼はまだ承認されていません。承認後に登録してください。',
                },
                details: {
                  message: '赤字請求書番号と赤字訂正日、確認書番号、起票者、確認状況を入力してください。',
                },
              },
            },
          },
        },
      },
      _views: {
        all_invoices: {
          label: 'すべての請求書',
        },
        seller_not_owning_company: { label: '販売会社と所属会社が異なる' },
      },
      _sections: {
        red_reversal: {
          label: '赤字訂正',
        },
        lines: {
          label: '明細',
        },
        basic: {
          label: '請求書',
        },
        void: {
          label: '取消',
        },
        source: {
          label: 'ソース',
        },
      },
    },
    // The account's billing info (hotcrm#3052).
    crm_billing_info: {
      label: '請求先情報',
      pluralLabel: '請求先情報',
      description: '取引先に請求書を発行するための情報：請求書宛名、納税者番号、銀行、送付先',
      fields: {
        invoice_title: {
          label: '購入者名称',
          help: '請求書に印字される購入者名と完全に同じもの。',
        },
        crm_account: {
          label: '取引先',
        },
        tax_id: {
          label: '購入者納税者番号',
          help: '購入者の統一社会信用コードまたは納税者識別番号。',
        },
        billing_address: {
          label: '購入者住所',
        },
        billing_phone: {
          label: '購入者電話番号',
        },
        bank_name: {
          label: '購入者取引銀行',
        },
        bank_account: {
          label: '購入者銀行口座番号',
        },
        default_invoice_type: {
          label: '既定の請求書種別',
          options: {
            vat_special: '増値税専用発票',
            vat_ordinary: '増値税普通発票',
          },
        },
        default_invoice_medium: {
          label: '既定の請求書媒体',
          options: {
            e_invoice: '全面デジタル化電子インボイス',
            paper: '紙',
          },
        },
        recipient_name: {
          label: '受取人',
        },
        recipient_mobile: {
          label: '受取人携帯電話',
        },
        mailing_address: {
          label: '郵送先住所',
          help: '紙の請求書の郵送先。',
        },
        receiving_email: {
          label: '受取メールアドレス',
          help: '電子インボイスの送信先。',
        },
        is_default: {
          label: '既定',
          help: '取引先の既定の請求先情報。1件を既定にすると他の既定は外れます。無効の請求先情報は既定になりません。',
        },
        disabled: {
          label: '無効',
          help: '記録として残し、請求書の申請時には表示しません。',
        },
        owner_id: {
          label: '所有者',
        },
      },
      _views: {
        all_billing_info: {
          label: 'すべての請求先情報',
        },
      },
      _sections: {
        buyer: {
          label: '購入者情報',
        },
        recipient: {
          label: '受取情報',
        },
        status: {
          label: '状態',
        },
      },
    },
    crm_payment: {
      label: '入金',
      pluralLabel: '入金',
      description: '取引先からの入金：入金計画、受注、契約に対応するもの、またはまだどれにも対応しないもの',
      _validations: {
        payment_amount_above_zero: { message: '入金の金額は 0 より大きくしてください。' },
      },
      fields: {
        owner_id: {
          label: '所有者',
        },
        payment_number: {
          label: '入金番号',
        },
        crm_sales_order: {
          label: '注文',
        },
        crm_contract: {
          label: '契約',
        },
        crm_invoice: {
          label: '請求書',
        },
        crm_billing_milestone: {
          label: '入金計画',
        },
        crm_account: {
          label: '取引先',
        },
        payment_date: {
          label: '入金日',
        },
        amount: {
          label: '金額',
        },
        method: {
          label: '方法',
          options: {
            bank_transfer: '銀行振込',
            other: 'その他',
          },
        },
        source: {
          label: 'ソース',
          options: {
            manual: '手入力',
            import: 'インポート',
          },
        },
        erp_ref: {
          label: 'ERP 参照番号',
          help: '経理システムでのこの入金のキー。同じ会社の同じ参照番号の行をインポートすると、この入金が更新されます。',
        },
        synced_at: {
          label: '同期日時',
        },
      },
      _views: {
        all_payments: {
          label: 'すべての入金',
        },
      },
      _sections: {
        basic: {
          label: '入金',
        },
        source: {
          label: 'ソース',
        },
      },
    },
    // The order's figures, added by this package through `objectExtensions`
    // (hotcrm#2560).
    // The invoice request and its lines (hotcrm#3054).
    crm_invoice_request: {
      label: '請求書発行依頼',
      pluralLabel: '請求書発行依頼',
      description: '営業が受注または契約の請求書発行を財務に依頼します。明細行と請求先情報を含みます',
      fields: {
        request_number: {
          label: '依頼番号',
        },
        crm_account: {
          label: '取引先',
        },
        crm_sales_order: {
          label: '受注',
        },
        crm_contract: {
          label: '契約',
        },
        total_amount: {
          label: '税込合計',
          help: '各明細行の税込合計の合計。',
        },
        total_amount_excl_tax: {
          label: '税抜金額合計',
          help: '税込合計から税額合計を差し引いた額：各明細行の税抜金額の合計。',
        },
        total_tax: {
          label: '税額合計',
          help: '各明細行の税額（行ごとに1銭単位で丸め）の合計。',
        },
        unregistered_amount: {
          label: '未登録額',
          help: '金額のうち、まだ請求書として登録されていない部分。依頼が承認中・発行待ち・一部発行済みの間は、受注と契約の「依頼中」に計上されます。',
        },
        invoice_remarks: {
          label: '請求書備考',
          help: '請求書の備考欄に印字される内容。',
        },
        registered_amount: {
          label: '登録済み請求書金額',
          help: 'この依頼に登録された請求書の合計：発行済みのものと、赤字訂正済みのもの（赤字訂正後は新しい依頼で改めて依頼します）。取消済みの請求書は含みません。',
        },
        senior_approver: {
          label: '上位承認者',
          help: '承認が 2 段階になる前に提出された依頼での、依頼者の上司の上司。それ以降の依頼では空です。',
        },
        notes: {
          label: '依頼メモ',
          help: '財務が請求書を発行する際に知っておくべきこと。',
        },
        status: {
          label: 'ステータス',
          options: {
            draft: '下書き',
            in_approval: '承認中',
            to_invoice: '発行待ち',
            partly_invoiced: '一部発行済み',
            invoiced: '発行済み',
            rejected: '却下',
            withdrawn: '取り下げ',
            cancelled: '取消',
          },
        },
        requested_by: {
          label: '依頼者',
        },
        approver: {
          label: '現在の承認者',
          help: '現在この依頼を判断する人：依頼者の上司。売掛金担当が判断する間は空です。',
        },
        available_to_request: {
          label: '依頼可能額',
          help: '受注（受注がなければ契約）でこの依頼に使える額：未請求から他の依頼が確保している額を引いたもの。0 を下回りません。',
        },
        quota_check: {
          label: '枠チェック',
          help: '「依頼可能額超過」は、金額が依頼可能額を上回ったことを示します。他の依頼、受注金額の減額、直接登録された請求書が一部を使いました。却下するかは財務が判断します。',
          options: {
            within: '依頼可能額内',
            over: '依頼可能額超過',
          },
        },
        order_check: {
          label: '注文チェック',
          help: '「注文未確定」または「注文キャンセル済み」は、依頼の提出後に注文が下書きに戻されたか、キャンセルされたことを示します。却下するかは承認者が判断します。',
          options: {
            not_confirmed: '注文未確定',
            cancelled: '注文キャンセル済み',
          },
        },
        submitted_at: {
          label: '提出日時',
        },
        cancel_reason: {
          label: '取消理由',
          help: '発行待ちの依頼を財務が取り消すときは必須です。',
        },
        invoicing_completed_at: {
          label: '発行完了日時',
        },
        crm_billing_info: {
          label: '請求先情報',
        },
        billing_reminder: {
          label: '請求先情報の注意',
          help: '承認前に確認すべき請求先情報：この請求先情報の初回利用、前回承認された依頼との相違、提出後の請求先情報の変更、または全面デジタル化された電子の特別請求書で住所・電話番号・銀行・口座がないこと。注意のみで、止めることはありません。',
          options: {
            first_use: '初回利用',
            differs_from_last: '前回の請求書と相違',
            changed_after_submit: '提出後に請求先情報が変更',
            incomplete: '情報不足',
          },
        },
        billing_differences: {
          label: '前回の請求書からの変更',
          help: 'この請求先情報で前回承認された依頼と異なる購入者情報。',
          options: {
            invoice_title: '購入者名称',
            tax_id: '購入者納税者番号',
            billing_address: '購入者住所',
            billing_phone: '購入者電話番号',
            bank_name: '購入者取引銀行',
            bank_account: '購入者銀行口座番号',
          },
        },
        billing_missing: {
          label: '不足している情報',
          help: '全面デジタル化された電子の特別請求書の提出時に不足していた購入者情報。なくても発行できます。',
          options: {
            invoice_title: '購入者名称',
            tax_id: '購入者納税者番号',
            billing_address: '購入者住所',
            billing_phone: '購入者電話番号',
            bank_name: '購入者取引銀行',
            bank_account: '購入者銀行口座番号',
          },
        },
        invoice_type: {
          label: '請求書種別',
          options: {
            vat_special: '増値税専用発票',
            vat_ordinary: '増値税普通発票',
          },
        },
        invoice_medium: {
          label: '請求書媒体',
          options: {
            e_invoice: '全面デジタル化電子インボイス',
            paper: '紙',
          },
        },
        invoice_title: {
          label: '購入者名称',
        },
        tax_id: {
          label: '購入者納税者番号',
        },
        billing_address: {
          label: '購入者住所',
        },
        billing_phone: {
          label: '購入者電話番号',
        },
        bank_name: {
          label: '購入者取引銀行',
        },
        bank_account: {
          label: '購入者銀行口座番号',
        },
        recipient_name: {
          label: '受取人',
        },
        recipient_mobile: {
          label: '受取人携帯電話',
        },
        mailing_address: {
          label: '郵送先住所',
        },
        receiving_email: {
          label: '受取メールアドレス',
        },
        owner_id: {
          label: '所有者',
        },
        seller_company: { label: '販売会社', help: '販売し、売主として記載される会社。このレコードが属する会社、または作成元の書類の売主が自動で入ります。変更しても、レコードを閲覧・編集できる人は変わりません。' },
      },
      _views: {
        all_invoice_requests: {
          label: 'すべての請求書発行依頼',
        },
        my_invoice_requests: {
          label: '自分の請求書発行依頼',
        },
        invoice_requests_to_approve: {
          label: '自分の承認待ち',
          emptyState: {
            title: 'ここにあなたの承認を待つものはありません',
            message: '「マイワーク」の「受信トレイ」にだけ表示される承認もあります。そちらもご確認ください。',
          },
        },
        invoice_requests_to_invoice: {
          label: '発行待ち',
        },
        seller_not_owning_company: { label: '販売会社と所属会社が異なる' },
      },
      _sections: {
        request: {
          label: '一般',
        },
        buyer: {
          label: '購入者情報',
        },
        invoice: {
          label: '発票情報',
        },
        lines: {
          label: '明細行',
        },
        recipient: {
          label: '受取情報',
        },
        review: {
          label: '承認',
        },
      },
      _validations: {
        seller_is_company: { message: '販売会社には、種別が「会社」のビジネスユニットを指定してください。' },
        seller_is_company_check: { message: '販売会社には、種別が「会社」のビジネスユニットを指定してください。' },
        invoice_request_order_or_contract: {
          message: 'この請求書の対象となる受注または契約を選択してください。',
        },
        invoice_request_status_progression: {
          message: 'このステータス変更はできません。請求書発行依頼は 下書き → 承認中 → 発行待ち → 一部発行済み → 発行済み と進みます。却下または取り下げられた依頼は修正して再提出するか、取り消します。発行待ちの依頼は財務が取り消せます。',
        },
      },
      _actions: {
        submit_invoice_request: {
          label: '提出',
          successMessage: '請求書発行依頼 {{ record.request_number }} を承認に提出しました。',
        },
        cancel_invoice_request: {
          label: '依頼を取消',
          confirmText: 'この請求書発行依頼を取り消しますか？取り消した依頼は再開できません。',
          cancelText: '戻る',
          successMessage: '請求書発行依頼 {{ record.request_number }} を取り消しました。',
        },
        finance_cancel_invoice_request: {
          label: '依頼を取消',
          successMessage: '請求書発行依頼 {{ record.request_number }} を取り消しました。',
        },
        complete_invoicing: {
          label: '発行完了',
          confirmText: '発行完了にしますか？この依頼で未発行の部分は締められます。',
          successMessage: '依頼 {{ record.request_number }} の発行が完了しました。',
        },
        // Register Invoice (hotcrm#3057).
        register_invoice: {
          label: '請求書を登録',
          description: 'この依頼に対して発行した請求書を登録します。税率別の明細は依頼から引き継ぎます。',
          submitText: '登録',
          successMessage: '依頼 {{ record.request_number }} に請求書を登録しました。実際の発行内容と異なる場合は、請求書の明細を修正してください。',
          refusals: {
            FORBIDDEN: {
              message: '請求書を登録できるのは財務（売掛金担当または財務管理者）だけです。',
            },
            RECORD_NOT_FOUND: {
              message: 'この請求書発行依頼はもう存在しません。',
            },
            VALIDATION_FAILED: {
              message: '請求書は登録されませんでした。',
              reasons: {
                not_to_invoice: {
                  message: '請求書は「発行待ち」または「一部発行済み」の依頼にのみ登録できます。',
                },
                number_and_date: {
                  message: '請求書番号と発行日を入力してください。',
                },
                nothing_left: {
                  message: 'この依頼の明細はすべての税率で登録済みです。登録済み請求書の明細を修正するか、発行完了にしてください。',
                },
              },
            },
          },
        },
        copy_order_lines: {
          label: '受注明細からコピー',
          description: '受注の各明細行について、品目名・数量・単価を入力した税率で1行ずつ追加します。',
          submitText: 'コピー',
          successMessage: '受注の明細を請求書発行依頼 {{ record.request_number }} にコピーしました。',
          params: {
            tax_rate: {
              label: '税率／徴収率',
              helpText: 'コピーするすべての行に適用されます。税率が異なる行は、コピー後に行ごとに変更してください。',
            },
          },
          refusals: {
            FORBIDDEN: {
              message: 'この依頼の依頼者と所有者だけが明細をコピーできます。',
            },
            RECORD_NOT_FOUND: {
              message: 'この請求書発行依頼はもう存在しません。',
            },
            VALIDATION_FAILED: {
              message: '明細はコピーされませんでした。',
              reasons: {
                not_open: {
                  message: 'この請求書発行依頼は提出済みのため、明細はロックされています。変更するには取り下げてください。',
                },
                no_order: {
                  message: 'この請求書発行依頼には受注がありません。先に受注を選択するか、明細を入力してください。',
                },
                no_rate: {
                  message: '税率を 0 から 100 の範囲で入力してください。',
                },
                no_order_lines: {
                  message: 'この受注にはコピーできる明細がありません。',
                },
              },
            },
          },
        },
      },
    },
    // The red reversal request on an invoice (hotcrm#3059).
    crm_invoice_reversal: {
      label: '赤字訂正依頼',
      pluralLabel: '赤字訂正依頼',
      description: '発行済みの請求書全体を赤字訂正する依頼。理由を添え、請求書発行依頼と同じ承認で決まります',
      _validations: {
        invoice_reversal_status_progression: {
          message: 'このステータス変更はできません。赤字訂正依頼は 承認中 → 承認済み → 登録済み と進むか、承認中に却下・取り下げとなります。却下・取り下げの依頼はそのままで、必要なら請求書で新たに依頼します。',
        },
      },
      fields: {
        reversal_number: { label: '依頼番号' },
        crm_invoice: { label: '請求書' },
        crm_account: { label: '取引先' },
        amount: { label: '税込合計', help: '請求書の税込金額：赤字訂正は全額を取り消します。' },
        reason: {
          label: '理由',
          options: {
            wrong_invoice: '請求書の誤り',
            goods_returned: '返品',
            service_stopped: 'サービス中止',
            sales_allowance: '値引き',
            other: 'その他',
          },
        },
        description: { label: '説明', help: '何があったか。承認者と財務のために記入します。理由が「その他」のときは必須です。' },
        attachment: { label: '添付ファイル' },
        status: {
          label: 'ステータス',
          options: {
            in_approval: '承認中',
            approved: '承認済み',
            registered: '登録済み',
            rejected: '却下',
            withdrawn: '取り下げ',
          },
        },
        requested_by: { label: '依頼者' },
        approver: { label: '承認者', help: '現在この依頼を判断する人：依頼者の上司。売掛金担当が判断する間は空です。' },
        senior_approver: { label: '上位承認者', help: '承認が 2 段階になる前に提出された依頼での、依頼者の上司の上司。それ以降の依頼では空です。' },
        submitted_at: { label: '提出日時' },
        registered_at: { label: '登録日時' },
        owner_id: {
          label: '所有者',
        },
      },
      _views: {
        all_invoice_reversals: { label: 'すべての赤字訂正依頼' },
        my_invoice_reversals: { label: '自分の赤字訂正依頼' },
        reversals_to_register: { label: '登録待ちの赤字訂正' },
      },
      _sections: {
        request: { label: '依頼' },
        review: { label: '承認' },
      },
    },
    // The invoice's lines per tax rate (hotcrm#3057).
    crm_invoice_line: {
      label: '請求書明細',
      pluralLabel: '請求書明細',
      description: '請求書が一つの税率で計上する金額と税額',
      _validations: {
        tax_differs_from_computed: { message: '保存されました。金額または税率が変わりましたが、税額は手入力されたため変更していません。税額が請求書の金額のままか確認してください。' },
      },
      fields: {
        crm_invoice: {
          label: '請求書',
        },
        tax_rate: {
          label: '税率／徴収率',
          help: 'この行の付加価値税率（例：13、9、6、3）。',
        },
        line_title: {
          label: '明細',
        },
        amount: {
          label: '税込合計',
          help: 'この税率で請求書が計上する税込金額。',
        },
        amount_excl_tax: {
          label: '税抜金額',
          help: '税込合計から税額を差し引いた額。',
        },
        tax: {
          label: '税額',
          help: 'この税率で請求書に印字された税額。空欄なら 金額 ÷ (1 + 税率) × 税率 を1円未満で四捨五入した値。手入力した税額を除き、後で金額や税率を変えると再計算されます。',
        },
        owner_id: {
          label: '所有者',
        },
      },
      _sections: {
        line: {
          label: '明細',
        },
      },
    },
    crm_invoice_request_line: {
      label: '請求書発行依頼明細',
      pluralLabel: '請求書発行依頼明細',
      description: '請求書発行依頼の1行：品名、規格、数量、単価、税率',
      fields: {
        crm_invoice_request: {
          label: '請求書発行依頼',
        },
        line_number: {
          label: '行番号',
        },
        item_name: {
          label: '品目名',
          help: '請求書の行に印字される名称。',
        },
        specification: {
          label: '規格・型番',
        },
        unit: {
          label: '単位',
          help: '請求書の明細行に印字される単位（例：セット、個、月）。',
        },
        quantity: {
          label: '数量',
        },
        unit_price: {
          label: '税込単価',
        },
        amount_excl_tax: {
          label: '税抜金額',
          help: '税込合計から税額を差し引いた額。',
        },
        tax_rate: {
          label: '税率／徴収率',
          help: 'この行の増値税率。例：13、9、6、3。',
        },
        amount: {
          label: '税込合計',
          help: '数量 × 税込単価を1銭単位で丸めたもの。保存時に計算されます。',
        },
        tax: {
          label: '税額',
          help: '税込合計 ÷ (1 + 税率) × 税率、1 セント（分）単位で四捨五入。保存時に計算。',
        },
        owner_id: {
          label: '所有者',
        },
      },
      _sections: {
        line: {
          label: '明細',
        },
      },
    },
    crm_sales_order: {
      // The rules this package adds to the order (hotcrm#2827).
      _validations: {
        reconfirm_total_below_received: { message: 'この受注の合計金額（{{ record.total_price | number:2 }}）が、すでに入金された額（{{ record.received_amount | number:2 }}）を下回っています。過入金を先に処理するか、合計金額をその額以上にしてから確定してください。' },
        reconfirm_total_below_invoiced: { message: 'この受注の合計金額（{{ record.total_price | number:2 }}）が、すでに請求された額（{{ record.invoiced_amount | number:2 }}）と進行中の請求書発行依頼が確保している額（{{ record.requested_amount | number:2 }}）の合計を下回っています。請求書または依頼を先に取消・修正するか、合計金額を両者の合計以上にしてから確定してください。' },
      },
      fields: {
        planned_amount: {
          label: '回収予定',
          help: '回収計画の各ステップの予定金額の合計。',
        },
        invoiced_amount: {
          label: '請求済',
          help: '発行済み請求書の金額の合計。赤字訂正中の請求書も含みます。取消済み・赤字訂正済みの請求書は含みません。',
        },
        received_amount: {
          label: '入金済',
          help: '受領した入金の合計。',
        },
        unpaid_amount: {
          label: '未入金',
          help: '合計金額から入金済を差し引いた額。0 未満は金額を超えて入金されたことを示し、「入金超過」にその額が表示されます。キャンセルした注文は 0 です。',
        },
        uninvoiced_amount: {
          label: '未請求',
          help: '合計金額から請求済（発行済の請求書）を差し引いた額。0 未満は金額を超えて請求されたことを示し、「請求超過」にその額が表示されます。キャンセルした注文は 0 です。',
        },
        over_received_amount: {
          label: '入金超過',
          help: '金額を超えて入金された額。未入金が 0 未満のときに表示され、それ以外は空です。',
        },
        over_invoiced_amount: {
          label: '請求超過',
          help: '金額を超えて請求された額。未請求が 0 未満のときに表示され、それ以外は空です。',
        },
        requested_amount: {
          label: '依頼中',
          help: '承認中・発行待ち・一部発行済みの請求書発行依頼のうち、まだ請求書として登録されていない額の合計。',
        },
        available_to_request: {
          label: '依頼可能額',
          help: '未請求から依頼中を引いた額。0 を下回りません。新しい請求書発行依頼でまだ依頼できる額です。',
        },
        plan_differs: {
          label: '入金計画が受注金額と不一致',
          help: '入金計画の合計が受注の合計金額と一致しません。計画を編集・分割・追加して、受注金額と合うようにしてください。',
        },
      },
    },
    // The contract's and the account's receivables figures, added by this
    // package through `objectExtensions` (#2416).
    crm_contract: {
      // The rules this package adds to the contract (hotcrm#3053).
      _validations: {
        contract_value_below_received: { message: '枠契約の契約金額は、その契約ですでに入金された額（{{ record.received_amount | number:2 }}）を下回ることはできません。過入金を先に処理するか、その額以上の金額を指定してください。' },
        contract_value_below_invoiced: { message: '枠契約の契約金額は、その契約ですでに請求された額（{{ record.invoiced_amount | number:2 }}）と進行中の請求書発行依頼が確保している額（{{ record.requested_amount | number:2 }}）の合計を下回ることはできません。請求書または依頼を先に取消・修正するか、両者の合計以上の金額を指定してください。' },
      },
      fields: {
        planned_amount: {
          label: '回収予定',
          help: '回収計画の各ステップの予定金額の合計。',
        },
        invoiced_amount: {
          label: '請求済',
          help: '発行済み請求書の金額の合計。赤字訂正中の請求書も含みます。取消済み・赤字訂正済みの請求書は含みません。',
        },
        received_amount: {
          label: '入金済',
          help: '受領した入金の合計。',
        },
        unpaid_amount: {
          label: '未入金',
          help: '契約に受注がある場合は受注金額、ない場合は契約金額から、入金済を差し引いた額。0 未満は金額を超えて入金されたことを示し、「入金超過」にその額が表示されます。',
        },
        uninvoiced_amount: {
          label: '未請求',
          help: '契約に受注がある場合は受注金額、ない場合は契約金額から、請求済（発行済の請求書）を差し引いた額。0 未満は金額を超えて請求されたことを示し、「請求超過」にその額が表示されます。',
        },
        over_received_amount: {
          label: '入金超過',
          help: '金額を超えて入金された額。未入金が 0 未満のときに表示され、それ以外は空です。',
        },
        over_invoiced_amount: {
          label: '請求超過',
          help: '金額を超えて請求された額。未請求が 0 未満のときに表示され、それ以外は空です。',
        },
        requested_amount: {
          label: '依頼中',
          help: '承認中・発行待ち・一部発行済みの請求書発行依頼のうち、まだ請求書として登録されていない額の合計。',
        },
        available_to_request: {
          label: '依頼可能額',
          help: '未請求から依頼中を引いた額。0 を下回りません。新しい請求書発行依頼でまだ依頼できる額です。',
        },
        order_count: {
          label: '受注数',
        },
        // What the contract adds to its account's figures (hotcrm#3138).
        received_off_order: {
          label: '受注に紐づかない入金',
        },
        invoiced_off_order: {
          label: '受注に紐づかない請求',
        },
        account_unpaid: {
          label: '取引先に計上する未入金',
          help: '契約が取引先の「未入金」に加える額：受注がなければ契約自身の未入金、受注があれば 0 から受注に紐づかない入金を差し引いた額。',
        },
        account_uninvoiced: {
          label: '取引先に計上する未請求',
          help: '契約が取引先の「未請求」に加える額：受注がなければ契約自身の未請求、受注があれば 0 から受注に紐づかない発行済の請求書を差し引いた額。',
        },
      },
    },
    crm_account: {
      fields: {
        invoiced_amount: {
          label: '請求済',
          help: '発行済み請求書の金額の合計。赤字訂正中の請求書も含みます。取消済み・赤字訂正済みの請求書は含みません。',
        },
        received_amount: {
          label: '入金済',
          help: '受領した入金の合計。',
        },
        unpaid_amount: {
          label: '未入金',
          help: '取引先の確定済・完了済の受注と、受注のない締結済の契約が、それぞれまだ入金されていない額（各金額から入金済を差し引いた額）の合計から、受注のある契約で受注に紐づかない入金を差し引いた額。過入金の取引は負の値として他の取引と相殺され、合計が 0 未満のときは「入金超過」にその額が表示されます。',
        },
        uninvoiced_amount: {
          label: '未請求',
          help: '取引先の確定済・完了済の受注と、受注のない締結済の契約が、それぞれまだ請求していない額（各金額から発行済の請求書を差し引いた額）の合計から、受注のある契約で受注に紐づかない発行済の請求書を差し引いた額。過請求の取引は負の値として他の取引と相殺され、合計が 0 未満のときは「請求超過」にその額が表示されます。',
        },
        over_received_amount: {
          label: '入金超過',
          help: '金額を超えて入金された額。未入金が 0 未満のときに表示され、それ以外は空です。',
        },
        over_invoiced_amount: {
          label: '請求超過',
          help: '金額を超えて請求された額。未請求が 0 未満のときに表示され、それ以外は空です。',
        },
        // The account's invoice quota (hotcrm#3060).
        requested_amount: {
          label: '依頼中',
          help: 'この取引先の承認中・発行待ち・一部発行済みの請求書発行依頼のうち、まだ請求書として登録されていない額の合計。',
        },
        available_to_request: {
          label: '依頼可能額',
          help: 'この取引先の未請求から依頼中を引いた額。0 を下回りません。各依頼は、選んだ注文または契約自身の依頼可能額で判定されます。',
        },
        unpaid_on_orders: {
          label: '受注の未入金',
        },
        unpaid_on_contracts: {
          label: '契約の未入金',
        },
        uninvoiced_on_orders: {
          label: '受注の未請求',
        },
        uninvoiced_on_contracts: {
          label: '契約の未請求',
        },
      },
    },
  },
  // Record Payment's screens (hotcrm#2947); the step names are in
  // `./flow-steps.ts`.
  flows: {
    billing_owner_fill: {
      refusals: {
        end_truncated: { message: `この実行は、所有者のない同じ種類の記録を一回の上限である ${OWNER_FILL_LIMIT} 件読みました。まだ残りがあるかもしれません。一時間後の次の実行が続きを処理します。毎回このように終わる場合は、拒否された記録があります。この実行のステップで確認し、先に直してください。` },
      },
    },
    // The red reversal request's approval step names, and Request Red Reversal's refusals (hotcrm#3059).
    invoice_reversal_approval: {
      approvals: {
        manager_review: { label: '上司の承認' },
        senior_review: { label: '上位承認者の承認（2 段階化以前の依頼）' },
        finance_review: { label: '売掛金担当の承認' },
      },
    },
    // Void's refusals (hotcrm#3141).
    invoice_void: {
      refusals: {
        refuse_missing: { message: 'この請求書はもう存在しないか、開く権限がありません。取消されませんでした。' },
        refuse_not_issued: { message: '取消できるのは発行済みの請求書だけです。取消されませんでした。' },
        refuse_e_invoice: { message: '全面デジタル化電子インボイス（数電発票）は取消できません。赤字訂正（紅冲）を申請してください。' },
      },
    },
    invoice_request_red_reversal: {
      refusals: {
        refuse_missing: { message: 'この請求書はもう存在しないか、開く権限がありません。赤字訂正は申請されませんでした。' },
        refuse_in_progress: { message: 'この請求書はすでに赤字訂正中です。新たな申請はされませんでした。' },
        refuse_not_issued: { message: '赤字訂正できるのは発行済みの請求書だけです。赤字訂正は申請されませんでした。' },
      },
    },
    // The step names the approval request shows (hotcrm#3057).
    invoice_request_approval: {
      approvals: {
        manager_review: { label: '上司の承認' },
        senior_review: { label: '上位承認者の承認（2 段階化以前の依頼）' },
        finance_review: { label: '売掛金担当の承認' },
      },
    },
    // Request Invoice's refusals and the line's item name (hotcrm#3056); the
    // item is stored text, picked in the organization's language.
    billing_milestone_request_invoice: {
      refusals: {
        refuse_missing: { message: 'この入金計画のステップは存在しないか、開く権限がありません。請求書発行は依頼されませんでした。' },
        refuse_rate: { message: '税率を 0〜100 で入力してください。請求書発行は依頼されませんでした。' },
      },
      records: {
        create_line: { fields: { item_name: '{{ sourceName | truncate:170 }} {{ stepRecord.name }}' } },
      },
    },
    billing_milestone_record_payment: {
      refusals: {
        refuse_missing: { message: 'この入金計画のステップは存在しないか、開く権限がありません。入金は登録されませんでした。' },
        refuse_cancelled: { message: 'この入金計画のステップの注文はキャンセルされています。入金は登録されませんでした。' },
        refuse_received: { message: 'この入金計画のステップはすでに全額入金済みです。入金は登録されませんでした。' },
      },
      screens: {
        payment_form: {
          title: '入金を登録',
          description: '入金はこの入金計画のステップに登録されます。ステップに注文や契約がある場合は、それらにも登録されます。',
          fields: {
            stepLink: { label: '入金計画' },
            orderLink: { label: '注文' },
            contractLink: { label: '契約' },
            paymentDate: { label: '入金日' },
            amount: { label: '金額' },
            method: { label: '方法', options: { bank_transfer: '銀行振込', other: 'その他' } },
          },
        },
        result: {
          title: '入金を登録しました',
          description: '入金をこの入金計画のステップに登録しました。ステップの入金済みと未入金に反映されています。',
          fields: { paymentLink: { label: '入金を開く' } },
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
          label: '入金計画',
        },
        nav_my_invoice_requests: {
          label: '自分の請求書発行依頼',
        },
        nav_invoice_requests_to_approve: {
          label: '自分の承認待ち',
        },
        nav_my_invoice_reversals: {
          label: '自分の赤字訂正依頼',
        },
        nav_help_o2c: {
          label: '受注から入金マニュアル',
        },
      },
    },
    // This package's own app, finance's (#2465).
    crm_o2c: {
      label: '受注から入金',
      description: '請求書・入金・回収計画と、それらが属する契約と取引先',
      navigation: {
        group_receivables: { label: '売掛金' },
        group_follow_up: { label: 'フォローアップ' },
        group_customers: { label: '注文・契約・取引先' },
        group_work: { label: 'マイワーク' },
        group_help: { label: 'ヘルプ' },
        nav_invoices: { label: '請求書' },
        nav_payments: { label: '入金' },
        nav_billing_info: { label: '請求先情報' },
        group_invoice_requests: { label: '請求書発行依頼' },
        nav_invoice_requests_to_invoice: { label: '発行待ち' },
        nav_reversals_to_register: { label: '登録待ちの赤字訂正' },
        nav_invoice_requests: { label: 'すべての請求書発行依頼' },
        nav_my_invoice_requests: { label: '自分の請求書発行依頼' },
        nav_invoice_requests_to_approve: { label: '自分の承認待ち' },
        nav_invoice_reversals: { label: '赤字訂正依頼' },
        nav_billing_milestones: { label: '入金計画' },
        nav_overdue_billing_milestones: { label: '期日超過の入金計画' },
        nav_planned_this_month: { label: '今月の入金予定' },
        nav_approval_requests: { label: '受信トレイ' },
        nav_help_o2c: { label: '受注から入金マニュアル' },
      },
    },
  },
  books: {
    crm_o2c_manual: {
      label: 'HotCRM 受注から入金マニュアル',
      description: '回収計画、請求書、入金：各数値が何を数え、誰が入力するか。',
      groups: {
        o2c: {
          label: '受注から入金',
        },
      },
    },
  },
  // An import mapping's label, as the import wizard offers it (a key
  // since 18.6.0; before it the wizard showed the English text in every locale).
  mappings: {
    crm_invoice_import: { label: '請求書インポート (CSV)' },
    crm_payment_import: { label: '入金インポート (CSV)' },
  },
};

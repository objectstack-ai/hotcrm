// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { ObjectTranslationData } from '@objectstack/spec/system';

/**
 * 日本語 (ja-JP) — `objects` translations for the COMMERCE family:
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
 * `src/sales/translations/ja-JP.ts`.
 */
export const commerce: Record<string, ObjectTranslationData> = {
  crm_contract: {
    _validations: {
      seller_is_company: { message: '販売会社には、種別が「会社」のビジネスユニットを指定してください。' },
      seller_is_company_check: { message: '販売会社には、種別が「会社」のビジネスユニットを指定してください。' },
      framework_total_equals_source_order: { message: '契約総額が関連注文の金額と同じです。' },
      framework_total_equals_source_order_check: { message: '契約総額が関連注文の金額と同じです。枠契約全体で合意した総額であることを確認してください。' },
      end_after_start: {
        message: '終了日は開始日より後である必要があります',
      },
      in_approval_needs_billing_frequency: {
        message: '契約を承認に送る前に、請求サイクルを選択してください。',
      },
      activated_needs_billing_frequency: {
        message: '契約は請求頻度を指定して有効にします。ステータスを有効にする前に請求頻度を選択してください。',
      },
      contract_status_progression: {
        message: 'このステータス変更はできません。契約は 下書き → 承認中 → 署名待ち → 有効 → 期限切れ と進みます。承認中と署名待ちは下書きに戻せ、期限切れより前のどのステータスも解約にできます。期限切れと解約は最終状態です。更新は新しい契約です。',
      },
    },
    label: '契約',
    pluralLabel: '契約',
    description: '顧客と締結した法的な契約・合意',
    fields: {
      contract_number: { label: '契約番号' },
      name: { label: '契約名' },
      crm_account: { label: '取引先' },
      crm_contact: { label: '主担当者' },
      crm_opportunity: { label: '関連商談' },
      owner_id: { label: '契約担当者' },
      status: {
        label: 'ステータス',
        options: {
          draft: '下書き', in_approval: '承認中', pending_signature: '署名待ち', activated: '有効',
          expired: '期限切れ', terminated: '解約',
        },
      },
      contract_term_months: { label: '契約期間（月）' },
      submitted_by: { label: '申請者' },
      approval_amount: { label: '承認金額', help: '承認の判断に使う金額：注文契約は注文金額、それ以外は契約金額。承認申請時に記録されます。' },
      source_order_amount: { label: '元注文金額', help: 'この枠契約の起草元の注文の、契約を承認申請した時点の合計金額です。' },
      source_order_discount: { label: '元注文割引率 %', help: '元注文の、契約を承認申請した時点の標準価格に対する最大割引率です。標準価格のない明細があると空になります。' },
      status_change_reason: { label: 'ステータス変更理由', help: '管理者が最後にステータスを手動で設定した理由。「ステータス設定」が記録します。' },
      termination_reason: { label: '解約理由', help: '契約を解約した理由。「解約」が記録します。' },
      terminated_on: { label: '解約日', help: '契約が解約になった日。' },
      start_date: { label: '開始日' },
      end_date: { label: '終了日' },
      contract_value: { label: '契約金額', help: '枠契約では、紐付く受注の上限です。0 は上限なしを意味します。総額が決まったら、「変更」で設定します。' },
      billing_frequency: {
        label: '請求頻度',
        options: { monthly: '月次', quarterly: '四半期', annually: '年次', one_time: '一括' },
      },
      payment_terms: { label: '支払条件' },
      auto_renewal: { label: '自動更新' },
      renewal_notice_days: { label: '更新通知（日）' },
      contract_type: {
        label: '契約種別',
        options: {
          subscription: 'サブスクリプション契約', service: 'サービス契約',
          license: 'ライセンス契約', partnership: 'パートナーシップ契約',
          nda: '秘密保持契約 (NDA)', msa: '基本契約 (MSA)',
        },
      },
      signed_date: { label: '署名日' },
      signed_by: { label: '署名者' },
      // The countersigned copy (#2317).
      signed_copy: {
        label: '署名済みコピー',
        help: 'お客様が署名した契約書。契約を有効にするには必須です。アップロード時に署名日が空であれば当日の日付が入ります。',
      },
      document_url: { label: '契約書類' },
      special_terms: { label: '特約事項' },
      description: { label: '説明' },
      automation_key: { label: '自動化キー', help: 'この契約を起草した自動化。その自動化が書き込みます。編集しないでください。' },
      billing_address: { label: '請求先住所' },
      // The contract's form, an order contract's amount and Change (#2804).
      contract_form: {
        label: '契約形態',
        help: '受注契約：受注から作成され、金額は受注金額です。枠契約：1 つの契約に複数の受注を紐付けられ、長期の取引、分割納品、段階的な発注に向いています。手入力の契約金額が上限で、上限を超える受注も保存され、警告が表示されます。契約金額 0 は上限なしを意味し、総額が決まったら「変更」で設定します。その他：NDA など金額のない契約です。',
        options: { order: '受注契約', framework: '枠契約', other: 'その他' },
      },
      crm_sales_order: { label: '元の受注', help: 'この契約の作成元となった受注です。' },
      order_amount: { label: '受注金額', help: 'この契約に紐づく確定済・完了の受注の税込合計です。下書きとキャンセルの受注は含みません。' },
      linked_order_amount: { label: '紐づく受注金額', help: 'この契約に紐づくキャンセル以外の受注の税込合計です。受注契約は下書きの間これに従います。' },
      order_amount_shown: { label: '受注金額', help: '受注契約ではその受注の金額、枠契約では確定済・完了の受注の合計です（下書きとキャンセルは含みません）。税込。' },
      order_amount_differs: { label: '受注金額と不一致', help: '契約金額が受注金額と一致しなくなっています。「変更」で「受注金額を取る」を選ぶと契約変更書が作成され、承認・適用後に受注金額を取り込みます。' },
      remaining_quota: { label: '残り枠', help: '契約金額から受注金額（確定済・完了の受注）を引いた額です。受注の合計が契約金額を超えるとマイナスになります。契約金額が 0 のときは空欄で、上限なし（無制限）を意味します。' },
      change_reason: { label: '変更理由', help: '契約を最後に変更した理由です。契約変更書の適用時に書き込まれます。' },
      change_amendment: { label: '署名済み変更契約書', help: '最後の変更について署名された補足合意書です。契約変更書の適用時に書き込まれます。' },
      change_new_value: { label: '新しい契約金額', help: '空欄のままにすると契約金額は変わりません。' },
      change_new_end_date: { label: '新しい終了日', help: '空欄のままにすると終了日は変わりません。' },
      change_new_payment_terms: { label: '新しい支払条件', help: '空欄のままにすると支払条件は変わりません。' },
      change_from_order: { label: '受注から更新', help: '受注の現在の金額を契約金額にします。' },
      // Versions (hotcrm#2809).
      applied_change_count: { label: "適用済みの変更" },
      version: { label: "バージョン", help: "契約のバージョン：署名時が 1 で、適用された契約変更書ごとに 1 つ増えます。" },
      seller_company: { label: '販売会社', help: '販売し、売主として記載される会社。このレコードが属する会社、または作成元の書類の売主が自動で入ります。変更しても、レコードを閲覧・編集できる人は変わりません。' },
      seller_signed_name: { label: '署名時の売主名', help: '書類に署名した時点の売主の正式名称。その後は変わりません。' },
      seller_signed_tax_id: { label: '署名時の売主税務番号', help: '書類に署名した時点の売主の税務番号。その後は変わりません。' },
      seller_name: { label: '売主', help: '印刷される書類に記載される売主。' },
      seller_tax_id: { label: '売主税務番号', help: '印刷される書類に記載される売主の税務番号。' },
    },
    // Print Contract (#2317).
    _actions: {
      print_contract: { label: '契約書を印刷', successMessage: '契約書の PDF をダウンロードしました。' },
      // The same print, in ⋯ on Draft and In Approval (hotcrm#3198).
      print_contract_in_menu: { label: '契約書を印刷', successMessage: '契約書の PDF をダウンロードしました。' },
      // Change (#2804): one action per kind of contract.
      change_contract: { label: '変更', description: '契約金額、終了日、支払条件の契約変更書を作成し、承認に送ります。契約変更書が承認され、補足合意書がアップロードされるまで、契約は元の値のままです。空欄の項目は変わりません。', submitText: '承認申請', successMessage: '契約変更書を承認に送りました。承認され補足合意書がアップロードされるまで、契約 {{ record.name }} は元の値のままです。' },
      change_order_contract: { label: '変更', description: 'この受注契約の終了日、支払条件、または受注の現在の金額の取り込みについて契約変更書を作成し、承認に送ります。契約変更書が承認され、補足合意書がアップロードされるまで、契約は元の値のままです。空欄の項目は変わりません。', submitText: '承認申請', successMessage: '契約変更書を承認に送りました。承認され補足合意書がアップロードされるまで、契約 {{ record.name }} は元の値のままです。' },
      // The status buttons and Set Status (hotcrm#3086).
      submit_contract_approval: { label: '承認申請', successMessage: '契約 {{ record.name }} を承認に送りました。' },
      contract_back_to_draft: { label: '下書きに戻す', confirmText: 'この契約を下書きに戻しますか？条件を再び変更でき、署名の前にもう一度承認が必要になります。', successMessage: '契約 {{ record.name }} を下書きに戻しました。' },
      terminate_contract: { label: '解約', description: 'この契約を今すぐ終了します。解約は最終状態です。更新は新しい契約です。', submitText: '解約', successMessage: '契約 {{ record.name }} を解約しました。' },
      terminate_active_contract: { label: '解約', description: '契約を終了する契約変更書を作成し、承認に送ります。承認されるまで契約は有効のままで、承認されるとすぐに解約になります。解約は最終状態です。更新は新しい契約です。', submitText: '承認申請', successMessage: '解約を承認に送りました。承認されるまで、契約 {{ record.name }} は有効のままです。' },
      set_contract_status: { label: 'ステータス設定', description: '管理者のみ：理由を添えてステータスを手動で設定します。過去の契約の取り込みとデータ修正用で、使用はすべて記録されます。', successMessage: '契約 {{ record.name }} のステータスを設定しました。' },
    },
    _views: {
      all_contracts: { label: '全契約' },
      renewal_calendar: { label: '更新カレンダー' },
      contract_gantt: { label: '契約期間' },
      contract_timeline: { label: '契約タイムライン' },
      ended_to_follow_up: { label: '終了済み・フォローアップ対象' },
      seller_not_owning_company: { label: '販売会社と所属会社が異なる' },
    },
    _sections: {
      basic: { label: '契約情報' },
      parties: { label: '契約当事者' },
      terms: { label: '契約条件・期間' },
      value: { label: '契約金額' },
      orders: { label: '受注集計' },
      status: { label: 'ステータス' },
      renewal: { label: '更新' },
      change: { label: '直近の変更' },
    },
  },
  // Change orders (hotcrm#2809).
  crm_contract_change: {
    label: "契約変更書",
    pluralLabel: "契約変更書",
    description: "有効な契約の金額・終了日・支払条件の変更、または契約の解約。いずれも適用前に承認が必要です。条件変更は双方が署名した補足合意書のアップロードで、解約は承認と同時に適用されます",
    fields: {
      change_number: { label: "契約変更書番号" },
      crm_contract: { label: "契約" },
      contract_form: { label: "契約形態", options: { order: "受注契約", framework: "枠契約", other: "その他" } },
      kind: { label: '種類', help: '条件変更：新しい金額、終了日または支払条件。解約：承認されると契約を終了します。新しい条件は空欄のままです。', options: { terms: '条件変更', termination: '解約' } },
      reason: { label: "変更理由", help: "契約を変更する理由。承認者と記録のため。" },
      amendment: { label: "補足合意書", help: "双方が署名した補足合意書。契約変更書が承認されてからアップロードしてください。アップロードで変更が契約に適用されます。解約はこれを待たず、後から添付できます。" },
      old_value: { label: "変更前の金額" },
      new_value: { label: "新しい金額", help: "空欄なら契約金額は変わりません。受注契約は受注金額を取ります。" },
      from_order: { label: "受注金額を取る", help: "受注契約のみ：受注の現在の金額を契約金額にします。" },
      approval_amount: { label: "変更後の金額", help: "変更適用後の契約金額：新しい金額、変更しない場合（解約を含む）は変更前の金額。承認はこれで判断します。" },
      ordered_amount: { label: '発注済金額', help: '枠契約：その下の確定済・完了の受注の現在の合計です。税込。' },
      remaining_quota_after: { label: '変更後の残り枠', help: '枠契約：変更後の金額から発注済金額を引いた額です。新しい金額が発注済金額を下回るとマイナスになります。変更後の金額が 0 のときは空欄で、上限なし（無制限）を意味します。' },
      open_order_count: { label: '確定済みの受注数', help: '枠契約の解約：申請した時点で、確定済みかつ未完了だった受注の件数。' },
      open_unpaid: { label: '契約の未入金', help: '解約：契約の現在の未入金。' },
      open_uninvoiced: { label: '契約の未請求', help: '解約：契約の現在の未請求。' },
      old_end_date: { label: "変更前の終了日" },
      new_end_date: { label: "新しい終了日", help: "空欄なら終了日は変わりません。" },
      old_payment_terms: { label: "変更前の支払条件" },
      new_payment_terms: { label: "新しい支払条件", help: "空欄なら支払条件は変わりません。", options: { net_15: '15 日以内払い', net_30: '30 日以内払い', net_60: '60 日以内払い', net_90: '90 日以内払い', due_on_receipt: '請求書受領時払い' } },
      status: { label: "ステータス", options: { in_approval: "承認中", approved: "承認済み", applied: "適用済み", rejected: "却下", recalled: "取り下げ", voided: "無効" } },
      void_reason: { label: '変更されなかった理由', options: { contract_not_activated: '解約が承認された時点で契約は有効ではなかったため、契約は元のままです' } },
      submitted_by: { label: "申請者" },
      submitted_at: { label: "申請日時" },
      manager_approver: { label: "第1段階の承認者" },
      director_approver: { label: "営業ディレクターの承認者", help: "営業ディレクターの承認が不要なときは空です。" },
      applied_at: { label: "適用日時" },
      version: { label: "バージョン", help: "この変更の適用で契約がなったバージョン。" },
    },
    _actions: {
      void_contract_change: { label: '無効にする', confirmText: 'この契約変更書を無効にしますか？変更は適用されず、契約はそのままです。無効は最終状態です。その後、新しい契約変更書を作成できます。', successMessage: '契約変更書 {{ record.change_number }} を無効にしました。契約はそのままです。' },
    },
    _sections: {
      change: { label: "変更" },
      compare: { label: "変更前と変更後" },
      review: { label: "承認" },
    },
    _validations: {
      contract_change_status_progression: { message: "このステータス変更はできません。契約変更書は 承認中 → 承認済み → 適用済み と進み、承認中に却下または取り下げ、承認済みなら無効にできます。適用済み・却下・取り下げ・無効は最終状態で、新しい契約変更書を作成します。" },
      contract_change_below_ordered: { message: '新しい金額がこの枠契約の発注済金額を下回っています。' },
      contract_change_below_ordered_check: { message: '新しい金額がこの枠契約の発注済金額を下回っています。契約変更書は保存されました。既存の受注はそのままで、変更が適用されると残り枠はマイナスになります。' },
    },
  },
  // The order and its lines (REQ-0010, hotcrm#2555).
  crm_sales_order: {
    // Draft Contract (#2558).
    _actions: {
      // Asks for the contract's form on the flow's first screen (hotcrm#2961).
      draft_contract: {
        label: '契約を作成',
      },
      // Confirm / Complete / Cancel Order (#2716).
      confirm_sales_order: {
        label: '注文を確定',
        confirmText: 'この注文を確定しますか？承認が必要な場合は、代わりに承認申請されます。確定すると明細と金額はロックされます。変更するには「下書きに戻す」をクリックしてください。',
        successMessage: '注文 {{ record.name }} は確定済み、または承認が必要な場合は承認中です（ステータスで確認できます）。確定後は経理が請求システムで請求書を発行し、入金計画・請求書・入金は「入金計画」「請求書」「入金」タブで確認でき、納品後に「注文を完了」をクリックします。',
      },
      complete_sales_order: {
        label: '注文を完了',
        confirmText: 'この注文を完了しますか？完了した注文は最終状態です。ステータスと明細は変更できなくなります。',
        successMessage: '注文 {{ record.name }} を完了しました。',
      },
      cancel_sales_order: {
        label: '注文をキャンセル',
        confirmText: 'この注文をキャンセルしますか？キャンセルした注文は最終状態です。再開できず、明細も変更できなくなります。入金計画も縮小されます。入金のないステップは削除され、一部入金済みのステップは入金済みの金額まで下げられます。',
        successMessage: '注文 {{ record.name }} をキャンセルしました。',
      },
      // Confirm Order on an order with no contract: submits it for approval (hotcrm#3090).
      submit_sales_order_approval: {
        label: '注文を確定',
        confirmText: 'この注文には契約がないため、承認を経て確定します。承認を申請しますか？営業マネージャーが承認し、最も大きな注文は営業ディレクターも承認します。承認待ちの間、明細と金額はロックされます。承認されると確定します。',
        successMessage: '注文 {{ record.name }} の承認を申請しました。承認されると確定します。',
      },
      back_to_draft_sales_order: {
        label: '下書きに戻す',
        confirmText: 'この注文を下書きに戻しますか？明細と金額を再び変更できるようになり、入金計画はそのまま残ります。再度確定するまで、この注文は取引先の「未入金」「未請求」にも、枠契約の「受注金額」にも含まれません。',
        successMessage: '注文 {{ record.name }} を下書きに戻しました。',
      },
    },
    _validations: {
      seller_is_company: { message: '販売会社には、種別が「会社」のビジネスユニットを指定してください。' },
      seller_is_company_check: { message: '販売会社には、種別が「会社」のビジネスユニットを指定してください。' },
      shipped_after_order: { message: '出荷日を注文日より前にすることはできません' },
      sales_order_status_progression: { message: 'このステータス変更はできません。注文は 下書き → 確定 → 完了 と進み、承認が必要な注文は承認中を経由します。承認中と確定は下書きに戻せ、下書きまたは確定はキャンセルにできます。完了とキャンセルは最終状態です。' },
      contract_same_account: { message: '契約はこの注文の取引先のものである必要があります。' },
      contract_same_account_check: { message: 'この契約は別の取引先のものです。注文には自身の取引先の契約しか設定できません。この取引先の契約を選択するか、契約を空にしてください。' },
      framework_quota_exceeded: { message: 'この注文により枠契約が契約金額を超えます。' },
      framework_quota_exceeded_check: { message: 'この注文を含めると、枠契約の注文合計が契約金額を超えます。注文は保存されました。「注文を確定」をクリックすると承認申請されます。残り枠は確定済みと完了の注文だけを数えるため、この注文が確定されるとマイナスになります（確定済みならすでにマイナスです）。' },
      contract_term_order_date: { message: 'この注文の注文日が契約期間外です。' },
      contract_term_order_date_check: { message: '注文日が契約の開始日から終了日までの範囲外です。注文は保存されました。日付、または契約が正しいかを確認してください。' },
    },
    label: '注文',
    pluralLabel: '注文',
    description: '顧客が今回注文した内容、明細と合計、出荷の進み具合',
    fields: {
      owner_id: { label: '注文担当者' },
      order_number: { label: '注文番号' },
      name: { label: '注文名' },
      crm_account: { label: '取引先' },
      crm_contact: { label: '取引先責任者' },
      crm_opportunity: { label: '商談' },
      order_date: { label: '注文日' },
      crm_contract: { label: '契約' },
      customer_po_number: { label: '顧客発注番号', help: '顧客自身の発注書の番号。顧客が引用するとおりに入力します。' },
      description: { label: '説明' },
      subtotal: { label: '小計', help: '注文の明細の合計です。明細のない注文でだけ入力できます。注文が確定するとロックされ、割引・税額・配送料も同様です。' },
      discount: { label: '割引率(%)' },
      discount_amount: { label: '割引額' },
      tax: { label: '税額' },
      shipping_handling: { label: '配送・手数料' },
      total_price: { label: '合計金額' },
      payment_terms: { label: '支払条件' },
      shipped_date: { label: '出荷日' },
      billing_address: { label: '請求先住所' },
      shipping_address: { label: '配送先住所' },
      external_ref: { label: '外部参照番号', help: '他のシステムでのこの注文の番号。同じ会社の同じ番号の行をインポートすると、この注文が更新されます。' },
      status: { label: 'ステータス', options: { draft: '下書き', in_approval: '承認中', confirmed: '確定', completed: '完了', cancelled: 'キャンセル' } },
      submitted_by: { label: '申請者' },
      approved_amount: { label: '承認済み金額', help: 'この注文の直近の承認で承認された合計金額です。下書きに戻した後、合計金額がこれを超えなければ承認なしで再び確定できます。' },
      approval_reason: { label: '承認理由', help: 'この注文に承認が必要な理由です。承認申請時に記録されます。', options: { no_contract: '契約なし', discount_over: '割引率が 30% を超える', discount_unknown: '標準価格がなく、割引率を判断できません', large_amount: '50 万を超える', over_quota: '枠契約の枠を超える', no_ceiling: '総額未合意の枠契約' } },
      approval_amount: { label: '承認金額', help: '承認の判断に使う金額：合計金額。枠契約の枠を超える場合は、この注文を含む枠契約の注文の累計金額。承認申請時に記録されます。' },
      fulfillment_status: { label: '出荷状況', options: { not_shipped: '未出荷', partially_shipped: '一部出荷', shipped: '出荷済み' } },
      seller_company: { label: '販売会社', help: '販売し、売主として記載される会社。このレコードが属する会社、または作成元の書類の売主が自動で入ります。変更しても、レコードを閲覧・編集できる人は変わりません。' },
    },
    _views: {
      all_sales_orders: { label: 'すべての注文' },
      order_board: { label: '注文ボード' },
      orders_to_ship: { label: '出荷待ち' },
      seller_not_owning_company: { label: '販売会社と所属会社が異なる' },
    },
    _sections: {
      basic: { label: '注文情報' },
      pricing: { label: '価格' },
      delivery: { label: '出荷' },
      address: { label: '住所' },
      system: { label: 'システム' },
    },
  },
  // The order and its lines (REQ-0010, hotcrm#2555).
  crm_sales_order_line: {
    _validations: {
      unit_price_positive: { message: '販売価格を負の値にすることはできません' },
      product_or_title: { message: '製品を選ぶか、製品タイトルを入力してください' },
    },
    label: '注文明細',
    pluralLabel: '注文明細',
    description: '注文の明細行',
    fields: {
      crm_sales_order: { label: '注文' },
      crm_product: { label: '製品' },
      product_title: { label: '製品タイトル', help: 'この明細で販売するもの。製品を選ぶと製品名が入り、製品がなければ入力します。' },
      description: { label: '説明' },
      quantity: { label: '数量' },
      list_price: { label: '定価', help: 'この明細に置いた時点の製品の定価です。' },
      unit_price: { label: '販売価格' },
      discount: { label: '割引率（%）' },
      total_price: { label: '合計', help: '数量 × 販売価格から明細の割引を差し引いた金額です。明細を保存したときに計算されます。' },
      line_number: { label: '行番号' },
      order_status: { label: '注文ステータス' },
    },
    _views: {
      all_sales_order_lines: { label: 'すべての注文明細' },
    },
    _sections: {
      basic: { label: '明細行' },
      pricing: { label: '価格' },
    },
  },
};

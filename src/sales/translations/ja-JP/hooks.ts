// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { TranslationData } from '@objectstack/spec/system';
import { restoredLinkRefusals } from './restored-link';
import { sellerCompanyRefusals } from './seller-company';

/**
 * 日本語 (ja-JP) — the Sales hooks' refusal sentences (#2496).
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
        message: 'Webサイトは http:// または https:// で始めてください。',
        reasons: {
          annual_revenue: {
            message: '年間売上は0以上にしてください。',
          },
          converted_from_lead: {
            message: '変換元リードは「リード変換」が取引先を作成するときにだけ設定されます。空のままにしてください。この取引先は新規取引先として承認に回ります。',
          },
        },
      },
      DELETE_RESTRICTED: {
        message: '取引先を削除できません：商談1件（未完了・クローズ済みを問わず）がまだ参照しています。先にその商談を削除するか、削除する代わりに取引先を無効にしてください。',
        reasons: {
          opportunities: {
            message: '取引先を削除できません：商談{{count}}件（未完了・クローズ済みを問わず）がまだ参照しています。先にそれらの商談を削除するか、削除する代わりに取引先を無効にしてください。',
          },
          contract: {
            message: '取引先を削除できません：有効な契約1件がまだ参照しています。先にその契約を解約するか、別の取引先に移してください。',
          },
          contracts: {
            message: '取引先を削除できません：有効な契約{{count}}件がまだ参照しています。先にそれらの契約を解約するか、別の取引先に移してください。',
          },
        },
      },
    },
  },
  contact_integrity: {
    refusals: {
      DUPLICATE_VALUE: {
        message: 'メール {{email}} の取引先責任者がすでに存在します。',
        reasons: {
          named: {
            message: 'メール {{email}} の取引先責任者（{{contact}}）がすでに存在します。',
          },
        },
      },
      DELETE_RESTRICTED: {
        message: '取引先責任者{{contact}}は未完了の商談{{opportunities}}件、未完了の見積{{quotes}}件と有効な契約{{contracts}}件から参照されているため削除できません。取引先を削除するとその取引先責任者も削除されるため、取引先も削除できません。この取引先責任者を解放するには、未完了の商談をそれぞれクローズするか別の主担当者を設定し、未完了の見積にそれぞれ別の担当者を設定するか却下し、各契約に別の主担当者を設定してください（契約は終了後も主担当者を保持します）。',
        reasons: {
          opportunities: {
            message: '取引先責任者{{contact}}は未完了の商談{{opportunities}}件から参照されているため削除できません。取引先を削除するとその取引先責任者も削除されるため、取引先も削除できません。この取引先責任者を解放するには、未完了の商談をそれぞれクローズするか別の主担当者を設定してください。',
          },
          quotes: {
            message: '取引先責任者{{contact}}は未完了の見積{{quotes}}件から参照されているため削除できません。取引先を削除するとその取引先責任者も削除されるため、取引先も削除できません。この取引先責任者を解放するには、未完了の見積にそれぞれ別の担当者を設定するか却下してください。',
          },
          contracts: {
            message: '取引先責任者{{contact}}は有効な契約{{contracts}}件から参照されているため削除できません。取引先を削除するとその取引先責任者も削除されるため、取引先も削除できません。この取引先責任者を解放するには、各契約に別の主担当者を設定してください（契約は終了後も主担当者を保持します）。',
          },
          opportunities_quotes: {
            message: '取引先責任者{{contact}}は未完了の商談{{opportunities}}件と未完了の見積{{quotes}}件から参照されているため削除できません。取引先を削除するとその取引先責任者も削除されるため、取引先も削除できません。この取引先責任者を解放するには、未完了の商談をそれぞれクローズするか別の主担当者を設定し、未完了の見積にそれぞれ別の担当者を設定するか却下してください。',
          },
          opportunities_contracts: {
            message: '取引先責任者{{contact}}は未完了の商談{{opportunities}}件と有効な契約{{contracts}}件から参照されているため削除できません。取引先を削除するとその取引先責任者も削除されるため、取引先も削除できません。この取引先責任者を解放するには、未完了の商談をそれぞれクローズするか別の主担当者を設定し、各契約に別の主担当者を設定してください（契約は終了後も主担当者を保持します）。',
          },
          quotes_contracts: {
            message: '取引先責任者{{contact}}は未完了の見積{{quotes}}件と有効な契約{{contracts}}件から参照されているため削除できません。取引先を削除するとその取引先責任者も削除されるため、取引先も削除できません。この取引先責任者を解放するには、未完了の見積にそれぞれ別の担当者を設定するか却下し、各契約に別の主担当者を設定してください（契約は終了後も主担当者を保持します）。',
          },
          all: {
            message: '取引先責任者{{contact}}は未完了の商談{{opportunities}}件、未完了の見積{{quotes}}件と有効な契約{{contracts}}件から参照されているため削除できません。取引先を削除するとその取引先責任者も削除されるため、取引先も削除できません。この取引先責任者を解放するには、未完了の商談をそれぞれクローズするか別の主担当者を設定し、未完了の見積にそれぞれ別の担当者を設定するか却下し、各契約に別の主担当者を設定してください（契約は終了後も主担当者を保持します）。',
          },
        },
      },
    },
  },
  // Change orders (hotcrm#2809).
  contract_change_open: {
    refusals: {
      VALIDATION_FAILED: {
        message: "契約変更書は有効な契約を変更するものです。この契約は有効ではありません。",
        reasons: {
          open: { message: "この契約にはまだ完了していない契約変更書があります。その決定または適用を待つか、取り下げまたは無効にしてから作成してください。" },
          termination_terms: { message: '解約では条件は変更されません。新しい金額、受注金額を取る、新しい終了日、新しい支払条件は空欄にしてください。' },
          nothing: { message: "契約変更書は金額、終了日または支払条件を変更します。契約と異なる新しい条件を少なくとも 1 つ指定してください。" },
          order_value: { message: "受注契約の金額は受注の金額です。金額を入力せず「受注金額を取る」を選んでください。" },
          not_order: { message: "「受注金額を取る」は受注契約にだけ使えます。新しい金額を入力してください。" },
        },
      },
      FORBIDDEN: { message: "この契約の契約変更書を作成できるのは、契約の所有者、営業マネージャー、管理者だけです。" },
    },
  },
  contract_change_progress: {
    refusals: {
      RECORD_LOCKED: {
        message: "契約変更書は作成時の条件のままです。取り下げ、却下または無効にして、新しく作成してください。",
        reasons: {
          not_approved: { message: "補足合意書は契約変更書が承認されてからアップロードしてください。" },
          attached: { message: 'この契約変更書にはすでに補足合意書があり、差し替えはできません。' },
          order_moved: { message: "この契約変更書の承認後に受注の金額が変わりました。無効にして、「受注金額を取る」で新しい契約変更書を作成してください。" },
        },
      },
      FORBIDDEN: {
        message: "契約変更書のステータスは、承認、補足合意書のアップロード、無効化で進みます。",
        reasons: {
          void: { message: "契約変更書を無効にできるのは申請者か営業マネージャーだけです。" },
          upload: { message: "補足合意書をアップロードできるのは、申請者、契約の所有者、営業マネージャー、管理者だけです。" },
        },
      },
    },
  },
  contract_change_effect: {
    refusals: {
      VALIDATION_FAILED: {
        message: "枠契約の契約金額は、その契約ですでに請求された額（{{invoiced}}）と進行中の請求書発行依頼が確保している額（{{requested}}）の合計を下回ることはできません。請求書または依頼を先に取消・修正するか、両者の合計以上の金額を指定してください。",
        reasons: {
          below_received: { message: "枠契約の契約金額は、その契約ですでに入金された額（{{received}}）を下回ることはできません。過入金を先に処理するか、その額以上の金額を指定してください。" },
        },
      },
    },
  },
  // Contract approval (hotcrm#3086).
  contract_approval_status: {
    refusals: {
      FORBIDDEN: {
        message: '契約のステータスは手動では設定できません。「承認申請」「下書きに戻す」「解約」で進め、承認が判断し、署名済みコピーのアップロードで有効になります。',
        reasons: {
          insert: { message: '新しい契約は下書きから始まります。準備ができたら承認に送ってください。' },
          approval: { message: '契約が署名待ちになるのは、承認が承認されたときだけです。承認に送ってください。' },
          activate: { message: '契約は、承認が承認されて署名待ちになった後、署名済みコピーをアップロードすると有効になります。' },
          reason_field: { message: 'ステータスを手動で設定できるのは管理者だけで、「ステータス設定」で理由を添えて行います。' },
          terminate: { message: '有効な契約は承認を経てのみ解約できます。「解約」を選んで理由を入力してください。作成された契約変更書が承認されると契約は終了します。このボタンが表示されない場合は、契約の所有者または営業マネージャーに依頼してください。' },
          termination_reason: { message: '解約理由は「解約」が記録し、後から編集できません。' },
          locked: { message: '営業担当者が編集できるのは、契約が下書きの間だけです。申請後は承認が判断し、有効になった後は「変更」か「解約」でのみ変更・終了でき、どちらも契約変更書を作成して承認に送ります。' },
        },
      },
      VALIDATION_FAILED: {
        message: 'ステータスを手動で設定する理由を入力してください。',
        reasons: { termination_reason: { message: '契約を解約する理由を入力してください。' } },
      },
      RECORD_LOCKED: { message: 'この契約は承認済みで署名を待っているため、条件はロックされています。変更するには下書きに戻し、もう一度承認に送ってください。' },
    },
  },
  // The contract's form, an order contract's value and Change (#2804).
  contract_form_and_change: {
    refusals: {
      FORBIDDEN: {
        message: '受注契約は受注の「契約を作成」からのみ作成されます。枠契約またはその他を選択してください。',
        reasons: {
          change_order: { message: '契約の変更内容は、適用された契約変更書だけが書き込みます。「変更」で契約変更書を作成してください。承認され、補足合意書がアップロードされると契約が変わります。' },
        },
      },
      RECORD_LOCKED: {
        message: '受注契約の金額は受注金額です。受注を変更してください。下書きの契約はそれに従います。',
        reasons: {
          form: { message: '契約形態は下書きの間に選択します。受注契約は受注契約のままです。' },
          contract_value: { message: '有効化済みの契約の契約金額は、契約変更書でのみ変更できます。「変更」で作成し、承認後に補足合意書をアップロードすると適用されます。' },
          end_date: { message: '有効化済みの契約の終了日は、契約変更書でのみ変更できます。「変更」で作成し、承認後に補足合意書をアップロードすると適用されます。' },
          payment_terms: { message: '有効化済みの契約の支払条件は、契約変更書でのみ変更できます。「変更」で作成し、承認後に補足合意書をアップロードすると適用されます。' },
          start_date: { message: '有効化済みの契約の開始日は署名済みの契約で確定しており、直接は編集できません。契約変更書でのみ変更できます。「変更」で作成し、承認後に補足合意書をアップロードすると適用されます。' },
          contract_term_months: { message: '有効化済みの契約の契約期間（月）は署名済みの契約で確定しており、直接は編集できません。契約変更書でのみ変更できます。「変更」で作成し、承認後に補足合意書をアップロードすると適用されます。' },
          billing_frequency: { message: '有効化済みの契約の請求頻度は署名済みの契約で確定しており、直接は編集できません。契約変更書でのみ変更できます。「変更」で作成し、承認後に補足合意書をアップロードすると適用されます。' },
          contract_type: { message: '有効化済みの契約の契約種別は署名済みの契約で確定しており、直接は編集できません。契約変更書でのみ変更できます。「変更」で作成し、承認後に補足合意書をアップロードすると適用されます。' },
          special_terms: { message: '有効化済みの契約の特約事項は署名済みの契約で確定しており、直接は編集できません。契約変更書でのみ変更できます。「変更」で作成し、承認後に補足合意書をアップロードすると適用されます。' },
          crm_account: { message: '有効化済みの契約の取引先は署名済みの契約で確定しており、直接は編集できません。契約変更書でのみ変更できます。「変更」で作成し、承認後に補足合意書をアップロードすると適用されます。' },
          signed_date: { message: '有効化済みの契約の署名日は署名済みの契約で確定しており、直接は編集できません。契約変更書でのみ変更できます。「変更」で作成し、承認後に補足合意書をアップロードすると適用されます。' },
          signed_by: { message: '有効化済みの契約の署名者は署名済みの契約で確定しており、直接は編集できません。契約変更書でのみ変更できます。「変更」で作成し、承認後に補足合意書をアップロードすると適用されます。' },
          signed_copy: { message: '有効化済みの契約の署名済みコピーは署名された契約そのもので、差し替えできません。補足合意書は契約変更書にアップロードします。「変更」で作成し、承認後に補足合意書をアップロードすると適用されます。' },
          expired: { message: '期限切れの契約は署名時の内容のまま記録として残ります。条件、取引先、署名情報は編集できません。更新は新しい契約として作成してください。' },
        },
      },
      VALIDATION_FAILED: {
        message: '契約変更書の適用には、変更理由と新たにアップロードされた補足合意書が必要です。',
        reasons: {
          not_activated: { message: '契約変更書は有効化済みの契約にのみ適用されます。この契約は有効化されていません。' },
          order_value: { message: '受注契約の変更では金額を入力しません。「受注金額を取る」を選んで受注金額を取り込んでください。' },
        },
      },
    },
  },
  contract_validation: {
    refusals: {
      VALIDATION_FAILED: {
        message: '契約期間（{{term}}か月）が日付範囲（{{start}}から{{end}}まで{{calc}}か月）と一致しません。',
        reasons: {
          end_before_start: { message: '終了日（{{end}}）が開始日（{{start}}）より前です。開始日より後の終了日を選んでください。' },
        },
      },
    },
  },
  // A person's delete of an Activated or Expired contract (#2875).
  contract_delete_guard: {
    refusals: {
      RECORD_LOCKED: {
        message: '契約「{{contract}}」は有効なため、削除できません。先に解約してください。',
        reasons: {
          expired: { message: '契約「{{contract}}」は期限切れのため、削除できません。期限切れの契約は記録として残ります。' },
          submitted: { message: '契約「{{contract}}」は承認に申請済みのため、削除できません。申請した契約は記録として残ります。代わりに解約してください。' },
          not_draft: { message: '契約「{{contract}}」は下書きではないため、削除できません。削除できるのは、一度も承認に申請していない下書きだけです。' },
        },
      },
    },
  },
  event_do_not_call_guard: {
    refusals: {
      FORBIDDEN: {
        message: 'このリードは「電話拒否」に設定されているため、電話を予定できません。すでに通話済みなら実施済みとして記録するか、代わりに会議を予約するか、先にレコードの「電話拒否」を外してください。',
        reasons: {
          contact: {
            message: 'この取引先責任者は「電話拒否」に設定されているため、電話を予定できません。すでに通話済みなら実施済みとして記録するか、代わりに会議を予約するか、先にレコードの「電話拒否」を外してください。',
          },
        },
      },
    },
  },
  event_attendee_unique: {
    refusals: {
      DUPLICATE_VALUE: { message: '{{ person }} はすでに {{ event }} の参加者です。もう 1 件追加せず、既存の参加者を開いてください。' },
    },
  },
  task_completion: {
    refusals: {
      VALIDATION_FAILED: {
        message: 'リマインダー（{{reminder}}）が期限（{{due}}）より後です。リマインダーは期限より前に設定してください。',
      },
    },
  },
  task_do_not_call_guard: {
    refusals: {
      FORBIDDEN: {
        message: 'このリードは「電話拒否」に設定されているため、電話タスクを予定できません。すでに通話済みなら完了した通話を記録するか、電話以外のタスク種別を選ぶか、先にレコードの「電話拒否」を外してください。',
        reasons: {
          contact: {
            message: 'この取引先責任者は「電話拒否」に設定されているため、電話タスクを予定できません。すでに通話済みなら完了した通話を記録するか、電話以外のタスク種別を選ぶか、先にレコードの「電話拒否」を外してください。',
          },
        },
      },
    },
  },
  opportunity_lifecycle: {
    refusals: {
      RECORD_LOCKED: {
        message: 'この商談のステータス変更には承認が必要です。代わりに「申請ステータス」（と受注・失注理由）を設定してください。申請が承認されるとステージが反映されます。',
        reasons: {
          qualification_stage: {
            message: 'この商談はまず案件化承認が必要です。「案件化承認を申請」にチェックを入れてください。承認後にステージを変更できます。',
          },
          qualification_requested_status: {
            message: 'この商談はまず案件化承認が必要です。「案件化承認を申請」にチェックを入れてください。承認後に申請ステータスを変更できます。',
          },
          qualification_both: {
            message: 'この商談はまず案件化承認が必要です。「案件化承認を申請」にチェックを入れてください。承認後にステージと申請ステータスを変更できます。',
          },
          large_create: {
            message: '金額が {{amount}} 以上の商談は、承認されるまで成立にできません。未完了のステージで作成して承認を申請してください。成立済みで作成できるのは管理者だけです。',
          },
          large_pending: { message: '金額が {{amount}} 以上の商談は、承認されるまで成立にできません。' },
          large_rejected: { message: '金額が {{amount}} 以上の商談は、承認されるまで成立にできません。' },
          large_unsent: { message: '金額が {{amount}} 以上の商談は、承認されるまで成立にできません。' },
          bulk_raise_unrecorded: {
            message: 'この承認済み商談の金額（{{value}}）は、承認金額が記録される前に一括更新で引き上げることはできません。商談そのもので変更してください。',
          },
          large_above_approved: { message: '商談の金額が承認金額を超えています。もう一度承認を申請してください。' },
          large_stage: { message: 'この商談は承認されるまでこのステージに進めません。' },
          closed_won: {
            message: '商談{{name}}はクローズ済み（成立）です。説明と次のステップのみ編集できます。',
          },
          closed_lost: {
            message: '商談{{name}}はクローズ済み（不成立）です。説明と次のステップのみ編集できます。',
          },
        },
      },
      VALIDATION_FAILED: {
        message: '確度 (%) はステージに従って決まるため、単独では設定できません。この項目を省くか、商談を該当するステージに移してください。',
        reasons: {
          submit_closed: { message: 'クローズ済みの商談は承認に申請できません。' },
          submit_under_line: { message: '金額が {{amount}} 未満の商談は承認不要です。' },
          submit_pending: { message: 'この商談はすでに承認待ちです。' },
          submit_approved: { message: 'この商談は {{approved}} で承認済みで、金額はそれを超えていません。' },
          submit_other_pending: { message: 'この商談は案件化承認または状態変更承認が承認待ちです。その承認の結果が出てから申請してください。' },
        },
      },
    },
  },
  // The account-approval gate on a new order and a new contract (hotcrm#2981): names no account.
  sales_order_account_approval: {
    refusals: {
      VALIDATION_FAILED: {
        message: 'この取引先はまだ取引先の承認を通過していないため、受注を作成できません。承認者に承認トレイで判断してもらってから、もう一度お試しください。',
        reasons: {
          account_rejected: { message: 'この取引先の承認は却下されました。取引先の情報を修正し、承認を再申請してください。' },
        },
      },
    },
  },
  contract_account_approval: {
    refusals: {
      VALIDATION_FAILED: {
        message: 'この取引先はまだ取引先の承認を通過していないため、契約を作成できません。承認者に承認トレイで判断してもらってから、もう一度お試しください。',
        reasons: {
          account_rejected: { message: 'この取引先の承認は却下されました。取引先の情報を修正し、承認を再申請してください。' },
        },
      },
    },
  },
  opportunity_account_capability: {
    refusals: {
      VALIDATION_FAILED: {
        message: 'この取引先では商談を作成できません。商談可否区分が「決済のみ」のため、請求と入金には使えますが、新しい商談は登録できません。別の取引先を選ぶか、先に取引先を「制限なし」に変更してください。',
      },
    },
  },
  // The closed-won activation task's title (#2522); the private title names no deal.
  opportunity_promote_account: {
    texts: {
      activation_named: { message: '新規顧客の有効化：商談{{ opportunity }}' },
      activation_private: { message: '新規顧客の有効化（非公開の商談）' },
      activation_untitled: { message: '新規顧客の有効化' },
    },
  },
  lead_automation: {
    texts: {
      follow_up_named: { message: '適格リードのフォローアップ：{{ lead }}' },
      follow_up_untitled: { message: '適格リードのフォローアップ' },
    },
    refusals: {
      RECORD_LOCKED: {
        message: '変換済みのリード{{lead}}は、説明とメモのみ編集できます。変換後のレコードで変更してください。',
        reasons: {
          convert_pending: {
            message: 'リード{{lead}}を変換できません。変換はまだ承認待ちです。承認者が承認すると変換できます。進捗はリードの「コンバージョン承認」項目で確認できます。',
          },
          convert_rejected: {
            message: 'リード{{lead}}を変換できません。変換は却下されました。承認者が承認すると変換できます。進捗はリードの「コンバージョン承認」項目で確認できます。',
          },
        },
      },
    },
  },
  // The order's line lock, header amount lock (#2826), delete guard (#2862) and line fill (REQ-0010, hotcrm#2555).
  sales_order_workflow: {
    refusals: {
      RECORD_LOCKED: {
        message: '注文 {{order}} は確定済みのため、明細の追加・変更・削除はできません。変更するには「下書きに戻す」をクリックしてください。',
        reasons: {
          completed: {
            message: '注文 {{order}} は完了しているため、明細の追加・変更・削除はできません。',
          },
          cancelled: {
            message: '注文 {{order}} はキャンセルされているため、明細の追加・変更・削除はできません。',
          },
          in_approval: {
            message: '注文 {{order}} は承認中のため、明細を追加・変更・削除できません。変更するには承認申請を取り下げてください。',
          },
          amount_confirmed: {
            message: '注文 {{order}} は確定済みのため、金額は変更できません。先に「下書きに戻す」をクリックしてください。',
          },
          amount_completed: {
            message: '注文 {{order}} は完了しているため、金額は変更できません。',
          },
          amount_cancelled: {
            message: '注文 {{order}} はキャンセルされているため、金額は変更できません。',
          },
          amount_in_approval: {
            message: '注文 {{order}} は承認中のため、金額を変更できません。先に承認申請を取り下げてください。',
          },
          seller_confirmed: { message: '注文 {{order}} は確定済みのため、販売会社は変更できません。先に「下書きに戻す」をクリックしてください。' },
          seller_completed: { message: '注文 {{order}} は完了しているため、販売会社は変更できません。' },
          seller_cancelled: { message: '注文 {{order}} はキャンセルされているため、販売会社は変更できません。' },
          seller_in_approval: { message: '注文 {{order}} は承認中のため、販売会社を変更できません。先に承認申請を取り下げてください。' },
          delete_confirmed: {
            message: '注文 {{order}} は確定済みのため、削除できません。先に「下書きに戻す」または「注文をキャンセル」をクリックしてください。',
          },
          delete_completed: {
            message: '注文 {{order}} は完了しているため、削除できません。完了した注文は記録として残ります。',
          },
          delete_in_approval: {
            message: '注文 {{order}} は承認中のため、削除できません。先に承認申請を取り下げてください。',
          },
          contract_in_approval: { message: '注文 {{order}} の契約は承認中のため、注文の明細は追加・変更・削除できません。契約の承認を待つか、承認申請を取り下げてください。' },
          amount_contract_in_approval: { message: '注文 {{order}} の契約は承認中のため、注文の金額は変更できません。契約の承認を待つか、承認申請を取り下げてください。' },
          seller_contract_in_approval: { message: '注文 {{order}} の契約は承認中のため、注文の販売会社は変更できません。契約の承認を待つか、承認申請を取り下げてください。' },
        },
      },
      VALIDATION_FAILED: {
        message: '注文 {{order}} には明細があるため、小計は明細の合計であり、手入力できません。代わりに明細を変更してください。',
      },
    },
  },
  sales_order_line_fill: {
    refusals: {
      VALIDATION_FAILED: {
        message: 'この明細の販売価格を入力するか、製品を選んでその定価を使ってください。',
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
        message: '契約 {{contract}} はこの注文に設定できません。選択できるのは、同じ取引先の有効な枠契約だけです。別の契約を選ぶか、契約を空にしてください。',
      },
    },
  },
  sales_order_total_rollup: {
    refusals: {
      RECORD_LOCKED: {
        message: '注文 {{order}} は確定済みのため、明細の追加・変更・削除はできません。変更するには「下書きに戻す」をクリックしてください。',
        reasons: {
          completed: {
            message: '注文 {{order}} は完了しているため、明細の追加・変更・削除はできません。',
          },
          cancelled: {
            message: '注文 {{order}} はキャンセルされているため、明細の追加・変更・削除はできません。',
          },
          in_approval: {
            message: '注文 {{order}} は承認中のため、明細を追加・変更・削除できません。変更するには承認申請を取り下げてください。',
          },
        },
      },
    },
  },
  // An order with no contract is confirmed through its approval (hotcrm#3090).
  sales_order_approval_status: {
    refusals: {
      FORBIDDEN: {
        message: '注文 {{order}} には契約がないため、承認を経て確定します。「注文を確定」をクリックして承認を申請してください。',
        reasons: {
          insert: { message: '新しい注文は下書きから始まります。準備ができたら確定してください。' },
          in_approval: { message: '注文 {{order}} は承認中です。承認によって確定されるか、下書きに戻されます。今すぐ変更するには承認申請を取り下げてください。' },
          contract: { message: '注文 {{order}} は契約に紐づいており、注文単独の承認は不要です。「注文を確定」をクリックしてください。' },
          contract_pending: { message: '注文 {{order}} の注文契約はまだ承認されていません。契約が承認されてから注文を確定してください。' },
          contract_amount: { message: '注文 {{order}} の合計金額が契約金額と一致しません。契約を下書きに戻すと注文金額が反映されるので、再度承認を申請してから注文を確定してください。' },
          contract_change: { message: '注文 {{order}} の合計金額が有効な契約の金額と一致しません。この金額で契約変更を申請してください。変更が承認されると注文を確定できます。' },
          contract_closed: { message: '注文 {{order}} の注文契約は期限切れまたは解約済みのため、確定できません。' },
          agreement_pending: { message: '注文 {{order}} は、この注文から起草した枠契約と一緒に審査されますが、その契約はまだ承認されていません。契約が承認されてから注文を確定してください。' },
        },
      },
    },
    texts: {
      submitted: { message: '注文 {{order}} は承認が必要なため、確定ではなく承認申請されました。理由は承認理由に記載されています。承認されると確定します。' },
    },
  },
};

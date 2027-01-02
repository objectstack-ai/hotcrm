// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { ObjectTranslationData } from '@objectstack/spec/system';

import { activityActions } from './_shared';

/**
 * 日本語 (ja-JP) — `objects` translations for the CUSTOMER family:
 * the customer record itself — accounts and the people at them.
 *
 * Roster: `crm_account`, `crm_contact`.
 *
 * SPLIT AXIS (#1311): translation NAMESPACE first, then CRM DOMAIN FAMILY.
 * Everything that is not `objects` lives in `./app.ts`; `objects` — 69-78% of
 * every bundle — is one file per CRM domain family, and a detail object
 * follows its master. A new row goes in the file for ITS family, never in
 * whichever file is already open: that is how one file re-grows past the 70%
 * advisory band `pnpm hygiene` prints. Full rule and rationale:
 * `src/sales/translations/ja-JP.ts`.
 */
export const customer: Record<string, ObjectTranslationData> = {
  crm_account: {
    label: '取引先',
    pluralLabel: '取引先',
    description: '当社と取引のある企業・組織',
    fields: {
      account_number: { label: '取引先番号' },
      registration_number: {
        label: '登記番号',
        help: '取引先が自国の登記機関から交付された登記上の識別番号。当社が採番する取引先番号とは異なります。',
      },
      commercial_capability: {
        label: '商談可否区分',
        help: 'この取引先に対して新規の商談を開始できるかどうか。決済のみの取引先は請求・入金には引き続き利用できますが、新規商談を関連付けることはできません。',
        options: { full: '制限なし', settlement_only: '決済のみ' },
      },
      incumbent_vendor: { label: '現行ベンダー', help: '当社が狙っている支出を現在受注しているベンダー。' },
      annual_purchasing_budget: { label: '年間調達予算', help: 'この取引先が今年度ベンダーに支出する見込み額であり、自社の売上高ではありません。' },
      payment_cycle: {
        label: '支払サイクル',
        options: { prepaid: '前払い', net_30: '30日', net_60: '60日', net_90: '90日' },
      },
      approval_status: {
        label: '承認ステータス',
        help: 'この取引先の承認状況。新規取引先は承認待ちで作成され、承認トレイで判断されます。「リード変換」で作成された取引先は承認を経ず、空のままです。却下された取引先は、修正後「承認を再申請」で再度承認に回せます。',
        options: { pending: '承認待ち', approved: '承認済み', rejected: '却下' },
      },
      converted_from_lead_id: { label: '変換元リード', help: '「リード変換」でこの取引先を作成した元のリード。リード変換のみが設定します。' },
      name: { label: '取引先名', help: '会社または組織の正式名称' },
      name_normalized: {
        label: '取引先名（正規化）',
        help: 'リード変換の照合キー。取引先名を小文字化し、前後の空白を除去して、内部の連続する空白を 1 つにまとめたもの。account_protection フックが自動で維持します — 直接編集しないでください。',
      },
      type: {
        label: 'タイプ',
        options: { prospect: '見込み客', customer: '顧客', partner: 'パートナー', former: '過去の取引先' },
      },
      industry: { label: '業種' },
      annual_revenue: { label: '年間売上' },
      child_account_revenue: { label: '子会社年間売上合計', help: '直属の子取引先の年間売上の合計。' },
      number_of_employees: { label: '従業員数' },
      phone: { label: '電話番号' },
      website: { label: 'Webサイト' },
      billing_address: { label: '請求先住所' },
      billing_country: {
        label: '請求先国',
        help: '請求先住所から導出 — 入力された国名をそのまま、前後の空白を除去し大文字化した値。',
      },
      territory: {
        label: 'テリトリー',
        help: '請求先住所から導出 — テリトリー共有ルールが照合する営業テリトリー。担当チームのないテリトリーの取引先は「その他」。',
        options: { na: '北米', emea: 'EMEA', other: 'その他' },
      },
      office_location: { label: 'オフィス所在地' },
      owner_id: { label: '取引先所有者' },
      parent_account: { label: '親取引先', help: '階層構造における親会社' },
      description: { label: '説明' },
      is_active: { label: '有効' },
      customer_since: { label: '顧客になった日', help: '取引先が初めて「顧客」になった日。自動で入力され、その後は変わりません。HotCRM がこの日付を記録する前から顧客だった場合は空欄で、営業マネージャーまたは管理者が入力できます。' },
      customer_since_unknown: { label: '顧客になった日が不明', help: 'HotCRM が日付を把握していない時期から顧客だった取引先です。そのため「顧客になった日」は自動入力されません。account_customer_since フックが管理します。直接編集しないでください。' },
      last_activity_date: { label: '最終活動日' },
      brand_color: { label: 'ブランドカラー' },
      logo: { label: '会社ロゴ' },
      tier: {
        label: '顧客ランク',
        options: {
          strategic: '戦略顧客', enterprise: 'エンタープライズ',
          mid_market: 'ミッドマーケット', smb: '中小企業',
        },
      },
      segment: {
        label: '顧客セグメント',
        options: { net_new: '新規獲得', growth: '成長', at_risk: 'リスクあり', stable: '安定' },
      },
      health_score: {
        label: 'ヘルススコア',
        help: 'カスタマーサクセス担当（CSM）が管理する健全性の指標',
        options: { healthy: '良好', watching: '要観察', at_risk: 'リスクあり', churning: '解約進行中' },
      },
    },
    _views: {
      all_accounts: {
        label: '全取引先', description: '売上と業種を含む取引先の一覧',
        bulkActions: {
          delete: {
            label: '削除',
            confirmLabel: '削除',
            confirmText: '{{count}} 件の取引先を削除しますか？削除したレコードはごみ箱に移り、管理者がそこから復元できます。',
          },
          update_tier: {
            label: '顧客ランクの更新',
            confirmText: '{{count}} 件の取引先の顧客ランクを {{tier}} に更新しますか？',
            params: {
              tier: {
                label: '顧客ランク',
              },
            },
          },
        },
      },
      account_gallery: { label: '取引先カード', description: 'ブランドカラー付きのカードビュー' },
      account_map: { label: '取引先マップ', description: '取引先の地理的分布' },
      enterprise_accounts: { label: 'エンタープライズ取引先', description: '顧客ランクがエンタープライズの取引先' },
      my_accounts: { label: '私の取引先', description: '自分が所有する取引先' },
      at_risk_accounts: { label: '⚠️ リスクのある取引先' },
    },
    _sections: {
      basic: { label: '基本情報' },
      financials: { label: '財務情報' },
      business_profile: { label: 'ビジネス情報' },
      contact_info: { label: '連絡先情報' },
      ownership: { label: '所有者・ステータス' },
      branding: { label: 'ブランディング' },
      system: { label: 'システム' },
      description: { label: '説明' },
    },
    _actions: {
      ...activityActions,
      // Resubmit for Approval on a rejected account (#2979).
      resubmit_account_approval: {
        label: '承認を再申請',
        confirmText: 'この取引先を再度承認に回しますか？先に承認者が却下した内容を修正してください。営業マネージャーが再度審査します。',
        successMessage: '承認を再申請しました。',
      },
    },
  },
  crm_contact: {
    _validations: {
      // At least one name part (#2684).
      person_name_required: {
        message: '姓または名を入力してください。どちらか一方に氏名をまとめて入力しても構いません。',
      },
    },
    label: '取引先責任者',
    pluralLabel: '取引先責任者',
    description: '取引先に所属する担当者',
    fields: {
      salutation: { label: '敬称' },
      first_name: { label: '名' },
      last_name: { label: '姓' },
      full_name: { label: '氏名' },
      crm_account: { label: '取引先' },
      email: { label: 'メール' },
      phone: { label: '電話' },
      mobile: { label: '携帯電話' },
      title: { label: '役職' },
      department: {
        label: '部門',
        options: {
          executive: '経営層', sales: '営業部', marketing: 'マーケティング部',
          engineering: 'エンジニアリング部', support: 'サポート部', finance: '経理部',
          hr: '人事部', operations: 'オペレーション部',
        },
      },
      // バイイングセンター (REQ-0004) — 意思決定のマップ。英語ラベルは
      // 'Buying Role' ではなく 'Buying Function'：security-role-word ルールが
      // 宣言側で英単語 role を予約している (ADR-0090 D3)。同ルールは英語のみを
      // 読み言語パックには及ばないため、ここでは日本語として自然な語を使う。
      buying_function: {
        label: '購買役割',
        options: {
          decision_maker: '決裁者', economic_buyer: '予算決裁者',
          technical_evaluator: '技術評価者', user: '利用者',
          influencer: '影響者', gatekeeper: 'ゲートキーパー',
        },
      },
      attitude: {
        label: '自社への態度',
        options: {
          champion: '推進者', supportive: '好意的', neutral: '中立',
          skeptical: '懐疑的', blocker: '反対者',
        },
      },
      relationship_strength: {
        label: '関係の強さ',
        options: {
          distant: '疎遠', acquaintance: '顔見知り', working: '業務上の関係',
          strong: '強い', trusted_advisor: '信頼されるアドバイザー',
        },
      },
      owner_id: { label: '取引先責任者の所有者' },
      description: { label: '説明' },
      is_primary: { label: '主担当者', help: 'この取引先の主担当者かどうか' },
      avatar: { label: 'プロフィール画像' },
      mailing_address: { label: '郵送先住所' },
      lead_source: { label: 'リードソース' },
      do_not_call: { label: '電話拒否' },
      email_opt_out: { label: 'メール配信停止' },
      last_contacted_date: { label: '最終接触日時' },
    },
    _views: {
      all_contacts: { label: '全取引先責任者' },
      contact_directory: { label: '責任者ディレクトリ' },
      primary_contacts: { label: '主担当者' },
    },
    _sections: {
      identity: { label: '基本情報' },
      account_info: { label: '取引先・役職' },
      buying_centre: { label: 'バイイングセンター' },
      contact_info: { label: '連絡先情報' },
      mailing_address: { label: '郵送先住所' },
      additional: { label: 'その他の情報' },
      preferences: { label: 'コミュニケーション設定' },
    },
    _actions: {
      ...activityActions,
      mark_primary: {
        label: '主担当者に設定',
        confirmText: 'この責任者を取引先の主担当者に設定しますか？',
        successMessage: '主担当者に設定しました！',
      },
      send_email: {
        label: 'メール送信',
        description: 'この取引先責任者のメールアドレスに送信されます。送信キューに入った後、取引先責任者のタイムラインに記録されます。',
        params: {
          subject: { label: '件名' },
          body: { label: '本文' },
        },
        successMessage: 'この取引先責任者宛てのメールを送信キューに追加しました。',
        refusals: { VALIDATION_FAILED: { message: 'この取引先責任者にはメールアドレスがないため、何も送信されませんでした。取引先責任者にメールアドレスを入力してから送信してください。' } },
      },
      add_contact_to_campaign: {
        label: 'キャンペーンに追加',
        successMessage: '{{ result.output.campaignName }}: 追加 {{ result.output.addedCount }} 件、既にメンバー {{ result.output.alreadyCount }} 件。',
        params: {
          campaignId: { label: 'キャンペーン' },
        },
      },
    },
  },
};

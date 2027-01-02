// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { TranslationData } from '@objectstack/spec/system';

/**
 * 日本語 (ja-JP) — the marketing module's own translations: every row whose
 * target this package registers. Why they live here and not in the app
 * package's pack: `./index.ts`.
 */
export const jaJP: TranslationData = {
  // This package's name and description on Setup's package list (`packages.MANIFEST_ID`).
  packages: {
    'app.objectstack.hotcrm.marketing': {
      name: 'HotCRM マーケティング',
      description: 'HotCRM マーケティングモジュール——キャンペーンとキャンペーンメンバー。',
    },
  },
  objects: {
    crm_campaign: {
      _validations: {
        end_not_before_start: {
          message: '終了日を開始日より前にすることはできません',
        },
        actual_cost_within_budget: {
          message: '実績コストが予算コストを超えています',
        },
      },
      label: 'キャンペーン',
      pluralLabel: 'キャンペーン',
      description: 'マーケティングキャンペーンと施策',
      fields: {
        campaign_code: { label: 'キャンペーンコード' },
        name: { label: 'キャンペーン名' },
        description: { label: '説明' },
        type: {
          label: 'キャンペーン種別',
          options: {
            email: 'メール', webinar: 'ウェビナー', trade_show: '展示会',
            conference: 'カンファレンス', direct_mail: 'ダイレクトメール',
            social_media: 'ソーシャルメディア', content: 'コンテンツマーケティング',
            partner: 'パートナーマーケティング',
          },
        },
        channel: {
          label: '主要チャネル',
          options: {
            digital: 'デジタル', social: 'ソーシャル', email: 'メール',
            events: 'イベント', partner: 'パートナー',
          },
        },
        status: {
          label: 'ステータス',
          options: {
            planning: '計画中', in_progress: '実施中',
            completed: '完了', aborted: '中止',
          },
        },
        start_date: { label: '開始日' },
        end_date: { label: '終了日' },
        budgeted_cost: { label: '予算コスト' },
        actual_cost: { label: '実コスト' },
        expected_revenue: { label: '予測売上' },
        actual_revenue: { label: '実収益' },
        target_size: { label: 'ターゲット規模', help: '対象とするリード・取引先責任者の目標件数' },
        num_sent: { label: '送信数' },
        num_responses: { label: '応答数' },
        num_leads: { label: 'リード数' },
        num_converted_leads: { label: '変換済リード数' },
        num_opportunities: { label: '作成済商談数' },
        num_won_opportunities: { label: '受注商談' },
        response_rate: { label: '応答率（%）' },
        roi: { label: 'ROI（%）' },
        owner_id: { label: 'キャンペーン担当者' },
        landing_page_url: { label: 'ランディングページ' },
        is_active: { label: '有効' },
      },
      _views: {
        all_campaigns: { label: '全キャンペーン' },
        campaign_gantt: { label: 'キャンペーン日程' },
        campaign_calendar: { label: 'キャンペーンカレンダー' },
        campaign_timeline: { label: 'マーケティングタイムライン' },
      },
      _sections: {
        basic: { label: 'キャンペーン情報' },
        schedule: { label: 'スケジュール' },
        budget: { label: '予算・ROI' },
        metrics: { label: '実績' },
        assignment: { label: '担当者' },
        assets: { label: 'キャンペーンアセット' },
      },
      _actions: {
        enroll_leads: { label: 'メンバーを一括登録' },
      },
    },
    crm_campaign_member: {
      _validations: {
        lead_or_contact_required: {
          message: 'キャンペーンメンバーはリードまたは取引先責任者のいずれかを参照する必要があります',
        },
        lead_and_contact_exclusive: {
          message: 'キャンペーンメンバーはリードまたは取引先責任者のどちらか一方のみを参照できます。両方は参照できません',
        },
      },
      label: 'キャンペーンメンバー',
      pluralLabel: 'キャンペーンメンバー',
      description: 'キャンペーンの対象となったリード・取引先責任者とその反応状況',
      fields: {
        member_number: { label: 'メンバー番号' },
        crm_campaign: { label: 'キャンペーン' },
        crm_lead: { label: 'リード', help: '登録時点でリードだったメンバーに設定されます' },
        crm_contact: { label: '取引先責任者', help: '既存の取引先責任者であるメンバーに設定されます' },
        status: {
          label: 'ステータス',
          options: {
            sent: '送信済', responded: '応答済',
            converted: '変換済', unsubscribed: '配信停止',
          },
        },
        added_date: { label: '追加日時' },
        response_date: { label: '応答日時' },
        has_responded: { label: '応答済' },
      },
      _sections: {
        basic: { label: '基本情報' },
        response: { label: '反応トラッキング' },
      },
      _actions: {
        mark_responded: {
          label: '応答済にする',
          successMessage: 'このキャンペーンメンバーの応答を記録しました。',
        },
      },
    },
  },
  apps: {
    crm_marketing: {
      label: 'マーケティング',
      description: 'キャンペーンと、それが届くリード・取引先責任者・取引先',
      navigation: {
        group_audience: { label: 'オーディエンス' },
        group_work: { label: 'マイワーク' },
        group_reports: { label: 'レポート' },
        group_help: { label: 'ヘルプ' },
        nav_approval_requests: { label: '受信トレイ' },
        nav_campaign: { label: 'キャンペーン' },
        nav_help_marketing: { label: 'マーケティングマニュアル' },
      },
    },
  },
  hooks: {
    campaign_validation: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'キャンペーンの開始日（{{start}}）は終了日（{{end}}）より後にできません。',
          reasons: {
            in_progress_dates: { message: '開始日と終了日の両方がないキャンペーンは「実施中」にできません。' },
          },
        },
      },
    },
    campaign_member_enrollment_gate: {
      refusals: {
        VALIDATION_FAILED: {
          message: '選択したキャンペーンは参加受付中ではないか、すでに存在しません。メンバーを追加できるのは「計画中」または「実施中」のキャンペーンだけです。誰も追加されていません。',
          reasons: {
            named: { message: '{{campaign}}は参加受付中ではないか、すでに存在しません。メンバーを追加できるのは「計画中」または「実施中」のキャンペーンだけです。誰も追加されていません。' },
          },
        },
        FORBIDDEN: {
          message: '{{lead}}はメール配信停止を選んでいるため、このリードはキャンペーンに追加されませんでした。',
          reasons: {
            contact: { message: 'この取引先責任者はメール配信停止を選んでいるため、この取引先責任者はキャンペーンに追加されませんでした。' },
            contact_named: { message: '{{contact}}はメール配信停止を選んでいるため、この取引先責任者はキャンペーンに追加されませんでした。' },
          },
        },
      },
    },
    campaign_member_enrollment_gate_update: {
      refusals: {
        VALIDATION_FAILED: {
          message: '選択したキャンペーンは参加受付中ではないか、すでに存在しません。メンバーを追加できるのは「計画中」または「実施中」のキャンペーンだけです。誰も追加されていません。',
          reasons: {
            named: { message: '{{campaign}}は参加受付中ではないか、すでに存在しません。メンバーを追加できるのは「計画中」または「実施中」のキャンペーンだけです。誰も追加されていません。' },
          },
        },
        FORBIDDEN: {
          message: '{{lead}}はメール配信停止を選んでいるため、このリードはキャンペーンに追加されませんでした。',
          reasons: {
            contact: { message: 'この取引先責任者はメール配信停止を選んでいるため、この取引先責任者はキャンペーンに追加されませんでした。' },
            contact_named: { message: '{{contact}}はメール配信停止を選んでいるため、この取引先責任者はキャンペーンに追加されませんでした。' },
          },
        },
      },
    },
    campaign_member_unique: {
      refusals: {
        DUPLICATE_VALUE: { message: '{{ person }} はすでに {{ campaign }} のメンバーです。もう 1 件追加せず、既存のメンバーを開いてください。' },
      },
    },
    campaign_member_unique_update: {
      refusals: {
        DUPLICATE_VALUE: { message: '{{ person }} はすでに {{ campaign }} のメンバーです。もう 1 件追加せず、既存のメンバーを開いてください。' },
      },
    },
  },
  flows: {
    campaign_enrollment: {
      label: 'キャンペーンにメンバーを登録',
      successMessage: 'キャンペーンへのメンバー登録が完了しました。',
      refusals: {
        end_refused: {
          message:
            '選択された人のうち {{refusedCount}} 人の登録が拒否されました：新規追加 {{enrolledCount}} 人、既にメンバー {{alreadyCount}} 人、メール配信停止またはメールアドレスなしでスキップ {{skippedCount}} 人、拒否 {{refusedCount}} 人。拒否された人はキャンペーンに追加されていません。理由はフローの実行ログに一人ずつ記録されています。',
        },
        refuse_not_open: {
          message:
            'このキャンペーンは参加受付中ではないか、すでに存在しません。メンバーを追加できるのは「計画中」または「実施中」のキャンペーンだけです。誰も追加されていません。',
        },
      },
      screens: {
        screen_1: {
          title: '登録条件',
          fields: {
            memberSource: { label: '登録するメンバーの種類', options: { leads: 'リード', contacts: '取引先責任者' } },
            leadStatus: { label: '登録するリードのステータス', options: { new: '新規', contacted: 'コンタクト済み', qualified: '適格' } },
            contactDepartment: {
              label: '登録する取引先責任者の部門',
              options: { executive: '経営層', sales: '営業部', marketing: 'マーケティング部', engineering: 'エンジニアリング部', support: 'サポート部', finance: '経理部', hr: '人事部', operations: 'オペレーション部' },
            },
          },
        },
        confirm: {
          title: '登録の確認',
          description: '{{ campaignRecord.name }}に新規追加される人 {{enrollCount}} 人、既にメンバー {{alreadyCount}} 人、メール配信停止またはメールアドレスなしでスキップ {{skippedCount}} 人。まだ誰も追加されていません。その間に他の人が追加した人は、二重には追加されません。1 回の実行で追加できるのは 1000 人までです。さらに追加するには、もう一度実行してください。',
          fields: { confirmChoice: { label: '次の操作', options: { enroll: '確認：キャンペーンに追加する', back: '戻る：条件を変更する' } } },
        },
        nobody: {
          title: '登録できる人がいません',
          description: '{{ campaignRecord.name }}に追加できる人がいません：既にメンバー {{alreadyCount}} 人、メール配信停止またはメールアドレスなしでスキップ {{skippedCount}} 人。「次へ」を押すと、条件の変更に戻ります。',
        },
        result: {
          title: '登録結果',
          description: 'キャンペーンに新規追加 {{enrolledCount}} 人、既にメンバー {{alreadyCount}} 人、メール配信停止またはメールアドレスなしでスキップ {{skippedCount}} 人。',
          fields: { campaignLink: { label: 'キャンペーン' } },
        },
      },
    },
    campaign_lead_member_enroll: {
      refusals: {
        refuse_campaign_not_open: {
          message:
            '{{ campaignRecord.name | default: "選択したキャンペーン" }}は参加受付中ではないか、すでに存在しません。メンバーを追加できるのは「計画中」または「実施中」のキャンペーンだけです。誰も追加されていません。',
        },
        refuse_lead_opted_out: {
          message: '{{ leadRecord.full_name }}はメール配信停止を選んでいるため、このリードはキャンペーンに追加されませんでした。',
        },
      },
    },
    campaign_contact_member_enroll: {
      refusals: {
        refuse_campaign_not_open: {
          message:
            '{{ campaignRecord.name | default: "選択したキャンペーン" }}は参加受付中ではないか、すでに存在しません。メンバーを追加できるのは「計画中」または「実施中」のキャンペーンだけです。誰も追加されていません。',
        },
        refuse_contact_opted_out: {
          message: '{{ contactRecord.full_name | default: "この取引先責任者" }}はメール配信停止を選んでいるため、この取引先責任者はキャンペーンに追加されませんでした。',
        },
      },
    },
  },
  books: {
    crm_marketing_manual: {
      label: 'HotCRM マーケティングマニュアル',
      description: 'キャンペーン：各数値が数えているもの、そして自動で動くもの。',
      groups: {
        marketing: { label: 'キャンペーン' },
      },
    },
  },
};

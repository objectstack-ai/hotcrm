// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { EmailTemplatePack } from './_bundle';

/** 日本語 (ja-JP) — the sales package's notification templates. See `en.ts`. */
export const jaJP: EmailTemplatePack = {
  'crm.account_approved': {
    label: 'アカウント承認済み',
    subject: 'アカウントが承認されました: {{name}}',
    bodyHtml: '<p>このアカウントは承認され、正式なデータになりました。</p>',
  },
  'crm.account_approval_overdue': {
    label: 'アカウント承認の期限超過',
    subject: 'アカウント承認が期限を過ぎています: {{name}}',
    bodyHtml: '<p>アカウント {{name}} の承認は {{since}} から {{days}} 営業日待っており、承認者はまだ判断していません。承認者に確認するか、承認受信箱で依頼を再割り当てしてください。</p>',
  },
  'crm.account_approval_reminder': {
    label: 'アカウント承認リマインダー',
    subject: 'アカウント承認が保留中です: {{name}}',
    bodyHtml: '<p>アカウント {{name}} の承認は {{since}} から {{days}} 営業日待っています。承認受信箱で承認または却下してください。</p>',
  },
  'crm.account_rejected': {
    label: 'アカウント未承認',
    subject: 'アカウントが承認されませんでした: {{name}}',
    bodyHtml: '<p>このアカウントは承認されませんでした。内容を修正のうえ、再度承認を依頼してください。</p>',
  },
  'crm.contact_welcome': {
    label: '新規取引先責任者',
    subject: '新しい取引先責任者: {{person_name}}',
    bodyHtml: '<p>{{person_name}} が取引先責任者として追加されました。ご挨拶の連絡をしてください。</p>',
  },
  'crm.contract_expired': {
    label: '契約の満了',
    subject: '契約が満了しました: {{contract}}',
    bodyHtml: '<p>契約 {{contract}} は終了日に達し、満了として記録されました。</p>',
  },
  'crm.contract_renewal': {
    label: '契約更新の時期',
    subject: '契約の更新時期です: {{contract}}',
    bodyHtml: '<p>契約 {{contract}} は {{end_date}} に終了します。更新の相談を始めてください。</p>',
  },
  'crm.deal_stalled': {
    label: '停滞中の商談',
    subject: '停滞中の商談: {{name}}',
    bodyHtml: '<p>商談 {{name}} は「{{stage_label.ja_JP}}」に {{days_in_stage}} 日間留まっています。次の段階に進めるか、再評価してください。</p>',
  },
  'crm.large_deal_won': {
    label: '大型商談の受注',
    subject: '大型商談を受注: {{name}}',
    bodyHtml: '<p>{{name}} が {{amount | number:2}} で成約しました。チームの皆さん、おめでとうございます。</p>',
  },
  'crm.lead_conversion_approved': {
    label: 'リード変換の承認',
    subject: 'リードの変換が承認されました: {{person_name}}',
    bodyHtml: '<p>このリードは承認されました。取引先、取引先責任者、商談に変換できます。</p>',
  },
  'crm.lead_conversion_rejected': {
    label: 'リード未承認',
    subject: 'リードが承認されませんでした: {{person_name}}',
    bodyHtml: '<p>このリードの変換は承認されませんでした。引き続き対応するか、理由を付けて対象外にしてください。</p>',
  },
  'crm.lead_converted': {
    label: 'リード変換済み',
    subject: 'リードを変換しました: {{person_name}}',
    bodyHtml: '<p>リード {{person_name}} を取引先と取引先責任者に変換しました。</p>',
  },
  'crm.lead_routing_hot': {
    label: 'ホットリードの割り当て',
    subject: 'ホットリード — 24 時間以内にフォローアップ: {{person_name}}',
    bodyHtml: '<p>{{company}} の {{person_name}}（評価 {{rating}}）はあなたの担当です。明日までにフォローアップしてください。</p>',
  },
  'crm.lead_routing_new': {
    label: '新規リードの割り当て',
    subject: '新規リードがあなたに割り当てられました: {{person_name}}',
    bodyHtml: '<p>{{company}} の {{person_name}} があなたの担当になりました。3 日以内にフォローアップしてください。</p>',
  },
  'crm.opportunity_approved': {
    label: '商談承認済み',
    subject: '商談が承認されました: {{name}}',
    bodyHtml: '<p>商談 {{name}} が承認されました。</p>',
  },
  'crm.opportunity_rejected': {
    label: '商談未承認',
    subject: '商談が承認されませんでした: {{name}}',
    bodyHtml: '<p>商談 {{name}} は承認されませんでした。内容を確認・修正のうえ、再申請してください。</p>',
  },
  'crm.task_reminder': {
    label: 'ToDo リマインダー',
    subject: 'ToDo のリマインダー: {{subject}}',
    bodyHtml: '<p>ToDo「{{subject}}」が期限を迎えました（リマインダー設定: {{reminder_date}}）。</p>',
  },
  'crm.urgent_task': {
    label: '緊急 ToDo',
    subject: '緊急の ToDo: {{subject}}',
    bodyHtml: '<p>緊急の ToDo「{{subject}}」が割り当てられました。対応をお願いします。</p>',
  },
  // Sent by `contract_drafted_notice` when accepting a quote drafts its
  // contract (#2371 row 6).
  // A change order's notices (hotcrm#2809).
  'crm.contract_change_approved': {
    label: '契約変更書の承認',
    subject: '契約変更書が承認されました: {{number}}',
    bodyHtml: '<p>契約 {{contract}} の契約変更書 {{number}} が承認されました。双方が署名した補足合意書を契約変更書にアップロードしてください。アップロードすると契約が変更されます。</p>',
  },
  'crm.contract_change_rejected': {
    label: '契約変更書の却下',
    subject: '契約変更書が却下されました: {{number}}',
    bodyHtml: '<p>契約 {{contract}} の契約変更書 {{number}} は却下されました: {{comment}}。契約は変わりません。変更がまだ必要なら、新しい契約変更書を作成してください。</p>',
  },
  'crm.contract_change_applied': {
    label: '契約変更書の適用',
    subject: '契約が変更されました: {{contract}}',
    bodyHtml: '<p>契約変更書 {{number}} が適用されました。契約 {{contract}} はバージョン {{version}} になりました。新しい条件で入金計画と請求書を確認してください。</p>',
  },
  'crm.contract_drafted': {
    label: '契約を起草しました',
    subject: '契約を起草しました: {{contract}}',
    bodyHtml: '<p>見積の承諾により契約 {{contract}} を起草しました。期間と契約種別は初期値です。有効化する前に確認してください。</p>',
  },
  // Sent by `contract_approval` once the last level approves: the contract is
  // Pending Signature (hotcrm#3088).
  'crm.contract_signature_due': {
    label: '契約が承認されました（署名待ち）',
    subject: '契約が承認されました（署名待ち）: {{contract}}',
    bodyHtml: '<p>契約 {{contract}} は承認され、署名待ちになりました。双方が署名した契約書を「署名済みコピー」にアップロードして保存すると、契約が有効になります。それまで契約条件はロックされています。変更するには下書きに戻してから再度申請してください。</p>',
  },
  // Sent by `contract_activated_notice` when a contract enters Activated
  // (hotcrm#3088).
  'crm.contract_activated': {
    label: '契約が有効になりました',
    subject: '契約が有効になりました: {{contract}}',
    bodyHtml: '<p>契約 {{contract}} が有効になりました。注文と請求を進められます。</p>',
  },
};

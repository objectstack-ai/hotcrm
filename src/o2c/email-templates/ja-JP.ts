// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { EmailTemplatePack } from '../../sales/email-templates/_bundle';

/** 日本語（ja-JP）— 受注から入金の通知テンプレート（`invoice_request_approval`、`invoice_registered_notice`、`invoice_reversal_approval`、`invoice_reversal_registered_notice`）。 */
export const jaJP: EmailTemplatePack = {
  'crm.invoice_request_to_invoice': {
    label: '請求書発行依頼の発行待ち',
    subject: '請求書発行依頼 {{number}} が発行待ちになりました',
    bodyHtml: '<p>請求書発行依頼 {{number}} が承認され、発行待ちのキューに入りました。税務プラットフォームで請求書を発行し、依頼の「請求書を登録」で登録してください。</p>',
  },
  'crm.invoice_request_rejected': {
    label: '請求書発行依頼の却下',
    subject: '請求書発行依頼 {{number}} が却下されました',
    bodyHtml: '<p>請求書発行依頼 {{number}} が却下されました。承認者のコメント：{{comment}}</p><p>依頼を修正して再提出するか、依頼を取り消してください。</p>',
  },
  'crm.invoice_registered': {
    label: '請求書の登録',
    subject: '請求書発行依頼 {{number}} に請求書 {{invoice}} が登録されました',
    bodyHtml: '<p>経理が請求書発行依頼 {{number}} に請求書 {{invoice}} を登録しました。この請求書は注文と契約の請求済に計上されます。</p>',
  },
  'crm.invoice_reversal_approved': {
    label: '赤字訂正依頼の承認',
    subject: '請求書 {{invoice}} の赤字訂正依頼 {{number}} が承認されました',
    bodyHtml: '<p>請求書 {{invoice}} の赤字訂正依頼 {{number}} が承認されました（金額 {{amount | number:2}}）。税務プラットフォームで赤字訂正を開始し、請求書の「赤字訂正を登録」で赤字請求書を登録してください。登録するまで「登録待ちの赤字訂正」に表示されます。</p>',
  },
  'crm.invoice_reversal_rejected': {
    label: '赤字訂正依頼の却下',
    subject: '請求書 {{invoice}} の赤字訂正依頼 {{number}} が却下されました',
    bodyHtml: '<p>請求書 {{invoice}} の赤字訂正依頼 {{number}} が却下されました。承認者のコメント：{{comment}}</p><p>請求書は「発行済」に戻りました。まだ訂正が必要な場合は、請求書で新しく依頼してください。</p>',
  },
  'crm.invoice_reversal_registered': {
    label: '赤字訂正の登録',
    subject: '請求書 {{invoice}} が赤字請求書 {{red_invoice}} で訂正されました',
    bodyHtml: '<p>経理が赤字訂正依頼 {{number}} に赤字請求書 {{red_invoice}} を登録しました。請求書 {{invoice}} は「赤字訂正済み」となり、請求済に計上されなくなりました。</p>',
  },
  'crm.sales_order_cancelled': {
    label: '注文のキャンセル',
    subject: '{{customer}}の注文 {{order}} がキャンセルされました',
    bodyHtml: '<p>{{canceller}}さんが{{customer}}の注文 {{order}} をキャンセルしました。</p><p>理由：{{reason}}</p><p>入金済み：{{received | number:2}}。未完了の請求書発行依頼：{{requests}}。</p>',
  },
  'crm.contract_plan_adjust': {
    label: '契約の入金計画の調整',
    subject: '{{contract}} の入金計画を調整してください',
    bodyHtml: '<p>契約 {{contract}} の金額は {{value | number:2}} になりました。入金計画は複数のステップがある、入金済みがある、請求実行のステップがある、または金額が 0 のため、変更されていません。新しい金額に合うよう、入金計画を手動で調整してください。</p>',
  },
};

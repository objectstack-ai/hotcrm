// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { EmailTemplatePack } from '../../sales/email-templates/_bundle';

/** 日本語（ja-JP）— 受注から入金の通知テンプレート（`invoice_request_approval`、`invoice_registered_notice`）。 */
export const jaJP: EmailTemplatePack = {
  'crm.invoice_request_to_invoice': {
    label: '請求書発行依頼の発行待ち',
    subject: '請求書発行依頼 {{number}} が発行待ちになりました',
    bodyHtml: '<p>請求書発行依頼 {{number}} が承認され、発行待ちのキューに入りました。税務プラットフォームで請求書を発行し、依頼の「請求書を登録」で登録してください。</p>',
  },
  'crm.invoice_request_rejected': {
    label: '請求書発行依頼の却下',
    subject: '請求書発行依頼 {{number}} が却下されました',
    bodyHtml: '<p>請求書発行依頼 {{number}} が却下されました。依頼の承認コメントを確認し、修正して再提出するか、依頼を取り消してください。</p>',
  },
  'crm.invoice_registered': {
    label: '請求書の登録',
    subject: '請求書発行依頼 {{number}} に請求書 {{invoice}} が登録されました',
    bodyHtml: '<p>経理が請求書発行依頼 {{number}} に請求書 {{invoice}} を登録しました。この請求書は注文と契約の請求済に計上されます。</p>',
  },
};

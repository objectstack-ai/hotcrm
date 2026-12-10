// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { TranslationBundle } from '@objectstack/spec/system';

/**
 * The step names the flow designer, the run history and the approval
 * timeline show for this package's flows (`flows.<flow>.label` and
 * `flows.<flow>.nodes.<node>.label`), which ObjectStack 19 checks per locale
 * (`i18n/missing-flow`). English is the label written on the flow itself.
 *
 * A bundle of its own beside the package's main one: the platform deep-merges
 * every bundle a package registers, per locale, so these rows join the
 * `flows` entries the main bundle already carries (screens, refusals, records)
 * without restating them. A hand-written row there wins nothing over one here:
 * keep each key in one place.
 */
export const ExpenseFlowStepTranslations: TranslationBundle = {
  'zh-CN': {
    flows: {
      expense_report_approval: {
        nodes: {
          start: { label: '开始（提交了无项目的报销单）' },
          check_manager: { label: '有上级？' },
          check_amount: { label: '合计 2000 或以上？' },
          end: { label: '结束' },
          stamp_approver: { label: '记录上级为审批人' },
          mark_approved: { label: '标记为已批准' },
        },
      },
      expense_request_approval: {
        nodes: {
          start: { label: '开始（提交了无项目的出差申请）' },
          check_manager: { label: '有上级？' },
          end: { label: '结束' },
          stamp_approver: { label: '记录上级为审批人' },
        },
      },
      expense_approver_reassign: {
        label: '转签后更新审批人',
        nodes: {
          start: { label: '开始（审批步骤已转签）' },
          check_person: { label: '是一个人？' },
          check_object: { label: '报销单还是出差申请？' },
          end: { label: '结束' },
          write_report: { label: '写入报销单的审批人' },
          write_request: { label: '写入出差申请的审批人' },
        },
      },
    },
  },
  'ja-JP': {
    flows: {
      expense_report_approval: {
        nodes: {
          start: { label: '開始（プロジェクトなしの精算書の申請時）' },
          check_manager: { label: '上長がいる？' },
          check_amount: { label: '合計 2000 以上？' },
          end: { label: '終了' },
          stamp_approver: { label: '上長を承認者として記録' },
          mark_approved: { label: '承認済みにする' },
        },
      },
      expense_request_approval: {
        nodes: {
          start: { label: '開始（プロジェクトなしの出張申請の申請時）' },
          check_manager: { label: '上長がいる？' },
          end: { label: '終了' },
          stamp_approver: { label: '上長を承認者として記録' },
        },
      },
      expense_approver_reassign: {
        label: '再割り当て後の承認者の更新',
        nodes: {
          start: { label: '開始（承認ステップの再割り当て時）' },
          check_person: { label: '個人？' },
          check_object: { label: '精算書か出張申請か？' },
          end: { label: '終了' },
          write_report: { label: '精算書の承認者を記録' },
          write_request: { label: '出張申請の承認者を記録' },
        },
      },
    },
  },
  'es-ES': {
    flows: {
      expense_report_approval: {
        nodes: {
          start: { label: 'Inicio (informe sin proyecto enviado)' },
          check_manager: { label: '¿Tiene responsable?' },
          check_amount: { label: '¿Total de 2000 o más?' },
          end: { label: 'Fin' },
          stamp_approver: { label: 'Registrar al responsable como aprobador' },
          mark_approved: { label: 'Marcar como aprobado' },
        },
      },
      expense_request_approval: {
        nodes: {
          start: { label: 'Inicio (solicitud de viaje sin proyecto enviada)' },
          check_manager: { label: '¿Tiene responsable?' },
          end: { label: 'Fin' },
          stamp_approver: { label: 'Registrar al responsable como aprobador' },
        },
      },
      expense_approver_reassign: {
        label: 'El aprobador sigue a una reasignación',
        nodes: {
          start: { label: 'Inicio (paso de aprobación reasignado)' },
          check_person: { label: '¿Es una persona?' },
          check_object: { label: '¿Informe o solicitud de viaje?' },
          end: { label: 'Fin' },
          write_report: { label: 'Registrar el aprobador del informe' },
          write_request: { label: 'Registrar el aprobador de la solicitud de viaje' },
        },
      },
    },
  },
};

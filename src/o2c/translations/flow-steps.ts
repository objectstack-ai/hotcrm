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
export const O2cFlowStepTranslations: TranslationBundle = {
  'zh-CN': {
    flows: {
      sales_order_contract_fill: {
        label: '订单合同同步到其下属记录',
        nodes: {
          start: { label: '开始（订单的合同已变更）' },
          had_contract: { label: '订单原先有合同？' },
          move_loop_steps: { label: '遍历每个计划步骤' },
          move_loop_invoices: { label: '遍历每张发票' },
          move_loop_payments: { label: '遍历每笔回款' },
          has_contract: { label: '订单现在有合同？' },
          fill_loop_steps: { label: '遍历每个计划步骤' },
          fill_loop_invoices: { label: '遍历每张发票' },
          fill_loop_payments: { label: '遍历每笔回款' },
          end: { label: '结束' },
          move_find_steps: { label: '查找订单在原合同上的计划步骤' },
          fill_find_steps: { label: '查找订单未关联合同的计划步骤' },
        },
      },
      sales_order_confirmed_plan_step: {
        label: '订单确认后生成回款计划',
        nodes: {
          start: { label: '开始（订单已确认）' },
          find_step: { label: '订单已有回款计划？' },
          get_order: { label: '获取已确认的订单' },
          create_step: { label: '创建回款计划步骤' },
          end: { label: '结束' },
        },
      },
      sales_order_amount_plan_step: {
        label: '回款计划跟随订单金额',
        nodes: {
          start: { label: '开始（订单总价已变更）' },
          find_steps: { label: '查找订单的回款计划' },
          get_step: { label: '获取唯一的计划步骤' },
          get_order: { label: '获取订单' },
          update_step: { label: '将计划步骤设为订单总价' },
          sum_invoiced: { label: '合计指向它的发票金额' },
          end: { label: '结束' },
        },
      },
      sales_order_cancelled_plan_trim: {
        label: '订单取消后裁减回款计划',
        nodes: {
          start: { label: '开始（订单已取消）' },
          find_steps: { label: '查找订单的回款计划' },
          loop_steps: { label: '遍历每个计划步骤' },
          check_received: { label: '已有回款？' },
          delete_step: { label: '删除计划步骤' },
          trim_step: { label: '将计划步骤降为已回款金额' },
          step_done: { label: '下一个计划步骤' },
          end: { label: '结束' },
        },
      },
      billing_milestone_record_payment: {
        label: '从回款计划登记回款',
        nodes: {
          start: { label: '开始' },
          get_step: { label: '读取回款计划节点' },
          check_step: { label: '找到节点？' },
          refuse_missing: { label: '节点不存在' },
          get_order: { label: '读取订单' },
          check_order: { label: '订单已取消？' },
          check_received: { label: '节点已全部回款？' },
          refuse_cancelled: { label: '订单已取消' },
          refuse_received: { label: '节点已全部回款' },
          payment_form: { label: '回款信息' },
          create_payment: { label: '创建回款' },
          result: { label: '回款已登记' },
          end: { label: '结束' },
        },
      },
      billing_milestone_request_invoice: {
        label: '从回款计划申请开票',
        nodes: {
          start: { label: '开始' },
          get_step: { label: '读取回款计划节点' },
          check_step: { label: '找到节点？' },
          refuse_missing: { label: '节点不存在' },
          judge_rate: { label: '判断税率' },
          check_rate: { label: '税率有效？' },
          refuse_rate: { label: '税率无效' },
          get_order: { label: '读取订单' },
          get_contract: { label: '读取合同' },
          name_from_order: { label: '品名取订单名称' },
          name_from_contract: { label: '品名取合同名称' },
          create_request: { label: '创建开票申请' },
          create_line: { label: '创建开票申请明细' },
          answer: { label: '记下开票申请' },
          end: { label: '结束' },
        },
      },
    },
  },
  'ja-JP': {
    flows: {
      sales_order_contract_fill: {
        label: '注文の契約を関連レコードに反映',
        nodes: {
          start: { label: '開始（注文の契約の変更時）' },
          had_contract: { label: '注文に以前契約があった？' },
          move_loop_steps: { label: '計画ステップごとに' },
          move_loop_invoices: { label: '請求書ごとに' },
          move_loop_payments: { label: '入金ごとに' },
          has_contract: { label: '注文に現在契約がある？' },
          fill_loop_steps: { label: '計画ステップごとに' },
          fill_loop_invoices: { label: '請求書ごとに' },
          fill_loop_payments: { label: '入金ごとに' },
          end: { label: '終了' },
          move_find_steps: { label: '以前の契約にある注文の計画ステップを検索' },
          fill_find_steps: { label: '契約のない注文の計画ステップを検索' },
        },
      },
      sales_order_confirmed_plan_step: {
        label: '確定した注文に入金計画を作成',
        nodes: {
          start: { label: '開始（注文が確定済みになった時）' },
          find_step: { label: '注文に入金計画がある？' },
          get_order: { label: '確定した注文を取得' },
          create_step: { label: '入金計画ステップを作成' },
          end: { label: '終了' },
        },
      },
      sales_order_amount_plan_step: {
        label: '入金計画を注文金額に合わせる',
        nodes: {
          start: { label: '開始（注文の合計金額の変更時）' },
          find_steps: { label: '注文の入金計画を検索' },
          get_step: { label: '唯一の計画ステップを取得' },
          get_order: { label: '注文を取得' },
          update_step: { label: '計画ステップを注文の合計金額にする' },
          sum_invoiced: { label: '計画ステップの請求書金額を合計' },
          end: { label: '終了' },
        },
      },
      sales_order_cancelled_plan_trim: {
        label: 'キャンセルした注文の入金計画を縮小',
        nodes: {
          start: { label: '開始（注文がキャンセルされた時）' },
          find_steps: { label: '注文の入金計画を検索' },
          loop_steps: { label: '計画ステップごとに' },
          check_received: { label: '入金済みの金額がある？' },
          delete_step: { label: '計画ステップを削除' },
          trim_step: { label: '計画ステップを入金済みの金額に下げる' },
          step_done: { label: '次の計画ステップへ' },
          end: { label: '終了' },
        },
      },
      billing_milestone_record_payment: {
        label: '入金計画から入金を登録',
        nodes: {
          start: { label: '開始' },
          get_step: { label: '入金計画のステップを取得' },
          check_step: { label: 'ステップがあるか？' },
          refuse_missing: { label: 'ステップが見つからない' },
          get_order: { label: '注文を取得' },
          check_order: { label: '注文はキャンセル済み？' },
          check_received: { label: 'ステップは全額入金済み？' },
          refuse_cancelled: { label: '注文はキャンセル済み' },
          refuse_received: { label: 'ステップは全額入金済み' },
          payment_form: { label: '入金の詳細' },
          create_payment: { label: '入金を作成' },
          result: { label: '入金を登録しました' },
          end: { label: '終了' },
        },
      },
      billing_milestone_request_invoice: {
        label: '入金計画から請求書発行を依頼',
        nodes: {
          start: { label: '開始' },
          get_step: { label: '入金計画のステップを取得' },
          check_step: { label: 'ステップあり？' },
          refuse_missing: { label: 'ステップなし' },
          judge_rate: { label: '税率を判定' },
          check_rate: { label: '税率は有効？' },
          refuse_rate: { label: '税率が無効' },
          get_order: { label: '注文を取得' },
          get_contract: { label: '契約を取得' },
          name_from_order: { label: '品名に注文名を使用' },
          name_from_contract: { label: '品名に契約名を使用' },
          create_request: { label: '請求書発行依頼を作成' },
          create_line: { label: '請求書発行依頼の明細を作成' },
          answer: { label: '依頼を記録' },
          end: { label: '終了' },
        },
      },
    },
  },
  'es-ES': {
    flows: {
      sales_order_contract_fill: {
        label: 'El contrato del pedido pasa a sus registros',
        nodes: {
          start: { label: 'Inicio (cambió el contrato del pedido)' },
          had_contract: { label: '¿El pedido tenía contrato?' },
          move_loop_steps: { label: 'Para cada paso del plan' },
          move_loop_invoices: { label: 'Para cada factura' },
          move_loop_payments: { label: 'Para cada cobro' },
          has_contract: { label: '¿El pedido tiene contrato ahora?' },
          fill_loop_steps: { label: 'Para cada paso del plan' },
          fill_loop_invoices: { label: 'Para cada factura' },
          fill_loop_payments: { label: 'Para cada cobro' },
          end: { label: 'Fin' },
          move_find_steps: { label: 'Buscar los pasos del plan del pedido en el contrato anterior' },
          fill_find_steps: { label: 'Buscar los pasos del plan del pedido sin contrato' },
        },
      },
      sales_order_confirmed_plan_step: {
        label: 'El pedido confirmado recibe un plan de cobro',
        nodes: {
          start: { label: 'Inicio (el pedido pasó a Confirmado)' },
          find_step: { label: '¿El pedido tiene un plan de cobro?' },
          get_order: { label: 'Obtener el pedido confirmado' },
          create_step: { label: 'Crear el paso del plan de cobro' },
          end: { label: 'Fin' },
        },
      },
      sales_order_amount_plan_step: {
        label: 'El plan de cobro sigue el importe del pedido',
        nodes: {
          start: { label: 'Inicio (cambió el total del pedido)' },
          find_steps: { label: 'Buscar el plan de cobro del pedido' },
          get_step: { label: 'Obtener el único paso' },
          get_order: { label: 'Obtener el pedido' },
          update_step: { label: 'Poner el paso al total del pedido' },
          sum_invoiced: { label: 'Sumar lo facturado contra el paso' },
          end: { label: 'Fin' },
        },
      },
      sales_order_cancelled_plan_trim: {
        label: 'El pedido cancelado recorta su plan de cobro',
        nodes: {
          start: { label: 'Inicio (el pedido pasó a Cancelado)' },
          find_steps: { label: 'Buscar el plan de cobro del pedido' },
          loop_steps: { label: 'Para cada paso del plan' },
          check_received: { label: '¿Se ha cobrado algo?' },
          delete_step: { label: 'Eliminar el paso' },
          trim_step: { label: 'Bajar el paso a lo cobrado' },
          step_done: { label: 'Siguiente paso' },
          end: { label: 'Fin' },
        },
      },
      billing_milestone_record_payment: {
        label: 'Registrar cobro desde el plan de cobro',
        nodes: {
          start: { label: 'Inicio' },
          get_step: { label: 'Obtener el hito del plan de cobro' },
          check_step: { label: '¿Existe el hito?' },
          refuse_missing: { label: 'Hito no encontrado' },
          get_order: { label: 'Obtener pedido' },
          check_order: { label: '¿Pedido cancelado?' },
          check_received: { label: '¿Hito cobrado por completo?' },
          refuse_cancelled: { label: 'El pedido está cancelado' },
          refuse_received: { label: 'Hito cobrado por completo' },
          payment_form: { label: 'Datos del cobro' },
          create_payment: { label: 'Crear el cobro' },
          result: { label: 'Cobro registrado' },
          end: { label: 'Fin' },
        },
      },
      billing_milestone_request_invoice: {
        label: 'Solicitar factura desde el plan de cobro',
        nodes: {
          start: { label: 'Inicio' },
          get_step: { label: 'Obtener paso del plan de cobro' },
          check_step: { label: '¿Paso encontrado?' },
          refuse_missing: { label: 'Paso no encontrado' },
          judge_rate: { label: 'Evaluar el tipo de IVA' },
          check_rate: { label: '¿Tipo de IVA válido?' },
          refuse_rate: { label: 'Tipo de IVA no válido' },
          get_order: { label: 'Obtener pedido' },
          get_contract: { label: 'Obtener contrato' },
          name_from_order: { label: 'Concepto con el nombre del pedido' },
          name_from_contract: { label: 'Concepto con el nombre del contrato' },
          create_request: { label: 'Crear solicitud de factura' },
          create_line: { label: 'Crear línea de la solicitud' },
          answer: { label: 'Anotar la solicitud' },
          end: { label: 'Fin' },
        },
      },
    },
  },
};

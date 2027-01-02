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
export const RevenueFlowStepTranslations: TranslationBundle = {
  'zh-CN': {
    flows: {
      quote_print_status_sync: {
        label: '报价单随商机审批更新可否打印',
        nodes: {
          start: { label: '开始（商机审批变化）' },
          find_quotes: { label: '查找它的未结报价单' },
          loop_quotes: { label: '遍历每张未结报价单' },
          judge_quote: { label: '重新判断可否打印' },
          check_complete: { label: '所有未结报价单都读过了？' },
          end_truncated: { label: '未结报价单多于一次运行可读的数量' },
          end: { label: '结束' },
        },
      },
      opportunity_approved_advance: {
        label: '已获批且有报价单的商机进入提案',
        nodes: {
          start: { label: '开始（商机已获批）' },
          find_quote: { label: '商机有报价单吗？' },
          check_quote: { label: '找到报价单？' },
          move_to_proposal: { label: '进入提案' },
          end: { label: '结束' },
        },
      },
      price_book_add_products: {
        nodes: {
          start: { label: '开始' },
          check_book: { label: '找到价格表？' },
          refuse_no_book: { label: '找不到价格表' },
          find_priced: { label: '查找已定价的产品' },
          drop_priced: { label: '排除这些产品' },
          add_entries: { label: '添加条目' },
          count_entries: { label: '统计已添加的条目' },
          check_all_added: { label: '已全部添加？' },
          find_added: { label: '查找已添加的条目' },
          drop_added: { label: '留下未添加的产品' },
          loop_products: { label: '为每个产品定价' },
          check_refused: { label: '有被拒绝的？' },
          end_refused: { label: '产品被拒绝' },
          end: { label: '结束' },
        },
      },
      quote_discount_approval: {
        nodes: {
          start: { label: '开始（需要审批的报价单提交审核）' },
          get_submitter_seat: { label: '提交人是销售经理吗？' },
          check_submitter: { label: '由销售经理提交？' },
          get_quote: { label: '读取报价单' },
          get_level1_decision: { label: '第一级由谁批准' },
          get_level1_director_seat: { label: '该审批人是销售总监吗？' },
          check_director: { label: '需要销售总监审批？' },
          back_to_draft: { label: '退回草稿' },
          end: { label: '结束' },
        },
      },
      quote_expiration: {
        label: '报价单自动过期',
        nodes: {
          start: { label: '开始（每天 01:00）' },
          loop_quotes: { label: '遍历每张报价单' },
          end: { label: '结束' },
        },
      },
      won_net_amount_backfill: {
        label: '赢单金额改为已接受报价的净额',
        nodes: {
          start: { label: '开始（每小时）' },
          find_won_deals: { label: '查找因接受报价而赢单的商机' },
          loop_deals: { label: '遍历每个赢单商机' },
          find_accepted_quotes: { label: '查找它的已接受报价单' },
          find_net_quote: { label: '读取它的已接受报价单' },
          check_needs_net: { label: '只有一张已接受报价，且金额不同？' },
          set_won_net_amount: { label: '写入赢单金额' },
          check_complete: { label: '所有赢单商机都读过了？' },
          end_truncated: { label: '商机多于一次运行可读的数量' },
          end: { label: '结束' },
        },
      },
      quote_generation: {
        nodes: {
          start: { label: '开始' },
          refuse_held: { label: '报价单被拒绝' },
          copy_lines: { label: '复制每一行' },
          check_stage: { label: '可推进到方案阶段？' },
          notify_owner: { label: '发送通知' },
          check_copied: { label: '明细全部复制成功？' },
          end: { label: '结束' },
          update_opportunity: { label: '更新商机' },
        },
      },
      quote_accepted_order: {
        nodes: {
          start: { label: '开始（报价单已接受）' },
          copy_lines: { label: '复制每一行' },
          end: { label: '结束' },
        },
      },
      quote_accepted_contract_draft: {
        nodes: {
          start: { label: '开始（报价单已接受）' },
          end: { label: '结束' },
        },
      },
    },
  },
  'ja-JP': {
    flows: {
      quote_print_status_sync: {
        label: '見積の印刷可否を商談の承認に合わせる',
        nodes: {
          start: { label: '開始（商談の承認が変化）' },
          find_quotes: { label: '未完了の見積を探す' },
          loop_quotes: { label: '未完了の見積ごとに' },
          judge_quote: { label: '印刷可否を判定し直す' },
          check_complete: { label: '未完了の見積をすべて読んだ？' },
          end_truncated: { label: '一回で読める数より未完了の見積が多い' },
          end: { label: '終了' },
        },
      },
      opportunity_approved_advance: {
        label: '承認済みで見積がある商談を提案へ',
        nodes: {
          start: { label: '開始（商談が承認済み）' },
          find_quote: { label: '商談に見積があるか？' },
          check_quote: { label: '見積あり？' },
          move_to_proposal: { label: '提案に進める' },
          end: { label: '終了' },
        },
      },
      price_book_add_products: {
        nodes: {
          start: { label: '開始' },
          check_book: { label: '価格表が見つかった？' },
          refuse_no_book: { label: '価格表が見つからない' },
          find_priced: { label: '価格設定済みの製品を検索' },
          drop_priced: { label: 'それらの製品を除外' },
          add_entries: { label: 'エントリを追加' },
          count_entries: { label: '追加したエントリを集計' },
          check_all_added: { label: 'すべて追加済み？' },
          find_added: { label: '追加したエントリを検索' },
          drop_added: { label: '未追加の製品を残す' },
          loop_products: { label: '製品ごとに価格を設定' },
          check_refused: { label: '拒否されたものがある？' },
          end_refused: { label: '製品を拒否' },
          end: { label: '終了' },
        },
      },
      quote_discount_approval: {
        nodes: {
          start: { label: '開始（承認が必要な見積のレビュー提出時）' },
          get_submitter_seat: { label: '申請者は営業マネージャーか？' },
          check_submitter: { label: '営業マネージャーが申請？' },
          get_quote: { label: '見積を取得' },
          get_level1_decision: { label: '第1段階の承認者' },
          get_level1_director_seat: { label: 'その承認者は営業ディレクターか？' },
          check_director: { label: '営業ディレクターの承認が必要？' },
          back_to_draft: { label: '下書きに戻す' },
          end: { label: '終了' },
        },
      },
      quote_expiration: {
        label: '見積の自動失効',
        nodes: {
          start: { label: '開始（毎日 01:00）' },
          loop_quotes: { label: '見積ごとに' },
          end: { label: '終了' },
        },
      },
      won_net_amount_backfill: {
        label: '受注商談の金額を承認済み見積の正味額に',
        nodes: {
          start: { label: '開始（毎時）' },
          find_won_deals: { label: '見積の承認で受注した商談を探す' },
          loop_deals: { label: '受注商談ごとに' },
          find_accepted_quotes: { label: '承認済みの見積を探す' },
          find_net_quote: { label: '承認済みの見積を読む' },
          check_needs_net: { label: '承認済み見積が一つで、金額が違う？' },
          set_won_net_amount: { label: '受注金額を書き込む' },
          check_complete: { label: '受注商談をすべて読んだ？' },
          end_truncated: { label: '一回で読める数より商談が多い' },
          end: { label: '終了' },
        },
      },
      quote_generation: {
        nodes: {
          start: { label: '開始' },
          refuse_held: { label: '見積を拒否' },
          copy_lines: { label: '各明細をコピー' },
          check_stage: { label: '提案に進められる？' },
          notify_owner: { label: '通知を送信' },
          check_copied: { label: '明細をすべてコピーできた？' },
          end: { label: '終了' },
          update_opportunity: { label: '商談を更新' },
        },
      },
      quote_accepted_order: {
        nodes: {
          start: { label: '開始（見積の承諾時）' },
          copy_lines: { label: '各明細をコピー' },
          end: { label: '終了' },
        },
      },
      quote_accepted_contract_draft: {
        nodes: {
          start: { label: '開始（見積の承諾時）' },
          end: { label: '終了' },
        },
      },
    },
  },
  'es-ES': {
    flows: {
      quote_print_status_sync: {
        label: 'Las cotizaciones siguen la aprobación de su oportunidad para imprimirse',
        nodes: {
          start: { label: 'Inicio (cambió la aprobación de la oportunidad)' },
          find_quotes: { label: 'Buscar sus cotizaciones abiertas' },
          loop_quotes: { label: 'Para cada cotización abierta' },
          judge_quote: { label: 'Volver a decidir si se puede imprimir' },
          check_complete: { label: '¿Se leyeron todas las cotizaciones abiertas?' },
          end_truncated: { label: 'Más cotizaciones abiertas de las que lee una ejecución' },
          end: { label: 'Fin' },
        },
      },
      opportunity_approved_advance: {
        label: 'Una oportunidad aprobada con cotización pasa a Propuesta',
        nodes: {
          start: { label: 'Inicio (oportunidad aprobada)' },
          find_quote: { label: '¿La oportunidad tiene una cotización?' },
          check_quote: { label: '¿Cotización encontrada?' },
          move_to_proposal: { label: 'Pasar a Propuesta' },
          end: { label: 'Fin' },
        },
      },
      price_book_add_products: {
        nodes: {
          start: { label: 'Inicio' },
          check_book: { label: '¿Se encontró la lista de precios?' },
          refuse_no_book: { label: 'Lista de precios no encontrada' },
          find_priced: { label: 'Buscar los productos ya con precio' },
          drop_priced: { label: 'Excluir esos productos' },
          add_entries: { label: 'Agregar las entradas' },
          count_entries: { label: 'Contar las entradas agregadas' },
          check_all_added: { label: '¿Todo agregado?' },
          find_added: { label: 'Buscar las entradas agregadas' },
          drop_added: { label: 'Conservar los productos no agregados' },
          loop_products: { label: 'Poner precio a cada producto' },
          check_refused: { label: '¿Alguno rechazado?' },
          end_refused: { label: 'Productos rechazados' },
          end: { label: 'Fin' },
        },
      },
      quote_discount_approval: {
        nodes: {
          start: { label: 'Inicio (cotización que necesita aprobación enviada a revisión)' },
          get_submitter_seat: { label: '¿El remitente es gerente de ventas?' },
          check_submitter: { label: '¿Lo envió un gerente de ventas?' },
          get_quote: { label: 'Obtener cotización' },
          get_level1_decision: { label: 'Quién aprobó el nivel 1' },
          get_level1_director_seat: { label: '¿Ese aprobador es director de ventas?' },
          check_director: { label: '¿Hace falta el director de ventas?' },
          back_to_draft: { label: 'Volver a Borrador' },
          end: { label: 'Fin' },
        },
      },
      quote_expiration: {
        label: 'Vencimiento automático de cotización',
        nodes: {
          start: { label: 'Inicio (diario 01:00)' },
          loop_quotes: { label: 'Para cada cotización' },
          end: { label: 'Fin' },
        },
      },
      won_net_amount_backfill: {
        label: 'Las oportunidades ganadas toman el importe neto de su cotización aceptada',
        nodes: {
          start: { label: 'Inicio (cada hora)' },
          find_won_deals: { label: 'Buscar oportunidades ganadas por una cotización aceptada' },
          loop_deals: { label: 'Para cada oportunidad ganada' },
          find_accepted_quotes: { label: 'Buscar sus cotizaciones aceptadas' },
          find_net_quote: { label: 'Leer su cotización aceptada' },
          check_needs_net: { label: '¿Una cotización aceptada, con otro importe?' },
          set_won_net_amount: { label: 'Escribir el importe ganado' },
          check_complete: { label: '¿Se leyeron todas las oportunidades ganadas?' },
          end_truncated: { label: 'Más oportunidades de las que lee una ejecución' },
          end: { label: 'Fin' },
        },
      },
      quote_generation: {
        nodes: {
          start: { label: 'Inicio' },
          refuse_held: { label: 'Cotización rechazada' },
          copy_lines: { label: 'Copiar cada línea' },
          check_stage: { label: '¿Puede avanzar a propuesta?' },
          notify_owner: { label: 'Enviar notificación' },
          check_copied: { label: '¿Se copiaron todas las líneas?' },
          end: { label: 'Fin' },
          update_opportunity: { label: 'Actualizar la oportunidad' },
        },
      },
      quote_accepted_order: {
        nodes: {
          start: { label: 'Inicio (cotización aceptada)' },
          copy_lines: { label: 'Copiar cada línea' },
          end: { label: 'Fin' },
        },
      },
      quote_accepted_contract_draft: {
        nodes: {
          start: { label: 'Inicio (cotización aceptada)' },
          end: { label: 'Fin' },
        },
      },
    },
  },
};

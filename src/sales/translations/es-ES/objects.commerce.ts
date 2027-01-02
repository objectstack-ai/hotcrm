// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { ObjectTranslationData } from '@objectstack/spec/system';

/**
 * Español (es-ES) — `objects` translations for the COMMERCE family:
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
 * `src/sales/translations/es-ES.ts`.
 */
export const commerce: Record<string, ObjectTranslationData> = {
  crm_contract: {
    _validations: {
      seller_is_company: { message: 'La empresa vendedora debe ser una unidad de negocio de tipo Empresa.' },
      seller_is_company_check: { message: 'La empresa vendedora debe ser una unidad de negocio de tipo Empresa.' },
      framework_total_equals_source_order: { message: 'El total del acuerdo es igual al importe del pedido vinculado.' },
      framework_total_equals_source_order_check: { message: 'El total del acuerdo es igual al importe del pedido vinculado. Confirme que es el total acordado para todo el acuerdo marco.' },
      end_after_start: {
        message: 'La fecha de fin debe ser posterior a la de inicio',
      },
      in_approval_needs_billing_frequency: {
        message: 'Elija la Frecuencia de facturación antes de enviar el contrato a aprobación.',
      },
      activated_needs_billing_frequency: {
        message: 'Un contrato se activa con su Frecuencia de Facturación. Elija una antes de cambiar el estado a Activado.',
      },
      contract_status_progression: {
        message: 'Este cambio de estado no está permitido. Un contrato avanza Borrador → En aprobación → Pendiente de firma → Activado → Expirado; En aprobación y Pendiente de firma pueden volver a Borrador, y cualquier estado anterior a Expirado puede pasar a Rescindido. Expirado y Rescindido son definitivos: una renovación es un contrato nuevo.',
      },
    },
    label: 'Contrato',
    pluralLabel: 'Contratos',
    description: 'Contratos y acuerdos legales',
    fields: {
      contract_number: { label: 'Número de Contrato' },
      name: { label: 'Nombre del Contrato' },
      crm_account: { label: 'Cuenta' },
      crm_contact: { label: 'Contacto Principal' },
      crm_opportunity: { label: 'Oportunidad Relacionada' },
      owner_id: { label: 'Propietario del Contrato' },
      status: {
        label: 'Estado',
        options: {
          draft: 'Borrador', in_approval: 'En aprobación', pending_signature: 'Pendiente de firma', activated: 'Activado',
          expired: 'Expirado', terminated: 'Rescindido',
        },
      },
      contract_term_months: { label: 'Plazo del Contrato (Meses)' },
      submitted_by: { label: 'Enviado por' },
      approval_amount: { label: 'Importe de aprobación', help: 'El importe sobre el que decide la aprobación: el importe del pedido en un contrato de pedido, el valor del contrato en los demás. Se escribe al enviarlo a aprobación.' },
      source_order_amount: { label: 'Importe del pedido de origen', help: 'El precio total del pedido del que se redactó este acuerdo marco, cuando se envió el acuerdo a aprobación.' },
      source_order_discount: { label: 'Descuento del pedido de origen %', help: 'El mayor descuento del pedido de origen frente al precio estándar, cuando se envió el acuerdo a aprobación. Vacío cuando una línea no tiene precio estándar.' },
      status_change_reason: { label: 'Motivo del cambio de estado', help: 'Por qué un administrador fijó el estado a mano por última vez. Lo escribe Fijar estado.' },
      termination_reason: { label: 'Motivo de la rescisión', help: 'Por qué se rescindió el contrato. Lo escribe Rescindir.' },
      terminated_on: { label: 'Rescindido el', help: 'El día en que el contrato pasó a Rescindido.' },
      start_date: { label: 'Fecha de Inicio' },
      end_date: { label: 'Fecha de Fin' },
      contract_value: { label: 'Valor del Contrato', help: 'En un Acuerdo Marco, el tope de los pedidos que cubre; 0 significa sin tope. Cuando se acuerde un total, fíjelo con Cambiar.' },
      billing_frequency: {
        label: 'Frecuencia de Facturación',
        options: { monthly: 'Mensual', quarterly: 'Trimestral', annually: 'Anual', one_time: 'Pago Único' },
      },
      // Mismo juego de valores que `crm_quote.payment_terms` — tradúzcanse igual.
      payment_terms: { label: 'Términos de Pago' },
      auto_renewal: { label: 'Renovación Automática' },
      renewal_notice_days: { label: 'Aviso de Renovación (Días)' },
      contract_type: {
        label: 'Tipo de Contrato',
        options: {
          subscription: 'Suscripción', service: 'Acuerdo de Servicio', license: 'Licencia',
          partnership: 'Asociación', nda: 'Acuerdo de Confidencialidad (NDA)',
          msa: 'Acuerdo Marco de Servicios (MSA)',
        },
      },
      signed_date: { label: 'Fecha de Firma' },
      signed_by: { label: 'Firmado Por' },
      // The countersigned copy (#2317).
      signed_copy: {
        label: 'Copia firmada',
        help: 'El contrato tal como lo firmó el cliente. Obligatoria para activar el contrato; al subirla se rellena la Fecha de Firma si está vacía.',
      },
      document_url: { label: 'Documento de Contrato' },
      special_terms: { label: 'Términos Especiales' },
      description: { label: 'Descripción' },
      automation_key: { label: 'Clave de Automatización', help: 'La automatización que redactó este contrato. La escribe esa automatización; no la edite.' },
      billing_address: { label: 'Dirección de Facturación' },
      // The contract's form, an order contract's amount and Change (#2804).
      contract_form: {
        label: 'Forma del Contrato',
        help: 'Contrato de Pedido: redactado desde un pedido, su valor es el importe del pedido. Acuerdo Marco: un acuerdo puede cubrir varios pedidos, para colaboraciones a largo plazo, entregas por lotes o pedidos por fases; su valor, escrito a mano, es el tope, y un pedido que lo supere se guarda con un aviso; un valor de 0 significa sin tope, y cuando se acuerde un total se fija con Cambiar. Otro: sin importe, como un NDA.',
        options: { order: 'Contrato de Pedido', framework: 'Acuerdo Marco', other: 'Otro' },
      },
      crm_sales_order: { label: 'Pedido de Origen', help: 'El pedido desde el que se redactó este contrato.' },
      order_amount: { label: 'Importe del Pedido', help: 'El total de los pedidos confirmados y completados de este contrato, impuestos incluidos. Los pedidos en borrador y cancelados no cuentan.' },
      linked_order_amount: { label: 'Importe de Pedidos Vinculados', help: 'El total de los pedidos no cancelados de este contrato, impuestos incluidos. Un contrato de pedido lo sigue mientras es un borrador.' },
      order_amount_shown: { label: 'Importe del Pedido', help: 'En un contrato de pedido, el importe de su pedido. En un acuerdo marco, el total de sus pedidos confirmados y completados; los pedidos en borrador y cancelados no cuentan. Impuestos incluidos.' },
      order_amount_differs: { label: 'Difiere del Importe del Pedido', help: 'El valor del contrato ya no es igual al importe del pedido. Cambiar, con Tomar importe del pedido, crea una orden de cambio que toma el importe del pedido cuando se aprueba y se aplica.' },
      remaining_quota: { label: 'Cupo Restante', help: 'El valor del contrato menos el Importe del Pedido (pedidos confirmados y completados). Es negativo cuando los pedidos superan el valor del contrato. Vacío cuando el valor del contrato es 0, que significa sin tope (ilimitado).' },
      change_reason: { label: 'Motivo del Cambio', help: 'Por qué se cambió el contrato la última vez. Se escribe al aplicarse una orden de cambio.' },
      change_amendment: { label: 'Enmienda Firmada', help: 'El acuerdo complementario firmado para el último cambio. Se escribe al aplicarse una orden de cambio.' },
      change_new_value: { label: 'Nuevo Valor del Contrato', help: 'Déjelo vacío para conservar el valor del contrato.' },
      change_new_end_date: { label: 'Nueva Fecha de Fin', help: 'Déjela vacía para conservar la fecha de fin.' },
      change_new_payment_terms: { label: 'Nuevas Condiciones de Pago', help: 'Déjelas vacías para conservar las condiciones de pago.' },
      change_from_order: { label: 'Actualizar desde el Pedido', help: 'Toma el importe actual del pedido como valor del contrato.' },
      // Versions (hotcrm#2809).
      applied_change_count: { label: "Cambios aplicados" },
      version: { label: "Versión", help: "La versión del contrato: 1 al firmarse, más una por cada orden de cambio que entró en vigor." },
      seller_company: { label: 'Empresa vendedora', help: 'La empresa que vende y figura como vendedora. Se rellena con la empresa a la que pertenece este registro o con la vendedora del documento del que procede. No cambia quién puede ver o editar el registro.' },
      seller_signed_name: { label: 'Nombre del vendedor al firmar', help: 'La razón social del vendedor cuando se firmó el documento. No cambia después.' },
      seller_signed_tax_id: { label: 'Número fiscal del vendedor al firmar', help: 'El número fiscal del vendedor cuando se firmó el documento. No cambia después.' },
      seller_name: { label: 'Vendedor', help: 'El vendedor que figura en el documento impreso.' },
      seller_tax_id: { label: 'Número fiscal del vendedor', help: 'El número fiscal del vendedor que figura en el documento impreso.' },
    },
    // Print Contract (#2317).
    _actions: {
      print_contract: { label: 'Imprimir Contrato', successMessage: 'PDF del contrato descargado.' },
      // The same print, in ⋯ on Draft and In Approval (hotcrm#3198).
      print_contract_in_menu: { label: 'Imprimir Contrato', successMessage: 'PDF del contrato descargado.' },
      // Change (#2804): one action per kind of contract.
      change_contract: { label: 'Cambiar', description: 'Crea una orden de cambio del valor, la fecha de fin o las condiciones de pago y la envía a aprobación. El contrato conserva sus valores hasta que la orden de cambio se aprueba y se sube en ella el acuerdo complementario. Deje un campo vacío para conservarlo.', submitText: 'Enviar a aprobación', successMessage: 'Orden de cambio enviada a aprobación. El contrato {{ record.name }} conserva sus valores hasta que se aprueba y se sube el acuerdo complementario.' },
      change_order_contract: { label: 'Cambiar', description: 'Crea una orden de cambio de la fecha de fin o las condiciones de pago de este contrato de pedido, o para tomar el importe actual del pedido, y la envía a aprobación. El contrato conserva sus valores hasta que la orden de cambio se aprueba y se sube en ella el acuerdo complementario. Deje un campo vacío para conservarlo.', submitText: 'Enviar a aprobación', successMessage: 'Orden de cambio enviada a aprobación. El contrato {{ record.name }} conserva sus valores hasta que se aprueba y se sube el acuerdo complementario.' },
      // The status buttons and Set Status (hotcrm#3086).
      submit_contract_approval: { label: 'Enviar a aprobación', successMessage: 'Contrato {{ record.name }} enviado a aprobación.' },
      contract_back_to_draft: { label: 'Volver a borrador', confirmText: '¿Devolver este contrato a Borrador? Sus condiciones se podrán cambiar de nuevo y deberá aprobarse otra vez antes de firmarlo.', successMessage: 'El contrato {{ record.name }} ha vuelto a Borrador.' },
      terminate_contract: { label: 'Rescindir', description: 'Termina el contrato ahora. Rescindido es definitivo: una renovación es un contrato nuevo.', submitText: 'Rescindir', successMessage: 'Contrato {{ record.name }} rescindido.' },
      terminate_active_contract: { label: 'Rescindir', description: 'Crea una orden de cambio que termina el contrato y la envía a aprobación. El contrato sigue activado hasta que se aprueba y entonces queda rescindido de inmediato. Rescindido es definitivo: una renovación es un contrato nuevo.', submitText: 'Enviar a aprobación', successMessage: 'Rescisión enviada a aprobación. El contrato {{ record.name }} sigue activado hasta que se aprueba.' },
      set_contract_status: { label: 'Fijar estado', description: 'Solo administradores: fija el estado a mano, con el motivo. Para importar contratos históricos y corregir datos; cada uso queda registrado.', successMessage: 'Estado del contrato {{ record.name }} fijado.' },
    },
    _views: {
      all_contracts: { label: 'Todos los Contratos' },
      renewal_calendar: { label: 'Calendario de Renovación' },
      contract_gantt: { label: 'Plazos del Contrato' },
      contract_timeline: { label: 'Línea de Tiempo' },
      ended_to_follow_up: { label: 'Finalizados, por dar seguimiento' },
      seller_not_owning_company: { label: 'La vendedora no es la empresa propietaria' },
    },
    _sections: {
      basic: { label: 'Información del Contrato' },
      parties: { label: 'Partes' },
      terms: { label: 'Términos y Fechas' },
      value: { label: 'Valor del Contrato' },
      orders: { label: 'Totales de Pedidos' },
      status: { label: 'Estado' },
      renewal: { label: 'Renovación' },
      change: { label: 'Último Cambio' },
    },
  },
  // Change orders (hotcrm#2809).
  crm_contract_change: {
    label: "Orden de cambio",
    pluralLabel: "Órdenes de cambio",
    description: "Un cambio en el valor, la fecha de fin o las condiciones de pago de un contrato activado, o su rescisión, aprobado antes de entrar en vigor. Un cambio de condiciones se aplica al subir el acuerdo complementario firmado por ambas partes; una rescisión, en cuanto se aprueba",
    fields: {
      change_number: { label: "Número de orden de cambio" },
      crm_contract: { label: "Contrato" },
      contract_form: { label: "Forma del contrato", options: { order: "Contrato de pedido", framework: "Acuerdo marco", other: "Otro" } },
      kind: { label: 'Tipo', help: 'Cambio de condiciones: un nuevo valor, fecha de fin o condiciones de pago. Rescisión: termina el contrato cuando se aprueba; las nuevas condiciones quedan vacías.', options: { terms: 'Cambio de condiciones', termination: 'Rescisión' } },
      reason: { label: "Motivo", help: "Por qué cambia el contrato, para los aprobadores y para el registro." },
      amendment: { label: "Acuerdo complementario", help: "El acuerdo complementario firmado por ambas partes. Súbelo cuando la orden de cambio esté aprobada: eso aplica el cambio al contrato. Una rescisión no espera a este acuerdo; se puede adjuntar después." },
      old_value: { label: "Valor anterior" },
      new_value: { label: "Nuevo valor", help: "Déjalo vacío para mantener el valor del contrato. Un contrato de pedido toma el importe de su pedido." },
      from_order: { label: "Tomar importe del pedido", help: "Solo un contrato de pedido: toma el importe actual del pedido como valor del contrato." },
      approval_amount: { label: "Valor tras el cambio", help: "El valor del contrato cuando se aplique el cambio: el nuevo valor, o el anterior si el cambio no lo toca, como en una rescisión. La aprobación decide sobre él." },
      ordered_amount: { label: 'Importe Pedido', help: 'Un acuerdo marco: los pedidos confirmados y completados que tiene ahora, impuestos incluidos.' },
      remaining_quota_after: { label: 'Cupo Restante tras el Cambio', help: 'Un acuerdo marco: el Valor tras el Cambio menos el Importe Pedido. Es negativo cuando el nuevo valor queda por debajo de lo ya pedido. Vacío cuando el valor tras el cambio es 0, que significa sin tope.' },
      open_order_count: { label: 'Pedidos confirmados', help: 'Rescisión de un acuerdo marco: cuántos de sus pedidos estaban confirmados y sin completar al enviarla.' },
      open_unpaid: { label: 'Pendiente de cobro del contrato', help: 'Una rescisión: lo que el contrato tiene ahora pendiente de cobro.' },
      open_uninvoiced: { label: 'Pendiente de facturar del contrato', help: 'Una rescisión: lo que el contrato tiene ahora pendiente de facturar.' },
      old_end_date: { label: "Fecha de fin anterior" },
      new_end_date: { label: "Nueva fecha de fin", help: "Déjala vacía para mantener la fecha de fin." },
      old_payment_terms: { label: "Condiciones de pago anteriores" },
      new_payment_terms: { label: "Nuevas condiciones de pago", help: "Déjalas vacías para mantener las condiciones de pago.", options: { net_15: 'Neto 15', net_30: 'Neto 30', net_60: 'Neto 60', net_90: 'Neto 90', due_on_receipt: 'Pago a la Recepción' } },
      status: { label: "Estado", options: { in_approval: "En aprobación", approved: "Aprobado", applied: "Aplicado", rejected: "Rechazado", recalled: "Retirado", voided: "Anulado" } },
      void_reason: { label: 'Por qué no cambió nada', options: { contract_not_activated: 'El contrato ya no estaba activado cuando se aprobó la rescisión, así que queda como estaba' } },
      submitted_by: { label: "Enviado por" },
      submitted_at: { label: "Enviado el" },
      manager_approver: { label: "Aprobado por (nivel 1)" },
      director_approver: { label: "Aprobado por (director de ventas)", help: "Vacío cuando no hizo falta el nivel del director de ventas." },
      applied_at: { label: "Aplicado el" },
      version: { label: "Versión", help: "La versión del contrato que produjo este cambio al aplicarse." },
    },
    _actions: {
      void_contract_change: { label: 'Anular', confirmText: '¿Anular esta orden de cambio? Su cambio no se aplica y el contrato queda como está. Anulado es definitivo: después se puede crear una nueva orden de cambio.', successMessage: 'Orden de cambio {{ record.change_number }} anulada. El contrato queda como está.' },
    },
    _sections: {
      change: { label: "Cambio" },
      compare: { label: "Antes y después" },
      review: { label: "Aprobación" },
    },
    _validations: {
      contract_change_status_progression: { message: "Este cambio de estado no está permitido. Una orden de cambio pasa de En aprobación → Aprobado → Aplicado, o se rechaza o retira en aprobación, o se anula una vez aprobada; Aplicado, Rechazado, Retirado y Anulado son finales, y se crea una nueva orden de cambio." },
      contract_change_below_ordered: { message: 'El nuevo valor está por debajo de lo ya pedido en este acuerdo marco.' },
      contract_change_below_ordered_check: { message: 'El nuevo valor está por debajo del Importe Pedido de este acuerdo marco. La orden de cambio se ha guardado: los pedidos ya hechos se mantienen, y el Cupo Restante queda por debajo de cero cuando se aplique el cambio.' },
    },
  },
  // The order and its lines (REQ-0010, hotcrm#2555).
  crm_sales_order: {
    // Draft Contract (#2558).
    _actions: {
      // Asks for the contract's form on the flow's first screen (hotcrm#2961).
      draft_contract: {
        label: 'Redactar contrato',
      },
      // Confirm / Complete / Cancel Order (#2716).
      confirm_sales_order: {
        label: 'Confirmar pedido',
        confirmText: '¿Confirmar este pedido? Si necesita aprobación, se envía a aprobación en su lugar. Sus líneas y su importe quedan bloqueados: para cambiarlos, pulse «Volver a Borrador».',
        successMessage: 'El pedido {{ record.name }} está Confirmado, o En aprobación si antes necesita aprobación: su estado indica cuál. Una vez confirmado, finanzas lo factura en su sistema de facturación, su plan, facturas y cobros se ven en las pestañas Planes de cobro, Facturas y Cobros, y pulse «Completar pedido» cuando esté entregado.',
      },
      complete_sales_order: {
        label: 'Completar pedido',
        confirmText: '¿Completar este pedido? Un pedido completado es definitivo: su estado y sus líneas ya no pueden cambiar.',
        successMessage: 'Pedido {{ record.name }} completado.',
      },
      cancel_sales_order: {
        label: 'Cancelar pedido',
        confirmText: '¿Cancelar este pedido? Un pedido cancelado es definitivo: no se puede reabrir y sus líneas ya no pueden cambiar. Su plan de cobro se recorta: los pasos sin nada cobrado se eliminan, y un paso cobrado en parte baja a lo cobrado.',
        successMessage: 'Pedido {{ record.name }} cancelado.',
      },
      // Confirm Order on an order with no contract: submits it for approval (hotcrm#3090).
      submit_sales_order_approval: {
        label: 'Confirmar pedido',
        confirmText: 'Este pedido no tiene contrato, así que se confirma mediante aprobación. ¿Enviarlo? Lo aprueba un gerente de ventas y, en los pedidos más grandes, también un director de ventas. Sus líneas y su importe quedan bloqueados mientras espera; una vez aprobado, queda confirmado.',
        successMessage: 'Pedido {{ record.name }} enviado a aprobación. Se confirma una vez aprobado.',
      },
      back_to_draft_sales_order: {
        label: 'Volver a Borrador',
        confirmText: '¿Devolver este pedido a Borrador? Sus líneas y su importe se podrán cambiar de nuevo, y su plan de cobro se mantiene tal cual. Hasta que se vuelva a confirmar, el pedido no cuenta en «Pendiente de cobro» ni en «Pendiente de facturar» de la cuenta, ni en el «Importe del Pedido» de un acuerdo marco.',
        successMessage: 'Pedido {{ record.name }} devuelto a Borrador.',
      },
    },
    _validations: {
      seller_is_company: { message: 'La empresa vendedora debe ser una unidad de negocio de tipo Empresa.' },
      seller_is_company_check: { message: 'La empresa vendedora debe ser una unidad de negocio de tipo Empresa.' },
      shipped_after_order: { message: 'La Fecha de Envío no puede ser anterior a la Fecha del Pedido' },
      sales_order_status_progression: { message: 'Este cambio de estado no está permitido. Un pedido avanza Borrador → Confirmado → Completado, pasando por En aprobación cuando necesita aprobación; En aprobación y Confirmado pueden volver a Borrador, y Borrador o Confirmado pueden pasar a Cancelado. Completado y Cancelado son definitivos.' },
      contract_same_account: { message: 'El contrato debe pertenecer a la Cuenta de este pedido.' },
      contract_same_account_check: { message: 'Este contrato pertenece a otra cuenta. Un pedido solo puede llevar un contrato de su propia Cuenta: elija uno de los contratos de esta cuenta, o deje Contrato vacío.' },
      framework_quota_exceeded: { message: 'Este pedido hace que el acuerdo marco supere el Valor del Contrato.' },
      framework_quota_exceeded_check: { message: 'Contando este pedido, los pedidos del acuerdo marco suman más que su Valor del Contrato. El pedido se ha guardado; «Confirmar pedido» lo enviará a aprobación. El Cupo Restante solo cuenta los pedidos confirmados y completados: queda por debajo de cero cuando se confirme este pedido, o ya lo está si está confirmado.' },
      contract_term_order_date: { message: 'La Fecha del Pedido de este pedido está fuera del plazo de su contrato.' },
      contract_term_order_date_check: { message: 'La Fecha del Pedido está fuera del periodo entre la Fecha de Inicio y la Fecha de Fin del contrato. El pedido se ha guardado: revise la fecha, o que este sea el contrato correcto.' },
    },
    label: 'Pedido',
    pluralLabel: 'Pedidos',
    description: 'Lo que un cliente pidió, sus líneas y totales, y cuánto se ha enviado',
    fields: {
      owner_id: { label: 'Propietario del Pedido' },
      order_number: { label: 'Número de Pedido' },
      name: { label: 'Nombre del Pedido' },
      crm_account: { label: 'Cuenta' },
      crm_contact: { label: 'Contacto' },
      crm_opportunity: { label: 'Oportunidad' },
      order_date: { label: 'Fecha del Pedido' },
      crm_contract: { label: 'Contrato' },
      customer_po_number: { label: 'N.º de Orden de Compra del Cliente', help: 'El número de la orden de compra del propio cliente, tal como él la citará.' },
      description: { label: 'Descripción' },
      subtotal: { label: 'Subtotal', help: 'La suma de las líneas del pedido. Solo se escribe en un pedido sin líneas. Se bloquea cuando el pedido se confirma, igual que el descuento, el impuesto y el envío.' },
      discount: { label: 'Descuento %' },
      discount_amount: { label: 'Monto de Descuento' },
      tax: { label: 'Impuesto' },
      shipping_handling: { label: 'Envío y Manipulación' },
      total_price: { label: 'Precio Total' },
      payment_terms: { label: 'Términos de Pago' },
      shipped_date: { label: 'Fecha de Envío' },
      billing_address: { label: 'Dirección de Facturación' },
      shipping_address: { label: 'Dirección de Envío' },
      external_ref: { label: 'Referencia Externa', help: 'El número del pedido en otro sistema. Una importación de la misma empresa con la misma referencia actualiza este pedido.' },
      status: { label: 'Estado', options: { draft: 'Borrador', in_approval: 'En aprobación', confirmed: 'Confirmado', completed: 'Completado', cancelled: 'Cancelado' } },
      submitted_by: { label: 'Enviado por' },
      approved_amount: { label: 'Importe Aprobado', help: 'El precio total que aprobó la última aprobación del pedido. De vuelta en Borrador, el pedido se confirma de nuevo sin aprobación mientras su precio total no sea mayor.' },
      approval_reason: { label: 'Motivo de aprobación', help: 'Por qué el pedido necesita aprobación. Se escribe al enviarlo.', options: { no_contract: 'Sin contrato', discount_over: 'Descuento superior al 30%', discount_unknown: 'Sin precio estándar, no se puede valorar el descuento', large_amount: 'Más de 500.000', over_quota: 'Supera el cupo del acuerdo marco', no_ceiling: 'Acuerdo marco sin total acordado' } },
      approval_amount: { label: 'Importe de aprobación', help: 'El importe sobre el que decide la aprobación: el precio total o, por encima del cupo de un acuerdo marco, el total de los pedidos del acuerdo con este. Se escribe al enviar el pedido.' },
      fulfillment_status: { label: 'Estado de Envío', options: { not_shipped: 'No Enviado', partially_shipped: 'Enviado Parcialmente', shipped: 'Enviado' } },
      seller_company: { label: 'Empresa vendedora', help: 'La empresa que vende y figura como vendedora. Se rellena con la empresa a la que pertenece este registro o con la vendedora del documento del que procede. No cambia quién puede ver o editar el registro.' },
    },
    _views: {
      all_sales_orders: { label: 'Todos los Pedidos' },
      order_board: { label: 'Tablero de Pedidos' },
      orders_to_ship: { label: 'Por Enviar' },
      seller_not_owning_company: { label: 'La vendedora no es la empresa propietaria' },
    },
    _sections: {
      basic: { label: 'Información del Pedido' },
      pricing: { label: 'Precios' },
      delivery: { label: 'Envío' },
      address: { label: 'Direcciones' },
      system: { label: 'Sistema' },
    },
  },
  // The order and its lines (REQ-0010, hotcrm#2555).
  crm_sales_order_line: {
    _validations: {
      unit_price_positive: { message: 'El precio de venta no puede ser negativo' },
      product_or_title: { message: 'Elija un producto o escriba un Título del producto' },
    },
    label: 'Línea de Pedido',
    pluralLabel: 'Líneas de Pedido',
    description: 'Una línea de un pedido',
    fields: {
      crm_sales_order: { label: 'Pedido' },
      crm_product: { label: 'Producto' },
      product_title: { label: 'Título del producto', help: 'Lo que vende esta línea. Se rellena con el producto elegido; escríbalo si no hay producto.' },
      description: { label: 'Descripción' },
      quantity: { label: 'Cantidad' },
      list_price: { label: 'Precio de Lista', help: 'El precio de lista del producto cuando se puso en esta línea.' },
      unit_price: { label: 'Precio de Venta' },
      discount: { label: 'Descuento (%)' },
      total_price: { label: 'Total', help: 'Cantidad × precio de venta, menos el descuento de la línea. Se calcula al guardar la línea.' },
      line_number: { label: 'Nº de Línea' },
      order_status: { label: 'Estado del Pedido' },
    },
    _views: {
      all_sales_order_lines: { label: 'Todas las Líneas de Pedido' },
    },
    _sections: {
      basic: { label: 'Línea' },
      pricing: { label: 'Precios' },
    },
  },
};

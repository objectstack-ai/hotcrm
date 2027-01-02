// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { TranslationData } from '@objectstack/spec/system';
import { OWNER_FILL_LIMIT } from '../flows/billing-owner-fill.flow';
import { sellerCompanyRefusals } from '../../sales/translations/es-ES/seller-company';

/**
 * Español (es-ES) — the Order to Cash module's own translations: every row whose
 * target this package registers. Why they live here and not in the app
 * package's pack: `./index.ts`.
 */
export const esES: TranslationData = {
  // This package's name and description on Setup's package list (`packages.MANIFEST_ID`).
  packages: {
    'app.objectstack.hotcrm.o2c': {
      name: 'HotCRM Del pedido al cobro',
      description: 'Módulo del pedido al cobro de HotCRM: el plan de cobro, las facturas y el estado de los cobros de un contrato.',
    },
  },
  hooks: {
    // Voiding a paper invoice (hotcrm#3141): when it is registered, and a voided invoice stays voided.
    invoice_void_guard: {
      refusals: {
        FORBIDDEN: {
          message: 'Esta factura está anulada. Solo un administrador puede cambiar su estado.',
          reasons: {
            controller_only: { message: 'En el mes siguiente al de emisión, solo Control financiero registra una anulación.' },
          },
        },
        VALIDATION_FAILED: {
          message: 'La anulación de una factura en papel se registra en su mes de emisión, o por Control financiero en el mes siguiente. Esta ya no se puede anular: solicite una rectificación en rojo.',
          reasons: {
            late_details: { message: 'Para registrar una anulación en el mes siguiente al de emisión, introduzca el Motivo del registro tardío y marque Anulada ante Hacienda en el mes de emisión.' },
          },
        },
      },
    },
    // Red reversal (hotcrm#3059): the invoice's status guard and the request's insert rule.
    invoice_red_reversal_guard: {
      refusals: {
        FORBIDDEN: {
          message: 'Una factura se rectifica en rojo con Solicitar rectificación en rojo, que pasa por aprobación; su estado sigue a la solicitud.',
          reasons: {
            register_reversal: { message: 'Finanzas registra la rectificación en rojo con Registrar rectificación en rojo, una vez aprobada su solicitud.' },
            in_progress: { message: 'Esta factura tiene una rectificación en rojo en curso. No se puede anular ni devolver hasta que se decida su solicitud.' },
            reversed: { message: 'Esta factura está rectificada en rojo. Su estado ya no cambia.' },
          },
        },
      },
    },
    invoice_reversal_open: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'Solo una factura emitida se puede rectificar en rojo. Una factura anulada no.',
          reasons: {
            in_progress: { message: 'Esta factura ya tiene una rectificación en rojo en curso. Espere su aprobación, o a que finanzas la registre.' },
            reversed: { message: 'Esta factura ya está rectificada en rojo.' },
          },
        },
      },
    },
    // Registering invoices against a request (hotcrm#3057).
    invoice_request_register: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'Una factura solo se registra contra una solicitud de factura Por facturar o Facturada en parte.',
          reasons: {
            over_request: {
              message: 'El Total (IVA incl.) de esta factura ({{amount}}) supera lo que su solicitud de factura aún no ha registrado ({{unregistered}}). Redúzcalo como máximo a eso.',
            },
          },
        },
      },
    },
    invoice_line_cap: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'Las líneas de esta factura superarían lo que su solicitud de factura aún no ha registrado. Reduzca la línea.',
          reasons: {
            over_request: {
              message: 'Las líneas de esta factura sumarían {{amount}}, más de lo que su solicitud de factura aún no ha registrado ({{unregistered}}). Reduzca la línea como máximo a eso.',
            },
          },
        },
      },
    },
    // Which company may be named as the seller (hotcrm#3066).
    invoice_request_seller_company: sellerCompanyRefusals,
    invoice_seller_company: sellerCompanyRefusals,
    // The invoice request's refusals (hotcrm#3054); the row stamp's are the invoice's own sentences.
    invoice_request_row_stamp: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'Este contrato pertenece a otra cuenta. Elija un contrato de esta cuenta, o deje la cuenta vacía para que la rellene el contrato.',
          reasons: {
            named: { message: '{{contract}} pertenece a otra cuenta. Elija un contrato de esta cuenta, o deje la cuenta vacía para que la rellene el contrato.' },
          order_named: { message: '{{order}} pertenece a otra cuenta. Elija un pedido de esta cuenta, o deje la cuenta vacía para que la rellene el pedido.' },
          order_contract: { message: '{{order}} está bajo otro contrato. Deje el contrato vacío para que lo rellene el pedido, o elija el contrato del propio pedido.' },
          apart: { message: '{{order}} y {{contract}} pertenecen a cuentas distintas. Elija un pedido y un contrato de la misma cuenta.' },
          order_outside: { message: '{{order}} no está bajo {{contract}}. Ponga primero el pedido bajo este contrato y su plan de pagos y sus pagos lo seguirán; o deje el contrato vacío.' },
          },
        },
      },
    },
    invoice_request_billing: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'Estos datos de facturación pertenecen a otra cuenta. Elija datos de facturación de la cuenta de esta solicitud.',
          reasons: {
            billing_info_disabled: {
              message: 'Estos datos de facturación están desactivados. Elija datos de facturación activos de la cuenta de esta solicitud.',
            },
          },
        },
      },
    },
    invoice_request_status_guard: {
      refusals: {
        FORBIDDEN: {
          message: 'Solo quien solicitó esta factura, o el propietario de la solicitud, puede enviarla, retirarla o cancelarla.',
          reasons: {
            approval_decides: {
              message: 'Una solicitud de factura la aprueban o rechazan sus aprobadores, desde su bandeja de entrada, una vez enviada.',
            },
            invoices_derive: {
              message: 'Facturada en parte se deriva de las facturas registradas contra la solicitud; no se establece a mano.',
            },
            finance_cancels: {
              message: 'Una solicitud Por facturar la cancela finanzas (Cuentas por cobrar o Controller financiero), con un motivo.',
            },
            finance_completes: {
              message: 'Solo finanzas (Cuentas por cobrar o Controller financiero) completa la facturación de una solicitud.',
            },
          },
        },
        VALIDATION_FAILED: {
          message: 'Añada al menos una línea antes de enviar esta solicitud de factura.',
        },
      },
    },
    invoice_request_quota: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'El Total (IVA incl.) de esta solicitud supera lo disponible para solicitar. Reduzca sus líneas a lo disponible como máximo.',
          reasons: {
            over_order: {
              message: 'El Total (IVA incl.) de esta solicitud ({{amount}}) supera lo disponible para solicitar en su pedido ({{available}}: el Pendiente de facturar del pedido menos lo que retienen sus otras solicitudes de factura). Reduzca sus líneas a esa cantidad como máximo.',
            },
            over_contract: {
              message: 'El Total (IVA incl.) de esta solicitud ({{amount}}) supera lo disponible para solicitar en su contrato ({{available}}: el Pendiente de facturar del contrato menos lo que retienen sus otras solicitudes de factura). Reduzca sus líneas a esa cantidad como máximo.',
            },
            order_not_confirmed: {
              message: 'El pedido aún no está confirmado, así que la solicitud de factura no se puede enviar. Confirme primero el pedido.',
            },
            order_cancelled: {
              message: 'El pedido está cancelado, así que la solicitud de factura no se puede enviar.',
            },
            contract_not_active: {
              message: 'El contrato aún no está activo, así que la solicitud de factura no se puede enviar.',
            },
          },
        },
      },
    },
    invoice_request_account_approval: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'Esta cuenta aún no ha superado la aprobación de cuenta, así que no se puede solicitar una factura para ella. Pida al aprobador que la decida en la bandeja de aprobaciones e inténtelo de nuevo.',
          reasons: {
            account_rejected: {
              message: 'La aprobación de esta cuenta fue rechazada. Corrija los datos de la cuenta y vuelva a enviarla a aprobación.',
            },
          },
        },
      },
    },
    invoice_request_line_lock: {
      refusals: {
        RECORD_LOCKED: {
          message: 'La solicitud de factura {{request}} está En aprobación, así que sus líneas están bloqueadas. Retírela para cambiarlas.',
          reasons: {
            frozen: {
              message: 'La solicitud de factura {{request}} está aprobada o cerrada, así que sus líneas son definitivas.',
            },
          },
        },
      },
    },
    payment_plan_step_stamp: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'Esta factura pertenece a otra cuenta. Elija una factura de la cuenta de este cobro.',
          reasons: {
            named: { message: '{{invoice}} pertenece a otra cuenta. Elija una factura de la cuenta de este cobro.' },
            milestone_named: { message: '{{milestone}} pertenece a otra cuenta. Elija un plan de cobro de la cuenta de este cobro.' },
            invoice_milestone: { message: '{{invoice}} cuenta para {{milestone}}, un plan de cobro de otra cuenta. Corrija el plan de cobro de la factura o elija otra factura.' },
          },
        },
      },
    },
    billing_milestone_row_stamp: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'Este contrato pertenece a otra cuenta. Elija un contrato de esta cuenta, o deje la cuenta vacía para que la rellene el contrato.',
          reasons: {
            named: { message: '{{contract}} pertenece a otra cuenta. Elija un contrato de esta cuenta, o deje la cuenta vacía para que la rellene el contrato.' },
          order_named: { message: '{{order}} pertenece a otra cuenta. Elija un pedido de esta cuenta, o deje la cuenta vacía para que la rellene el pedido.' },
          order_contract: { message: '{{order}} está bajo otro contrato. Deje el contrato vacío para que lo rellene el pedido, o elija el contrato del propio pedido.' },
          apart: { message: '{{order}} y {{contract}} pertenecen a cuentas distintas. Elija un pedido y un contrato de la misma cuenta.' },
          order_outside: { message: '{{order}} no está bajo {{contract}}. Ponga primero el pedido bajo este contrato y su plan de pagos y sus pagos lo seguirán; o deje el contrato vacío.' },
          },
        },
      },
    },
    invoice_row_stamp: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'Este contrato pertenece a otra cuenta. Elija un contrato de esta cuenta, o deje la cuenta vacía para que la rellene el contrato.',
          reasons: {
            named: { message: '{{contract}} pertenece a otra cuenta. Elija un contrato de esta cuenta, o deje la cuenta vacía para que la rellene el contrato.' },
          order_named: { message: '{{order}} pertenece a otra cuenta. Elija un pedido de esta cuenta, o deje la cuenta vacía para que la rellene el pedido.' },
          order_contract: { message: '{{order}} está bajo otro contrato. Deje el contrato vacío para que lo rellene el pedido, o elija el contrato del propio pedido.' },
          apart: { message: '{{order}} y {{contract}} pertenecen a cuentas distintas. Elija un pedido y un contrato de la misma cuenta.' },
          order_outside: { message: '{{order}} no está bajo {{contract}}. Ponga primero el pedido bajo este contrato y su plan de pagos y sus pagos lo seguirán; o deje el contrato vacío.' },
          },
        },
      },
    },
    invoice_number_unique: {
      refusals: {
        DUPLICATE_VALUE: { message: 'La factura {{ number }} ya está emitida a {{ account }}. Abra esa factura, o anúlela antes de volver a emitir su número.' },
      },
    },
    invoice_number_unique_unseen: {
      refusals: {
        DUPLICATE_VALUE: { message: 'El número de factura {{ number }} ya figura en una factura de este cliente que usted no puede abrir. Compruebe el número o consulte a un administrador.' },
      },
    },
    invoice_named_source_open: {
      refusals: {
        VALIDATION_FAILED: { message: 'Este registro indica una solicitud de factura, un pedido, un contrato o una cuenta que no existe o que usted no puede abrir. Elija uno que pueda abrir.' },
      },
    },
    invoice_request_named_source_open: {
      refusals: {
        VALIDATION_FAILED: { message: 'Este registro indica una solicitud de factura, un pedido, un contrato o una cuenta que no existe o que usted no puede abrir. Elija uno que pueda abrir.' },
      },
    },
    invoice_source_unseen: {
      refusals: {
        VALIDATION_FAILED: { message: 'Este registro cuenta para una factura o un plan de cobro de su cuenta actual que usted no puede abrir, por lo que no se puede pasar a otra cuenta. Consulte a un administrador.' },
      },
    },
    payment_source_unseen: {
      refusals: {
        VALIDATION_FAILED: { message: 'Este registro cuenta para una factura o un plan de cobro de su cuenta actual que usted no puede abrir, por lo que no se puede pasar a otra cuenta. Consulte a un administrador.' },
      },
    },
    invoice_plan_step_guard: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'Este plan de cobro pertenece a otra cuenta. Elija un plan de cobro de la cuenta de esta factura.',
          reasons: {
            milestone_named: { message: '{{milestone}} pertenece a otra cuenta. Elija un plan de cobro de la cuenta de esta factura.' },
          },
        },
      },
    },
    payment_row_stamp: {
      refusals: {
        VALIDATION_FAILED: {
          message: 'Este contrato pertenece a otra cuenta. Elija un contrato de esta cuenta, o deje la cuenta vacía para que la rellene el contrato.',
          reasons: {
            named: { message: '{{contract}} pertenece a otra cuenta. Elija un contrato de esta cuenta, o deje la cuenta vacía para que la rellene el contrato.' },
          order_named: { message: '{{order}} pertenece a otra cuenta. Elija un pedido de esta cuenta, o deje la cuenta vacía para que la rellene el pedido.' },
          order_contract: { message: '{{order}} está bajo otro contrato. Deje el contrato vacío para que lo rellene el pedido, o elija el contrato del propio pedido.' },
          apart: { message: '{{order}} y {{contract}} pertenecen a cuentas distintas. Elija un pedido y un contrato de la misma cuenta.' },
          order_outside: { message: '{{order}} no está bajo {{contract}}. Ponga primero el pedido bajo este contrato y su plan de pagos y sus pagos lo seguirán; o deje el contrato vacío.' },
          },
        },
      },
    },
  },
  objects: {
    crm_billing_milestone: {
      // Record Payment on a payment plan step (hotcrm#2947).
      _actions: {
        record_payment: { label: 'Registrar cobro' },
        // Request Invoice on a payment plan step (hotcrm#3056).
        request_invoice: {
          label: 'Solicitar factura',
          description: 'Crea un borrador de solicitud de factura por el importe planificado de este paso, con su cliente, pedido y contrato, al tipo de IVA que indiques.',
          submitText: 'Solicitar factura',
          successMessage: 'Solicitud de factura {{ result.output.requestNumber }} creada como borrador. Revísala y envíala.',
          params: {
            taxRate: {
              label: 'Tipo impositivo / tasa de recaudación',
              helpText: 'El tipo de IVA de la línea de factura, por ejemplo 13, 9, 6 o 3. Puedes cambiarlo en la solicitud.',
            },
          },
        },
      },
      label: 'Plan de cobro',
      pluralLabel: 'Planes de cobro',
      description: 'Un paso del plan de cobro de una cuenta, previsto desde un pedido o un contrato: qué se debe, cuándo y cuánto se ha cobrado',
      _validations: {
        billing_milestone_source: { message: 'Elija el pedido o el contrato al que pertenece este hito.' },
      },
      fields: {
        owner_id: {
          label: 'Propietario',
        },
        name: {
          label: 'Hito',
          help: 'El paso tal como lo nombra el contrato: «Anticipo 30 %», «Puesta en marcha», «Año 2».',
        },
        crm_sales_order: {
          label: 'Pedido',
        },
        crm_contract: {
          label: 'Contrato',
        },
        crm_account: {
          label: 'Cuenta',
        },
        planned_amount: {
          label: 'Importe previsto',
        },
        planned_date: {
          label: 'Fecha prevista',
        },
        accepted_date: {
          label: 'Fecha de aceptación',
          help: 'Para un paso que se cobra a la aceptación: el día en que el cliente lo dio por aceptado.',
        },
        origin: {
          label: 'Creado desde',
          help: 'Cómo se creó el paso: a mano, al confirmarse su pedido o por una facturación del trabajo entregado.',
          options: {
            manual: 'A mano',
            order_confirmation: 'Confirmación del pedido',
            billing: 'Facturación',
          },
        },
        received_amount: {
          label: 'Cobrado',
        },
        open_amount: {
          label: 'Pendiente',
        },
        description: {
          label: 'Notas',
        },
      },
      _views: {
        all_billing_milestones: {
          label: 'Todos los planes de cobro',
        },
        planned_this_month: {
          label: 'Previsto este mes',
        },
        overdue_billing_milestones: {
          label: 'Planes de cobro vencidos',
        },
      },
      _sections: {
        basic: {
          label: 'Plan de cobro',
        },
        plan: {
          label: 'Plan',
        },
        figures: {
          label: 'Cobro',
        },
      },
    },
    crm_invoice: {
      label: 'Factura',
      pluralLabel: 'Facturas',
      description: 'Una factura que finanzas emitió a una cuenta, sobre su pedido o contrato',
      _validations: {
        seller_is_company: { message: 'La empresa vendedora debe ser una unidad de negocio de tipo Empresa.' },
        seller_is_company_check: { message: 'La empresa vendedora debe ser una unidad de negocio de tipo Empresa.' },
        invoice_due_not_before_issue: { message: 'La fecha de vencimiento ({{ record.due_date | date:iso }}) es anterior a la fecha de emisión ({{ record.issue_date | date:iso }}). Introduzca una fecha de vencimiento igual o posterior a la de emisión.' },
        invoice_e_invoice_not_voided: { message: 'Una factura electrónica totalmente digital no se puede anular. Solicite una rectificación en rojo.' },
        invoice_paper_void_in_issue_month: { message: 'Una factura en papel solo se puede anular en el mes en que se emitió ({{ record.issue_date | date:iso }}). Pasado ese mes, solicite una rectificación en rojo.' },
        invoice_paper_void_copies_recovered: { message: 'Marque Todas las copias recuperadas para anular una factura en papel: todas las copias deben haberse recuperado del cliente.' },
        invoice_paper_void_date_window: { message: 'La fecha de anulación ({{ record.void_date | date:iso }}) debe ser igual o posterior a la fecha de emisión ({{ record.issue_date | date:iso }}) y no posterior a hoy.' },
        invoice_red_reversal_confirmed: { message: 'La factura en rojo se emite solo cuando el formulario de confirmación no necesita confirmación o está confirmado. Espere a que la otra parte lo confirme, o inicie uno nuevo si caducó.' },
      },
      fields: {
        crm_invoice_request: {
          label: 'Solicitud de factura',
        },
        tax_amount: {
          label: 'Cuota total de IVA',
          help: 'El impuesto de las líneas de la factura, sumado.',
        },
        amount_excl_tax: {
          label: 'Base imponible total',
          help: 'Total (IVA incl.) menos la cuota total de IVA. Vacío en una factura sin líneas.',
        },
        lines_amount: {
          label: 'Importe de las líneas',
        },
        invoice_number: {
          label: 'Número de factura',
          help: 'El número de la factura, tal como la emitió finanzas.',
        },
        crm_sales_order: {
          label: 'Pedido',
        },
        crm_contract: {
          label: 'Contrato',
        },
        crm_billing_milestone: {
          label: 'Plan de cobro',
        },
        crm_account: {
          label: 'Cuenta',
        },
        invoice_type: {
          label: 'Tipo de factura',
          options: {
            vat_special: 'Factura especial de IVA',
            vat_ordinary: 'Factura ordinaria de IVA',
          },
        },
        invoice_medium: {
          label: 'Soporte de factura',
          help: 'Una factura electrónica totalmente digital no se puede anular, solo rectificar en rojo. Una factura sin soporte cuenta como en papel.',
          options: {
            e_invoice: 'Factura electrónica totalmente digital',
            paper: 'Papel',
          },
        },
        invoice_kind: {
          label: 'Nombre de la factura',
          help: 'El nombre oficial del tipo y el soporte juntos; se rellena al guardar.',
          options: {
            e_vat_special: 'Factura electrónica (factura especial de IVA)',
            e_vat_ordinary: 'Factura electrónica (factura ordinaria)',
            paper_vat_special: 'Factura especial de IVA (papel)',
            paper_vat_ordinary: 'Factura ordinaria de IVA (papel)',
          },
        },
        issue_date: {
          label: 'Fecha de emisión',
        },
        due_date: {
          label: 'Fecha de vencimiento',
          help: 'Si se deja vacía, es la fecha de emisión más los términos de pago del contrato, o si no los del pedido. Sin ninguno de los dos, escríbala.',
        },
        status: {
          label: 'Estado',
          options: {
            issued: 'Emitida',
            cancelled: 'Anulada',
            red_reversal_in_progress: 'Rectificación en rojo en curso',
            red_reversed: 'Rectificada en rojo',
          },
        },
        amount: {
          label: 'Total (IVA incl.)',
          help: 'Tal como se emitió, impuestos incluidos.',
        },
        paid_amount: {
          label: 'Pagado',
        },
        open_amount: {
          label: 'Pendiente',
        },
        overpaid_amount: {
          label: 'Pagado de más',
          help: 'Lo pagado por encima del importe. La factura cuenta como pagada por completo; el exceso no se aplica a otras facturas.',
        },
        void_reason: {
          label: 'Motivo de anulación',
          help: 'Obligatorio para anular una factura en papel.',
        },
        void_date: {
          label: 'Fecha de anulación',
          help: 'En el mes en que se emitió la factura. Pasado ese mes, una factura en papel solo se rectifica en rojo.',
        },
        copies_recovered: {
          label: 'Todas las copias recuperadas',
          help: 'Todas las copias de la factura en papel se han recuperado del cliente. Obligatorio para anular una factura en papel.',
        },
        void_late_reason: {
          label: 'Motivo del registro tardío',
          help: 'Solo para una anulación registrada en el mes siguiente al de emisión, por Control financiero: por qué se registra tarde.',
        },
        void_tax_confirmed: {
          label: 'Anulada ante Hacienda en el mes de emisión',
          help: 'Solo para una anulación registrada en el mes siguiente al de emisión: la factura ya se anuló en el sistema tributario en su mes de emisión.',
        },
        red_invoice_number: {
          label: 'Número de la factura en rojo',
          help: 'El número de la factura en rojo emitida en la plataforma tributaria.',
        },
        red_issue_date: {
          label: 'Fecha de rectificación',
          help: 'El día en que se emitió la factura en rojo.',
        },
        red_confirmation_number: {
          label: 'Número del formulario de confirmación',
          help: 'El número del formulario de confirmación de la factura en rojo rellenado en la plataforma tributaria.',
        },
        red_initiator: {
          label: 'Formulario iniciado por',
          options: {
            seller: 'Nosotros (vendedor)',
            buyer: 'Comprador',
          },
        },
        red_confirmation_started_at: {
          label: 'Formulario iniciado el',
          help: 'Cuándo se inició el formulario de confirmación en la plataforma tributaria. Un formulario que la otra parte no confirma en 72 horas se anula allí, y se inicia uno nuevo.',
        },
        red_confirmation_status: {
          label: 'Estado de confirmación',
          help: 'No necesaria cuando el comprador no ha confirmado el uso de la factura ni la ha contabilizado; en otro caso, la otra parte la confirma. Un formulario sin confirmar se anula a las 72 horas, y se inicia uno nuevo.',
          options: {
            not_needed: 'No necesaria',
            awaiting: 'Pendiente de la otra parte',
            confirmed: 'Confirmada',
            expired: 'Caducada, anulada',
          },
        },
        invoice_file: {
          label: 'Archivo de factura',
        },
        source: {
          label: 'Origen',
          help: 'La importación cubre una hoja de cálculo, la exportación de un programa contable y un ERP que escribe con la misma clave.',
          options: {
            manual: 'Entrada manual',
            import: 'Importación',
          },
        },
        erp_ref: {
          label: 'Referencia ERP',
          help: 'La clave de la factura en el sistema de finanzas. Importar una fila de la misma empresa con la misma referencia actualiza esta factura.',
        },
        synced_at: {
          label: 'Sincronizado el',
        },
        owner_id: {
          label: 'Propietario',
        },
        seller_company: { label: 'Empresa vendedora', help: 'La empresa que vende y figura como vendedora. Se rellena con la empresa a la que pertenece este registro o con la vendedora del documento del que procede. No cambia quién puede ver o editar el registro.' },
      },
      // Red reversal on the invoice (hotcrm#3059).
      _actions: {
        void_invoice: {
          label: 'Anular',
          description: 'Anule esta factura en papel cuando todas las copias se hayan recuperado del cliente. En el mes siguiente al de emisión, solo Control financiero registra una anulación, con el motivo del retraso.',
          submitText: 'Anular',
          successMessage: 'Factura {{ record.invoice_number }} anulada. Deja de contar como facturada.',
        },
        request_red_reversal: {
          label: 'Solicitar rectificación en rojo',
          description: 'Pida rectificar en rojo esta factura completa. La solicitud pasa por la misma aprobación que una solicitud de factura.',
          submitText: 'Solicitar rectificación en rojo',
          successMessage: 'Solicitud de rectificación en rojo {{ result.output.reversalNumber }} enviada a aprobación. La factura tiene una rectificación en rojo en curso.',
        },
        register_red_reversal: {
          label: 'Registrar rectificación en rojo',
          description: 'Registre la factura en rojo emitida en la plataforma tributaria para esta factura. La factura queda rectificada en rojo y deja de contar como facturada.',
          submitText: 'Registrar',
          successMessage: 'Rectificación en rojo de la factura {{ record.invoice_number }} registrada. La factura deja de contar como facturada.',
          refusals: {
            FORBIDDEN: {
              message: 'Solo finanzas (Cuentas por cobrar o Control financiero) registra una rectificación en rojo.',
            },
            RECORD_NOT_FOUND: {
              message: 'Esta factura ya no existe.',
            },
            VALIDATION_FAILED: {
              message: 'No se registró ninguna rectificación en rojo.',
              reasons: {
                not_in_progress: {
                  message: 'Una rectificación en rojo se registra solo en una factura con la rectificación en rojo en curso.',
                },
                not_approved: {
                  message: 'La solicitud de rectificación en rojo de esta factura aún no está aprobada. Regístrela cuando lo esté.',
                },
                details: {
                  message: 'Introduzca el número y la fecha de la factura en rojo, el número del formulario de confirmación, quién lo inició y su estado de confirmación.',
                },
              },
            },
          },
        },
      },
      _views: {
        all_invoices: {
          label: 'Todas las facturas',
        },
        seller_not_owning_company: { label: 'La vendedora no es la empresa propietaria' },
      },
      _sections: {
        red_reversal: {
          label: 'Rectificación en rojo',
        },
        lines: {
          label: 'Líneas',
        },
        basic: {
          label: 'Factura',
        },
        void: {
          label: 'Anulación',
        },
        source: {
          label: 'Origen',
        },
      },
    },
    // The account's billing info (hotcrm#3052).
    crm_billing_info: {
      label: 'Datos de facturación',
      pluralLabel: 'Datos de facturación',
      description: 'Los datos con los que se emite una factura a una cuenta: razón social, identificación fiscal, banco y adónde se envía',
      fields: {
        invoice_title: {
          label: 'Nombre del comprador',
          help: 'El nombre del comprador tal como figura en la factura.',
        },
        crm_account: {
          label: 'Cuenta',
        },
        tax_id: {
          label: 'NIF del comprador',
          help: 'El código unificado de crédito social o número de identificación fiscal del comprador.',
        },
        billing_address: {
          label: 'Dirección del comprador',
        },
        billing_phone: {
          label: 'Teléfono del comprador',
        },
        bank_name: {
          label: 'Banco del comprador',
        },
        bank_account: {
          label: 'Cuenta bancaria del comprador',
        },
        default_invoice_type: {
          label: 'Tipo de factura predeterminado',
          options: {
            vat_special: 'Factura especial de IVA',
            vat_ordinary: 'Factura ordinaria de IVA',
          },
        },
        default_invoice_medium: {
          label: 'Soporte de factura predeterminado',
          options: {
            e_invoice: 'Factura electrónica totalmente digital',
            paper: 'Papel',
          },
        },
        recipient_name: {
          label: 'Destinatario',
        },
        recipient_mobile: {
          label: 'Móvil del destinatario',
        },
        mailing_address: {
          label: 'Dirección postal',
          help: 'Adónde se envía una factura en papel.',
        },
        receiving_email: {
          label: 'Correo del destinatario',
          help: 'Adónde se envía una factura electrónica.',
        },
        is_default: {
          label: 'Predeterminado',
          help: 'Los datos de facturación predeterminados de la cuenta. Marcar uno desmarca los demás; unos datos desactivados nunca son los predeterminados.',
        },
        disabled: {
          label: 'Desactivado',
          help: 'Se conserva como registro y no se ofrece al solicitar una factura.',
        },
        owner_id: {
          label: 'Propietario',
        },
      },
      _views: {
        all_billing_info: {
          label: 'Todos los datos de facturación',
        },
      },
      _sections: {
        buyer: {
          label: 'Comprador',
        },
        recipient: {
          label: 'Destinatario',
        },
        status: {
          label: 'Estado',
        },
      },
    },
    crm_payment: {
      label: 'Cobro',
      pluralLabel: 'Cobros',
      description: 'Dinero que pagó una cuenta: contra un plan de cobro, un pedido, un contrato o ninguno todavía',
      _validations: {
        payment_amount_above_zero: { message: 'El importe de un pago debe ser mayor que 0.' },
      },
      fields: {
        owner_id: {
          label: 'Propietario',
        },
        payment_number: {
          label: 'Número de cobro',
        },
        crm_sales_order: {
          label: 'Pedido',
        },
        crm_contract: {
          label: 'Contrato',
        },
        crm_invoice: {
          label: 'Factura',
        },
        crm_billing_milestone: {
          label: 'Plan de cobro',
        },
        crm_account: {
          label: 'Cuenta',
        },
        payment_date: {
          label: 'Fecha de cobro',
        },
        amount: {
          label: 'Importe',
        },
        method: {
          label: 'Método',
          options: {
            bank_transfer: 'Transferencia bancaria',
            other: 'Otro',
          },
        },
        source: {
          label: 'Origen',
          options: {
            manual: 'Entrada manual',
            import: 'Importación',
          },
        },
        erp_ref: {
          label: 'Referencia ERP',
          help: 'La clave del cobro en el sistema de finanzas. Importar una fila de la misma empresa con la misma referencia actualiza este cobro.',
        },
        synced_at: {
          label: 'Sincronizado el',
        },
      },
      _views: {
        all_payments: {
          label: 'Todos los cobros',
        },
      },
      _sections: {
        basic: {
          label: 'Cobro',
        },
        source: {
          label: 'Origen',
        },
      },
    },
    // The order's figures, added by this package through `objectExtensions`
    // (hotcrm#2560).
    // The invoice request and its lines (hotcrm#3054).
    crm_invoice_request: {
      label: 'Solicitud de factura',
      pluralLabel: 'Solicitudes de factura',
      description: 'Ventas pide a finanzas que emita una factura de un pedido o un contrato, con sus líneas y los datos de facturación',
      fields: {
        request_number: {
          label: 'Número de solicitud',
        },
        crm_account: {
          label: 'Cuenta',
        },
        crm_sales_order: {
          label: 'Pedido',
        },
        crm_contract: {
          label: 'Contrato',
        },
        total_amount: {
          label: 'Total (IVA incl.)',
          help: 'La suma del total (IVA incl.) de las líneas.',
        },
        total_amount_excl_tax: {
          label: 'Base imponible total',
          help: 'Total (IVA incl.) menos la cuota total de IVA: la base imponible de las líneas, sumada.',
        },
        total_tax: {
          label: 'Cuota total de IVA',
          help: 'El impuesto de las líneas, cada uno redondeado al céntimo, sumado.',
        },
        unregistered_amount: {
          label: 'Sin registrar',
          help: 'La parte del Importe aún no registrada como facturas. Mientras la solicitud está En aprobación, Por facturar o Facturada en parte, cuenta en lo Solicitado del pedido y del contrato.',
        },
        invoice_remarks: {
          label: 'Observaciones de la factura',
          help: 'Lo que se imprime en la casilla de observaciones de la factura.',
        },
        registered_amount: {
          label: 'Importe de facturas registradas',
          help: 'Las facturas registradas contra esta solicitud, sumadas: las emitidas y las rectificadas en rojo, que se solicitan de nuevo con una nueva solicitud. Una factura anulada no cuenta.',
        },
        senior_approver: {
          label: 'Aprobador superior',
          help: 'El responsable del responsable del solicitante, en una solicitud enviada antes de que la aprobación pasara a dos niveles. Vacío en todas las posteriores.',
        },
        notes: {
          label: 'Notas de la solicitud',
          help: 'Lo que finanzas debe saber al emitir la factura.',
        },
        status: {
          label: 'Estado',
          options: {
            draft: 'Borrador',
            in_approval: 'En aprobación',
            to_invoice: 'Por facturar',
            partly_invoiced: 'Facturada en parte',
            invoiced: 'Facturada',
            rejected: 'Rechazada',
            withdrawn: 'Retirada',
            cancelled: 'Cancelada',
          },
        },
        requested_by: {
          label: 'Solicitado por',
        },
        approver: {
          label: 'Aprobador actual',
          help: 'Quién decide ahora esta solicitud: el responsable del solicitante. Vacío mientras decide Cuentas por cobrar.',
        },
        available_to_request: {
          label: 'Disponible para solicitar',
          help: 'Lo que el pedido (o, sin pedido, el contrato) tiene disponible para esta solicitud: su Pendiente de facturar menos lo que retienen sus otras solicitudes, nunca por debajo de 0.',
        },
        quota_check: {
          label: 'Control de cupo',
          help: 'Supera lo disponible cuando el Importe es ya mayor que lo Disponible para solicitar: otra solicitud, un pedido reducido o una factura registrada directamente tomó parte de ello. Finanzas decide si rechazarla.',
          options: {
            within: 'Dentro de lo disponible',
            over: 'Supera lo disponible',
          },
        },
        order_check: {
          label: 'Control del pedido',
          help: 'Pedido no confirmado o Pedido cancelado cuando el pedido de la solicitud volvió a Borrador o se canceló después de enviarla. El aprobador decide si rechazarla.',
          options: {
            not_confirmed: 'Pedido no confirmado',
            cancelled: 'Pedido cancelado',
          },
        },
        submitted_at: {
          label: 'Enviada el',
        },
        cancel_reason: {
          label: 'Motivo de cancelación',
          help: 'Obligatorio cuando finanzas cancela una solicitud Por facturar.',
        },
        invoicing_completed_at: {
          label: 'Facturación completada el',
        },
        crm_billing_info: {
          label: 'Datos de facturación',
        },
        billing_reminder: {
          label: 'Aviso sobre los datos de facturación',
          help: 'Qué revisar en estos datos antes de aprobar: primer uso de estos datos de facturación, datos distintos de la última solicitud aprobada, datos de facturación modificados tras el envío, o una factura especial totalmente digital sin dirección, teléfono, banco o cuenta. Solo avisa; nunca bloquea.',
          options: {
            first_use: 'Primer uso',
            differs_from_last: 'Distinto de la última factura',
            changed_after_submit: 'Datos de facturación modificados tras el envío',
            incomplete: 'Datos incompletos',
          },
        },
        billing_differences: {
          label: 'Cambios desde la última factura',
          help: 'Qué datos del comprador difieren de la última solicitud aprobada con estos datos de facturación.',
          options: {
            invoice_title: 'Nombre del comprador',
            tax_id: 'NIF del comprador',
            billing_address: 'Dirección del comprador',
            billing_phone: 'Teléfono del comprador',
            bank_name: 'Banco del comprador',
            bank_account: 'Cuenta bancaria del comprador',
          },
        },
        billing_missing: {
          label: 'Datos que faltan',
          help: 'Los datos del comprador que faltaban al enviar una factura especial totalmente digital. Puede emitirse sin ellos.',
          options: {
            invoice_title: 'Nombre del comprador',
            tax_id: 'NIF del comprador',
            billing_address: 'Dirección del comprador',
            billing_phone: 'Teléfono del comprador',
            bank_name: 'Banco del comprador',
            bank_account: 'Cuenta bancaria del comprador',
          },
        },
        invoice_type: {
          label: 'Tipo de factura',
          options: {
            vat_special: 'Factura especial de IVA',
            vat_ordinary: 'Factura ordinaria de IVA',
          },
        },
        invoice_medium: {
          label: 'Soporte de factura',
          options: {
            e_invoice: 'Factura electrónica totalmente digital',
            paper: 'Papel',
          },
        },
        invoice_title: {
          label: 'Nombre del comprador',
        },
        tax_id: {
          label: 'NIF del comprador',
        },
        billing_address: {
          label: 'Dirección del comprador',
        },
        billing_phone: {
          label: 'Teléfono del comprador',
        },
        bank_name: {
          label: 'Banco del comprador',
        },
        bank_account: {
          label: 'Cuenta bancaria del comprador',
        },
        recipient_name: {
          label: 'Destinatario',
        },
        recipient_mobile: {
          label: 'Móvil del destinatario',
        },
        mailing_address: {
          label: 'Dirección postal',
        },
        receiving_email: {
          label: 'Correo del destinatario',
        },
        owner_id: {
          label: 'Propietario',
        },
        seller_company: { label: 'Empresa vendedora', help: 'La empresa que vende y figura como vendedora. Se rellena con la empresa a la que pertenece este registro o con la vendedora del documento del que procede. No cambia quién puede ver o editar el registro.' },
      },
      _views: {
        all_invoice_requests: {
          label: 'Todas las solicitudes de factura',
        },
        my_invoice_requests: {
          label: 'Mis solicitudes de factura',
        },
        invoice_requests_to_approve: {
          label: 'Pendientes de mi aprobación',
          emptyState: {
            title: 'Nada pendiente de su aprobación aquí',
            message: 'Algunas aprobaciones solo aparecen en su Bandeja de Entrada, en Mi Trabajo. Consúltela también.',
          },
        },
        invoice_requests_to_invoice: {
          label: 'Por facturar',
        },
        seller_not_owning_company: { label: 'La vendedora no es la empresa propietaria' },
      },
      _sections: {
        request: {
          label: 'General',
        },
        buyer: {
          label: 'Comprador',
        },
        invoice: {
          label: 'Factura',
        },
        lines: {
          label: 'Líneas',
        },
        recipient: {
          label: 'Destinatario',
        },
        review: {
          label: 'Aprobación',
        },
      },
      _validations: {
        seller_is_company: { message: 'La empresa vendedora debe ser una unidad de negocio de tipo Empresa.' },
        seller_is_company_check: { message: 'La empresa vendedora debe ser una unidad de negocio de tipo Empresa.' },
        invoice_request_order_or_contract: {
          message: 'Elija el pedido o el contrato para el que se solicita esta factura.',
        },
        invoice_request_status_progression: {
          message: 'Este cambio de estado no está permitido. Una solicitud de factura avanza Borrador → En aprobación → Por facturar → Facturada en parte → Facturada; una solicitud rechazada o retirada se corrige y se envía de nuevo, o se cancela; finanzas puede cancelar una solicitud Por facturar.',
        },
      },
      _actions: {
        submit_invoice_request: {
          label: 'Enviar',
          successMessage: 'Solicitud de factura {{ record.request_number }} enviada a aprobación.',
        },
        cancel_invoice_request: {
          label: 'Cancelar solicitud',
          confirmText: '¿Cancelar esta solicitud de factura? Una solicitud cancelada no se puede reabrir.',
          cancelText: 'Volver',
          successMessage: 'Solicitud de factura {{ record.request_number }} cancelada.',
        },
        finance_cancel_invoice_request: {
          label: 'Cancelar solicitud',
          successMessage: 'Solicitud de factura {{ record.request_number }} cancelada.',
        },
        complete_invoicing: {
          label: 'Facturación completada',
          confirmText: '¿Marcar la facturación como completada? Lo que aún no se ha facturado de esta solicitud se cierra.',
          successMessage: 'La facturación de la solicitud {{ record.request_number }} está completada.',
        },
        // Register Invoice (hotcrm#3057).
        register_invoice: {
          label: 'Registrar factura',
          description: 'Registre la factura emitida para esta solicitud, con sus líneas por tipo impositivo tomadas de la solicitud.',
          submitText: 'Registrar',
          successMessage: 'Se registró una factura contra la solicitud {{ record.request_number }}. Ajuste sus líneas en la factura si lo emitido difiere.',
          refusals: {
            FORBIDDEN: {
              message: 'Solo finanzas (Cuentas por cobrar o Controller financiero) registra facturas.',
            },
            RECORD_NOT_FOUND: {
              message: 'Esta solicitud de factura ya no existe.',
            },
            VALIDATION_FAILED: {
              message: 'No se registró ninguna factura.',
              reasons: {
                not_to_invoice: {
                  message: 'Las facturas solo se registran en una solicitud Por facturar o Facturada en parte.',
                },
                number_and_date: {
                  message: 'Introduzca el número de factura y la fecha de emisión.',
                },
                nothing_left: {
                  message: 'Todos los tipos impositivos de las líneas de esta solicitud ya están registrados. Corrija las líneas de las facturas registradas o marque la facturación como completa.',
                },
              },
            },
          },
        },
        copy_order_lines: {
          label: 'Copiar de las líneas del pedido',
          description: 'Añade una línea por cada línea del pedido, con su artículo, cantidad y precio unitario, al tipo impositivo que indique.',
          submitText: 'Copiar',
          successMessage: 'Las líneas del pedido se copiaron en la solicitud de factura {{ record.request_number }}.',
          params: {
            tax_rate: {
              label: 'Tipo impositivo / tasa de recaudación',
              helpText: 'Se aplica a cada línea copiada; cambie después el tipo de una línea si es distinto.',
            },
          },
          refusals: {
            FORBIDDEN: {
              message: 'Solo quien solicitó esta factura, o el propietario de la solicitud, copia líneas en ella.',
            },
            RECORD_NOT_FOUND: {
              message: 'Esta solicitud de factura ya no existe.',
            },
            VALIDATION_FAILED: {
              message: 'No se copió ninguna línea.',
              reasons: {
                not_open: {
                  message: 'Esta solicitud de factura está enviada, así que sus líneas están bloqueadas. Retírela para cambiarlas.',
                },
                no_order: {
                  message: 'Esta solicitud de factura no indica ningún pedido. Elija primero su pedido o escriba las líneas.',
                },
                no_rate: {
                  message: 'Indique el tipo impositivo, de 0 a 100.',
                },
                no_order_lines: {
                  message: 'El pedido no tiene líneas que copiar.',
                },
              },
            },
          },
        },
      },
    },
    // The red reversal request on an invoice (hotcrm#3059).
    crm_invoice_reversal: {
      label: 'Solicitud de rectificación en rojo',
      pluralLabel: 'Solicitudes de rectificación en rojo',
      description: 'Una solicitud para rectificar en rojo una factura emitida completa, con su motivo, decidida por la misma aprobación que una solicitud de factura',
      _validations: {
        invoice_reversal_status_progression: {
          message: 'Este cambio de estado no está permitido. Una solicitud de rectificación en rojo pasa de En aprobación → Aprobada → Registrada, o se rechaza o se retira en la aprobación; una solicitud rechazada o retirada queda como está, y se hace una nueva en la factura.',
        },
      },
      fields: {
        reversal_number: { label: 'Número de solicitud' },
        crm_invoice: { label: 'Factura' },
        crm_account: { label: 'Cuenta' },
        amount: { label: 'Total (IVA incl.)', help: 'El importe de la factura, impuestos incluidos: la rectificación en rojo la revierte entera.' },
        reason: {
          label: 'Motivo',
          options: {
            wrong_invoice: 'Factura errónea',
            goods_returned: 'Devolución de mercancía',
            service_stopped: 'Servicio interrumpido',
            sales_allowance: 'Descuento sobre ventas',
            other: 'Otro',
          },
        },
        description: { label: 'Descripción', help: 'Qué ocurrió, para los aprobadores y para finanzas. Obligatoria cuando el motivo es Otro.' },
        attachment: { label: 'Adjunto' },
        status: {
          label: 'Estado',
          options: {
            in_approval: 'En aprobación',
            approved: 'Aprobada',
            registered: 'Registrada',
            rejected: 'Rechazada',
            withdrawn: 'Retirada',
          },
        },
        requested_by: { label: 'Solicitado por' },
        approver: { label: 'Aprobador', help: 'Quién decide ahora esta solicitud: el responsable del solicitante. Vacío mientras decide Cuentas por cobrar.' },
        senior_approver: { label: 'Aprobador superior', help: 'El responsable del responsable del solicitante, en una solicitud enviada antes de que la aprobación pasara a dos niveles. Vacío en todas las posteriores.' },
        submitted_at: { label: 'Enviada el' },
        registered_at: { label: 'Registrada el' },
        owner_id: {
          label: 'Propietario',
        },
      },
      _views: {
        all_invoice_reversals: { label: 'Todas las solicitudes de rectificación en rojo' },
        my_invoice_reversals: { label: 'Mis solicitudes de rectificación en rojo' },
        reversals_to_register: { label: 'Rectificaciones en rojo por registrar' },
      },
      _sections: {
        request: { label: 'Solicitud' },
        review: { label: 'Aprobación' },
      },
    },
    // The invoice's lines per tax rate (hotcrm#3057).
    crm_invoice_line: {
      label: 'Línea de factura',
      pluralLabel: 'Líneas de factura',
      description: 'El importe y el impuesto que una factura lleva a un tipo impositivo',
      _validations: {
        tax_differs_from_computed: { message: 'Se guardó. El importe o el tipo de impuesto cambió y el Impuesto se mantuvo, porque se escribió a mano. Compruebe que el Impuesto sigue siendo el de la factura.' },
      },
      fields: {
        crm_invoice: {
          label: 'Factura',
        },
        tax_rate: {
          label: 'Tipo impositivo / tasa de recaudación',
          help: 'El tipo de IVA de esta línea, por ejemplo 13, 9, 6 o 3.',
        },
        line_title: {
          label: 'Línea',
        },
        amount: {
          label: 'Total (IVA incl.)',
          help: 'Lo que la factura lleva a este tipo, impuestos incluidos.',
        },
        amount_excl_tax: {
          label: 'Base imponible',
          help: 'Total (IVA incl.) menos el impuesto.',
        },
        tax: {
          label: 'Impuesto',
          help: 'El impuesto impreso en la factura a este tipo. Si se deja vacío, es Importe ÷ (1 + tipo) × tipo, redondeado al céntimo, y se recalcula cuando cambian el importe o el tipo, salvo que se haya escrito a mano.',
        },
        owner_id: {
          label: 'Propietario',
        },
      },
      _sections: {
        line: {
          label: 'Línea',
        },
      },
    },
    crm_invoice_request_line: {
      label: 'Línea de solicitud de factura',
      pluralLabel: 'Líneas de solicitud de factura',
      description: 'Una línea de una solicitud de factura: artículo, especificación, cantidad, precio unitario y tipo impositivo',
      fields: {
        crm_invoice_request: {
          label: 'Solicitud de factura',
        },
        line_number: {
          label: 'Línea n.º',
        },
        item_name: {
          label: 'Concepto',
          help: 'El nombre impreso en la línea de la factura.',
        },
        specification: {
          label: 'Especificación / modelo',
        },
        unit: {
          label: 'Unidad',
          help: 'La unidad que se imprime en la línea de la factura, por ejemplo juego, unidad o mes.',
        },
        quantity: {
          label: 'Cantidad',
        },
        unit_price: {
          label: 'Precio unitario (IVA incl.)',
        },
        amount_excl_tax: {
          label: 'Base imponible',
          help: 'Total (IVA incl.) menos el impuesto.',
        },
        tax_rate: {
          label: 'Tipo impositivo / tasa de recaudación',
          help: 'El tipo de IVA de esta línea, por ejemplo 13, 9, 6 o 3.',
        },
        amount: {
          label: 'Total (IVA incl.)',
          help: 'Cantidad × precio unitario, redondeado al céntimo. Se calcula al guardar la línea.',
        },
        tax: {
          label: 'Impuesto',
          help: 'Total (IVA incl.) ÷ (1 + tipo) × tipo, redondeado al céntimo. Se calcula al guardar la línea.',
        },
        owner_id: {
          label: 'Propietario',
        },
      },
      _sections: {
        line: {
          label: 'Línea',
        },
      },
    },
    crm_sales_order: {
      // The rules this package adds to the order (hotcrm#2827).
      _validations: {
        reconfirm_total_below_received: { message: 'El Precio Total de este pedido ({{ record.total_price | number:2 }}) es inferior a lo ya cobrado ({{ record.received_amount | number:2 }}). Resuelva primero el cobro en exceso, o fije un total de al menos esa cantidad, y luego confirme.' },
        reconfirm_total_below_invoiced: { message: 'El Precio Total de este pedido ({{ record.total_price | number:2 }}) es inferior a lo ya facturado ({{ record.invoiced_amount | number:2 }}) más lo que retienen sus solicitudes de factura en curso ({{ record.requested_amount | number:2 }}). Anule o corrija primero las facturas o las solicitudes, o fije un total de al menos la suma de ambos, y luego confirme.' },
      },
      fields: {
        planned_amount: {
          label: 'Previsto',
          help: 'El plan de cobro sumado: lo que los hitos esperan cobrar.',
        },
        invoiced_amount: {
          label: 'Facturado',
          help: 'Las facturas emitidas, sumadas, incluidas las que tienen una rectificación en rojo en curso. Una factura anulada o rectificada en rojo no cuenta.',
        },
        received_amount: {
          label: 'Cobrado',
          help: 'Los cobros recibidos, sumados.',
        },
        unpaid_amount: {
          label: 'Pendiente de cobro',
          help: 'El Precio Total menos lo cobrado. Por debajo de 0, se cobró más que el importe: Cobrado en exceso muestra cuánto. Un pedido cancelado marca 0.',
        },
        uninvoiced_amount: {
          label: 'Pendiente de facturar',
          help: 'El Precio Total menos lo facturado (facturas emitidas). Por debajo de 0, se facturó más que el importe: Facturado en exceso muestra cuánto. Un pedido cancelado marca 0.',
        },
        over_received_amount: {
          label: 'Cobrado en exceso',
          help: 'Lo cobrado por encima del importe: se muestra cuando Pendiente de cobro es inferior a 0; vacío en otro caso.',
        },
        over_invoiced_amount: {
          label: 'Facturado en exceso',
          help: 'Lo facturado por encima del importe: se muestra cuando Pendiente de facturar es inferior a 0; vacío en otro caso.',
        },
        requested_amount: {
          label: 'Solicitado',
          help: 'Las solicitudes de factura En aprobación, Por facturar o Facturadas en parte, cada una por la parte aún no registrada como facturas, sumadas.',
        },
        available_to_request: {
          label: 'Disponible para solicitar',
          help: 'Pendiente de facturar menos Solicitado, nunca por debajo de 0: lo que una nueva solicitud de factura aún puede pedir.',
        },
        plan_differs: {
          label: 'El plan de cobro no cuadra',
          help: 'El total del plan de cobro no es el Precio total del pedido. Edite, divida o añada pasos para que el plan sume el pedido.',
        },
      },
    },
    // The contract's and the account's receivables figures, added by this
    // package through `objectExtensions` (#2416).
    crm_contract: {
      // The rules this package adds to the contract (hotcrm#3053).
      _validations: {
        contract_value_below_received: { message: 'El valor de un acuerdo marco no puede quedar por debajo de lo ya cobrado en él ({{ record.received_amount | number:2 }}). Resuelva primero el cobro en exceso o elija un valor de al menos esa cantidad.' },
        contract_value_below_invoiced: { message: 'El valor de un acuerdo marco no puede quedar por debajo de lo ya facturado en él ({{ record.invoiced_amount | number:2 }}) más lo que retienen sus solicitudes de factura en curso ({{ record.requested_amount | number:2 }}). Anule o corrija primero las facturas o las solicitudes, o elija un valor de al menos la suma de ambos.' },
      },
      fields: {
        planned_amount: {
          label: 'Previsto',
          help: 'El plan de cobro sumado: lo que los hitos esperan cobrar.',
        },
        invoiced_amount: {
          label: 'Facturado',
          help: 'Las facturas emitidas, sumadas, incluidas las que tienen una rectificación en rojo en curso. Una factura anulada o rectificada en rojo no cuenta.',
        },
        received_amount: {
          label: 'Cobrado',
          help: 'Los cobros recibidos, sumados.',
        },
        unpaid_amount: {
          label: 'Pendiente de cobro',
          help: 'El Importe del Pedido si el contrato tiene pedidos, si no el valor del contrato, menos lo cobrado. Por debajo de 0, se cobró más que el importe: Cobrado en exceso muestra cuánto.',
        },
        uninvoiced_amount: {
          label: 'Pendiente de facturar',
          help: 'El Importe del Pedido si el contrato tiene pedidos, si no el valor del contrato, menos lo facturado (facturas emitidas). Por debajo de 0, se facturó más que el importe: Facturado en exceso muestra cuánto.',
        },
        over_received_amount: {
          label: 'Cobrado en exceso',
          help: 'Lo cobrado por encima del importe: se muestra cuando Pendiente de cobro es inferior a 0; vacío en otro caso.',
        },
        over_invoiced_amount: {
          label: 'Facturado en exceso',
          help: 'Lo facturado por encima del importe: se muestra cuando Pendiente de facturar es inferior a 0; vacío en otro caso.',
        },
        requested_amount: {
          label: 'Solicitado',
          help: 'Las solicitudes de factura En aprobación, Por facturar o Facturadas en parte, cada una por la parte aún no registrada como facturas, sumadas.',
        },
        available_to_request: {
          label: 'Disponible para solicitar',
          help: 'Pendiente de facturar menos Solicitado, nunca por debajo de 0: lo que una nueva solicitud de factura aún puede pedir.',
        },
        order_count: {
          label: 'Pedidos',
        },
        // What the contract adds to its account's figures (hotcrm#3138).
        received_off_order: {
          label: 'Cobrado sin pedido',
        },
        invoiced_off_order: {
          label: 'Facturado sin pedido',
        },
        account_unpaid: {
          label: 'Pendiente de cobro para la cuenta',
          help: 'Lo que el contrato suma al Pendiente de cobro de su cuenta: sin pedido, su propio Pendiente de cobro; con pedidos, 0 menos lo cobrado sin nombrar pedido.',
        },
        account_uninvoiced: {
          label: 'Pendiente de facturar para la cuenta',
          help: 'Lo que el contrato suma al Pendiente de facturar de su cuenta: sin pedido, su propio Pendiente de facturar; con pedidos, 0 menos sus facturas emitidas que no nombran pedido.',
        },
      },
    },
    crm_account: {
      fields: {
        invoiced_amount: {
          label: 'Facturado',
          help: 'Las facturas emitidas, sumadas, incluidas las que tienen una rectificación en rojo en curso. Una factura anulada o rectificada en rojo no cuenta.',
        },
        received_amount: {
          label: 'Cobrado',
          help: 'Los cobros recibidos, sumados.',
        },
        unpaid_amount: {
          label: 'Pendiente de cobro',
          help: 'Lo que los pedidos confirmados y completados de la cuenta, y sus contratos firmados sin pedido, aún tienen por cobrar: el importe de cada uno menos lo cobrado, sumado, menos lo cobrado sin nombrar pedido en un contrato con pedidos. Un negocio cobrado por encima de su importe cuenta por debajo de 0 y compensa a los demás; si el total queda por debajo de 0, Cobrado en exceso muestra cuánto.',
        },
        uninvoiced_amount: {
          label: 'Pendiente de facturar',
          help: 'Lo que los pedidos confirmados y completados de la cuenta, y sus contratos firmados sin pedido, aún tienen por facturar: el importe de cada uno menos sus facturas emitidas, sumado, menos las facturas emitidas sin pedido de un contrato con pedidos. Un negocio facturado por encima de su importe cuenta por debajo de 0 y compensa a los demás; si el total queda por debajo de 0, Facturado en exceso muestra cuánto.',
        },
        over_received_amount: {
          label: 'Cobrado en exceso',
          help: 'Lo cobrado por encima del importe: se muestra cuando Pendiente de cobro es inferior a 0; vacío en otro caso.',
        },
        over_invoiced_amount: {
          label: 'Facturado en exceso',
          help: 'Lo facturado por encima del importe: se muestra cuando Pendiente de facturar es inferior a 0; vacío en otro caso.',
        },
        // The account's invoice quota (hotcrm#3060).
        requested_amount: {
          label: 'Solicitado',
          help: 'Las solicitudes de factura de la cuenta En aprobación, Por facturar o Facturadas en parte, cada una por la parte aún no registrada como facturas, sumadas.',
        },
        available_to_request: {
          label: 'Disponible para solicitar',
          help: 'El Pendiente de facturar de la cuenta menos Solicitado, nunca por debajo de 0. Cada solicitud se sigue juzgando con el Disponible para solicitar de su propio pedido o contrato.',
        },
        unpaid_on_orders: {
          label: 'Pendiente de cobro en pedidos',
        },
        unpaid_on_contracts: {
          label: 'Pendiente de cobro en contratos',
        },
        uninvoiced_on_orders: {
          label: 'Pendiente de facturar en pedidos',
        },
        uninvoiced_on_contracts: {
          label: 'Pendiente de facturar en contratos',
        },
      },
    },
  },
  // Record Payment's screens (hotcrm#2947); the step names are in
  // `./flow-steps.ts`.
  flows: {
    billing_owner_fill: {
      refusals: {
        end_truncated: { message: `Esta ejecución leyó ${OWNER_FILL_LIMIT} registros de un mismo tipo sin propietario, el máximo que lee una ejecución, así que pueden quedar otros. La siguiente, dentro de una hora, sigue con ellos. Si todas terminan así, los pasos de la ejecución muestran los registros rechazados: corríjalos primero.` },
      },
    },
    // The red reversal request's approval step names, and Request Red Reversal's refusals (hotcrm#3059).
    invoice_reversal_approval: {
      approvals: {
        manager_review: { label: 'Revisión del responsable' },
        senior_review: { label: 'Revisión del aprobador superior (solicitudes anteriores a los dos niveles)' },
        finance_review: { label: 'Revisión de Cuentas por cobrar' },
      },
    },
    // Void's refusals (hotcrm#3141).
    invoice_void: {
      refusals: {
        refuse_missing: { message: 'Esta factura ya no existe, o no puede abrirla. No se anuló nada.' },
        refuse_not_issued: { message: 'Solo una factura emitida se puede anular. No se anuló nada.' },
        refuse_e_invoice: { message: 'Una factura electrónica totalmente digital no se puede anular. Solicite una rectificación en rojo.' },
      },
    },
    invoice_request_red_reversal: {
      refusals: {
        refuse_missing: { message: 'Esta factura ya no existe, o no puede abrirla. No se solicitó ninguna rectificación en rojo.' },
        refuse_in_progress: { message: 'Esta factura ya tiene una rectificación en rojo en curso. No se solicitó otra.' },
        refuse_not_issued: { message: 'Solo una factura emitida se puede rectificar en rojo. No se solicitó ninguna rectificación en rojo.' },
      },
    },
    // The step names the approval request shows (hotcrm#3057).
    invoice_request_approval: {
      approvals: {
        manager_review: { label: 'Revisión del responsable' },
        senior_review: { label: 'Revisión del aprobador superior (solicitudes anteriores a los dos niveles)' },
        finance_review: { label: 'Revisión de Cuentas por cobrar' },
      },
    },
    // Request Invoice's refusals and the line's item name (hotcrm#3056); the
    // item is stored text, picked in the organization's language.
    billing_milestone_request_invoice: {
      refusals: {
        refuse_missing: { message: 'Este paso del plan de cobro ya no existe o no puedes abrirlo. No se solicitó ninguna factura.' },
        refuse_rate: { message: 'Indica el tipo de IVA, de 0 a 100. No se solicitó ninguna factura.' },
      },
      records: {
        create_line: { fields: { item_name: '{{ sourceName | truncate:170 }} – {{ stepRecord.name }}' } },
      },
    },
    billing_milestone_record_payment: {
      refusals: {
        refuse_missing: { message: 'Este hito del plan de cobro ya no existe o no puedes abrirlo. No se registró ningún cobro.' },
        refuse_cancelled: { message: 'El pedido de este hito del plan de cobro está cancelado. No se registró ningún cobro.' },
        refuse_received: { message: 'Este hito del plan de cobro ya está cobrado por completo. No se registró ningún cobro.' },
      },
      screens: {
        payment_form: {
          title: 'Registrar cobro',
          description: 'El cobro se registra en este hito del plan de cobro, y en su pedido y su contrato cuando el hito los indica.',
          fields: {
            stepLink: { label: 'Plan de cobro' },
            orderLink: { label: 'Pedido' },
            contractLink: { label: 'Contrato' },
            paymentDate: { label: 'Fecha de cobro' },
            amount: { label: 'Importe' },
            method: { label: 'Método', options: { bank_transfer: 'Transferencia bancaria', other: 'Otro' } },
          },
        },
        result: {
          title: 'Cobro registrado',
          description: 'El cobro se registró en este hito del plan de cobro. Sus cifras de Cobrado y Pendiente ya lo cuentan.',
          fields: { paymentLink: { label: 'Abrir cobro' } },
        },
      },
    },
  },
  apps: {
    // The ids this package contributes into the Sales app: the collection
    // plan the reps write, and the manual (#2465).
    crm_enterprise: {
      navigation: {
        nav_billing_milestones: {
          label: 'Planes de cobro',
        },
        nav_my_invoice_requests: {
          label: 'Mis solicitudes de factura',
        },
        nav_invoice_requests_to_approve: {
          label: 'Pendientes de mi aprobación',
        },
        nav_my_invoice_reversals: {
          label: 'Mis solicitudes de rectificación en rojo',
        },
        nav_help_o2c: {
          label: 'Manual Del pedido al cobro',
        },
      },
    },
    // This package's own app, finance's (#2465).
    crm_o2c: {
      label: 'Del pedido al cobro',
      description: 'Facturas, cobros y el plan de cobro, con los contratos y las cuentas a los que pertenecen',
      navigation: {
        group_receivables: { label: 'Cuentas por cobrar' },
        group_follow_up: { label: 'Seguimiento' },
        group_customers: { label: 'Pedidos, contratos y cuentas' },
        group_work: { label: 'Mi Trabajo' },
        group_help: { label: 'Ayuda' },
        nav_invoices: { label: 'Facturas' },
        nav_payments: { label: 'Cobros' },
        nav_billing_info: { label: 'Datos de facturación' },
        group_invoice_requests: { label: 'Solicitudes de factura' },
        nav_invoice_requests_to_invoice: { label: 'Por facturar' },
        nav_reversals_to_register: { label: 'Rectificaciones en rojo por registrar' },
        nav_invoice_requests: { label: 'Todas las solicitudes de factura' },
        nav_my_invoice_requests: { label: 'Mis solicitudes de factura' },
        nav_invoice_requests_to_approve: { label: 'Pendientes de mi aprobación' },
        nav_invoice_reversals: { label: 'Solicitudes de rectificación en rojo' },
        nav_billing_milestones: { label: 'Planes de cobro' },
        nav_overdue_billing_milestones: { label: 'Planes de cobro vencidos' },
        nav_planned_this_month: { label: 'Previsto este mes' },
        nav_approval_requests: { label: 'Bandeja de Entrada' },
        nav_help_o2c: { label: 'Manual Del pedido al cobro' },
      },
    },
  },
  books: {
    crm_o2c_manual: {
      label: 'Manual de HotCRM Del pedido al cobro',
      description: 'El plan de cobro, las facturas y los cobros: qué cuenta cada cifra y quién la escribe.',
      groups: {
        o2c: {
          label: 'Del pedido al cobro',
        },
      },
    },
  },
  // An import mapping's label, as the import wizard offers it (a key
  // since 18.6.0; before it the wizard showed the English text in every locale).
  mappings: {
    crm_invoice_import: { label: 'Importación de facturas (CSV)' },
    crm_payment_import: { label: 'Importación de cobros (CSV)' },
  },
};

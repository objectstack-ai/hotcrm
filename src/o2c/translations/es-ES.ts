// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { TranslationData } from '@objectstack/spec/system';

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
          },
        },
      },
    },
    invoice_number_unique: {
      refusals: {
        DUPLICATE_VALUE: { message: 'La factura {{ number }} ya está emitida a {{ account }}. Abra esa factura, o anúlela antes de volver a emitir su número.' },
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
      },
      label: 'Plan de cobro',
      pluralLabel: 'Planes de cobro',
      description: 'Un paso del plan de cobro de una cuenta, previsto desde un pedido o un contrato: qué se debe, cuándo y cuánto se ha cobrado',
      _validations: {
        billing_milestone_source: { message: 'Elija el pedido o el contrato al que pertenece este hito.' },
      },
      fields: {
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
        invoice_due_not_before_issue: { message: 'La fecha de vencimiento ({{ record.due_date | date:iso }}) es anterior a la fecha de emisión ({{ record.issue_date | date:iso }}). Introduzca una fecha de vencimiento igual o posterior a la de emisión.' },
      },
      fields: {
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
          },
        },
        amount: {
          label: 'Importe',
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
          help: 'La clave de la factura en el sistema de finanzas. Importar una fila con la misma referencia actualiza esta factura.',
        },
        synced_at: {
          label: 'Sincronizado el',
        },
      },
      _views: {
        all_invoices: {
          label: 'Todas las facturas',
        },
      },
      _sections: {
        basic: {
          label: 'Factura',
        },
        source: {
          label: 'Origen',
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
          help: 'La clave del cobro en el sistema de finanzas. Importar una fila con la misma referencia actualiza este cobro.',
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
    crm_sales_order: {
      // The rules this package adds to the order (hotcrm#2827).
      _validations: {
        reconfirm_total_below_received: { message: 'El Precio Total de este pedido ({{ record.total_price | number:2 }}) es inferior a lo ya cobrado ({{ record.received_amount | number:2 }}). Resuelva primero el cobro en exceso, o fije un total de al menos esa cantidad, y luego confirme.' },
        reconfirm_total_below_invoiced: { message: 'El Precio Total de este pedido ({{ record.total_price | number:2 }}) es inferior a lo ya facturado ({{ record.invoiced_amount | number:2 }}). Anule o corrija primero las facturas, o fije un total de al menos esa cantidad, y luego confirme.' },
      },
      fields: {
        planned_amount: {
          label: 'Previsto',
          help: 'El plan de cobro sumado: lo que los hitos esperan cobrar.',
        },
        invoiced_amount: {
          label: 'Facturado',
          help: 'Las facturas emitidas, sumadas. Una factura anulada no cuenta.',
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
        contract_value_below_received: { message: 'El valor de un contrato multipedido no puede quedar por debajo de lo ya cobrado en él ({{ record.received_amount | number:2 }}). Resuelva primero el cobro en exceso o elija un valor de al menos esa cantidad.' },
        contract_value_below_invoiced: { message: 'El valor de un contrato multipedido no puede quedar por debajo de lo ya facturado en él ({{ record.invoiced_amount | number:2 }}). Anule o corrija primero las facturas o elija un valor de al menos esa cantidad.' },
      },
      fields: {
        planned_amount: {
          label: 'Previsto',
          help: 'El plan de cobro sumado: lo que los hitos esperan cobrar.',
        },
        invoiced_amount: {
          label: 'Facturado',
          help: 'Las facturas emitidas, sumadas. Una factura anulada no cuenta.',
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
        order_count: {
          label: 'Pedidos',
        },
      },
    },
    crm_account: {
      fields: {
        invoiced_amount: {
          label: 'Facturado',
          help: 'Las facturas emitidas, sumadas. Una factura anulada no cuenta.',
        },
        received_amount: {
          label: 'Cobrado',
          help: 'Los cobros recibidos, sumados.',
        },
        unpaid_amount: {
          label: 'Pendiente de cobro',
          help: 'Lo que los pedidos confirmados y completados de la cuenta, y sus contratos firmados sin pedido, aún tienen por cobrar: el importe de cada uno menos lo cobrado, sumado. Un negocio cobrado por encima de su importe cuenta por debajo de 0 y compensa a los demás; si el total queda por debajo de 0, Cobrado en exceso muestra cuánto.',
        },
        uninvoiced_amount: {
          label: 'Pendiente de facturar',
          help: 'Lo que los pedidos confirmados y completados de la cuenta, y sus contratos firmados sin pedido, aún tienen por facturar: el importe de cada uno menos sus facturas emitidas, sumado. Un negocio facturado por encima de su importe cuenta por debajo de 0 y compensa a los demás; si el total queda por debajo de 0, Facturado en exceso muestra cuánto.',
        },
        over_received_amount: {
          label: 'Cobrado en exceso',
          help: 'Lo cobrado por encima del importe: se muestra cuando Pendiente de cobro es inferior a 0; vacío en otro caso.',
        },
        over_invoiced_amount: {
          label: 'Facturado en exceso',
          help: 'Lo facturado por encima del importe: se muestra cuando Pendiente de facturar es inferior a 0; vacío en otro caso.',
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

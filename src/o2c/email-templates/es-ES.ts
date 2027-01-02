// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { EmailTemplatePack } from '../../sales/email-templates/_bundle';

/** Español (es-ES) — plantillas de notificación de Del pedido al cobro (`invoice_request_approval`, `invoice_registered_notice`, `invoice_reversal_approval`, `invoice_reversal_registered_notice`). */
export const esES: EmailTemplatePack = {
  'crm.invoice_request_to_invoice': {
    label: 'Solicitud de factura por facturar',
    subject: 'La solicitud de factura {{number}} está Por facturar',
    bodyHtml: '<p>La solicitud de factura {{number}} se aprobó y está en la cola Por facturar. Emita la factura en la plataforma fiscal y regístrela en la solicitud con Registrar factura.</p>',
  },
  'crm.invoice_request_rejected': {
    label: 'Solicitud de factura rechazada',
    subject: 'La solicitud de factura {{number}} se rechazó',
    bodyHtml: '<p>Tu solicitud de factura {{number}} se rechazó. Comentario del aprobador: {{comment}}</p><p>Corrige la solicitud y envíala de nuevo, o cancélala.</p>',
  },
  'crm.invoice_registered': {
    label: 'Factura registrada',
    subject: 'Factura {{invoice}} registrada para la solicitud {{number}}',
    bodyHtml: '<p>Finanzas registró la factura {{invoice}} en tu solicitud de factura {{number}}. La factura ya cuenta en lo Facturado del pedido y del contrato.</p>',
  },
  'crm.invoice_reversal_approved': {
    label: 'Rectificación en rojo aprobada',
    subject: 'Rectificación en rojo {{number}} de la factura {{invoice}} aprobada',
    bodyHtml: '<p>La solicitud de rectificación en rojo {{number}} de la factura {{invoice}} se aprobó, por {{amount | number:2}}. Inicia la rectificación en la plataforma fiscal y registra la factura rectificativa en la factura con Registrar rectificación en rojo. Figura en Rectificaciones en rojo por registrar hasta entonces.</p>',
  },
  'crm.invoice_reversal_rejected': {
    label: 'Rectificación en rojo rechazada',
    subject: 'La rectificación en rojo {{number}} de la factura {{invoice}} se rechazó',
    bodyHtml: '<p>Tu solicitud de rectificación en rojo {{number}} de la factura {{invoice}} se rechazó. Comentario del aprobador: {{comment}}</p><p>La factura vuelve a estar Emitida; haz una nueva solicitud si aún hay que rectificarla.</p>',
  },
  'crm.invoice_reversal_registered': {
    label: 'Rectificación en rojo registrada',
    subject: 'Factura {{invoice}} rectificada en rojo con {{red_invoice}}',
    bodyHtml: '<p>Finanzas registró la factura rectificativa {{red_invoice}} de tu solicitud de rectificación en rojo {{number}}. La factura {{invoice}} está Rectificada en rojo y ya no cuenta como facturada.</p>',
  },
  'crm.sales_order_cancelled': {
    label: 'Pedido cancelado',
    subject: 'Se canceló el pedido {{order}} de {{customer}}',
    bodyHtml: '<p>{{canceller}} canceló el pedido {{order}} de {{customer}}.</p><p>Motivo: {{reason}}</p><p>Cobrado en él: {{received | number:2}}. Solicitudes de factura aún abiertas: {{requests}}.</p>',
  },
  'crm.contract_plan_adjust': {
    label: 'Ajustar el plan de cobro del contrato',
    subject: 'Ajuste el plan de cobro de {{contract}}',
    bodyHtml: '<p>El valor del contrato {{contract}} es ahora {{value | number:2}}. Su plan de cobro no se ha cambiado, porque tiene varios pasos, cobros recibidos, un paso de una facturación o un valor de 0. Ajuste el plan a mano para que coincida con el nuevo valor.</p>',
  },
};

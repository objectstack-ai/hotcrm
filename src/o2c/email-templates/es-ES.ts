// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { EmailTemplatePack } from '../../sales/email-templates/_bundle';

/** Español (es-ES) — plantillas de notificación de Del pedido al cobro (`invoice_request_approval`, `invoice_registered_notice`). */
export const esES: EmailTemplatePack = {
  'crm.invoice_request_to_invoice': {
    label: 'Solicitud de factura por facturar',
    subject: 'La solicitud de factura {{number}} está Por facturar',
    bodyHtml: '<p>La solicitud de factura {{number}} se aprobó y está en la cola Por facturar. Emita la factura en la plataforma fiscal y regístrela en la solicitud con Registrar factura.</p>',
  },
  'crm.invoice_request_rejected': {
    label: 'Solicitud de factura rechazada',
    subject: 'La solicitud de factura {{number}} se rechazó',
    bodyHtml: '<p>Tu solicitud de factura {{number}} se rechazó. Lee el comentario del aprobador en la solicitud y corrígela y envíala de nuevo, o cancélala.</p>',
  },
  'crm.invoice_registered': {
    label: 'Factura registrada',
    subject: 'Factura {{invoice}} registrada para la solicitud {{number}}',
    bodyHtml: '<p>Finanzas registró la factura {{invoice}} en tu solicitud de factura {{number}}. La factura ya cuenta en lo Facturado del pedido y del contrato.</p>',
  },
};

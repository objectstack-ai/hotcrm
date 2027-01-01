// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { EmailTemplatePack } from './_bundle';

/** Español (es-ES) — the sales package's notification templates. See `en.ts`. */
export const esES: EmailTemplatePack = {
  'crm.account_approved': {
    label: 'Cuenta aprobada',
    subject: 'Cuenta aprobada: {{name}}',
    bodyHtml: '<p>Esta cuenta ha sido aprobada y ya es un dato consolidado.</p>',
  },
  'crm.account_approval_overdue': {
    label: 'Aprobación de cuenta vencida',
    subject: 'Aprobación de cuenta vencida: {{name}}',
    bodyHtml: '<p>La aprobación de la cuenta {{name}} lleva {{days}} días laborables esperando, desde el {{since}}, y sus aprobadores no la han decidido. Haz seguimiento con ellos o reasigna la solicitud en la bandeja de aprobaciones.</p>',
  },
  'crm.account_approval_reminder': {
    label: 'Recordatorio de aprobación de cuenta',
    subject: 'Aprobación de cuenta pendiente: {{name}}',
    bodyHtml: '<p>La aprobación de la cuenta {{name}} lleva {{days}} días laborables esperando, desde el {{since}}. Apruébala o recházala en la bandeja de aprobaciones.</p>',
  },
  'crm.account_rejected': {
    label: 'Cuenta no aprobada',
    subject: 'Cuenta no aprobada: {{name}}',
    bodyHtml: '<p>Esta cuenta no fue aprobada. Corrige sus datos y solicita otra revisión.</p>',
  },
  'crm.contact_welcome': {
    label: 'Nuevo contacto',
    subject: 'Nuevo contacto: {{person_name}}',
    bodyHtml: '<p>{{person_name}} se ha añadido como contacto. Ponte en contacto para darle la bienvenida.</p>',
  },
  'crm.contract_expired': {
    label: 'Contrato vencido',
    subject: 'Contrato vencido: {{contract}}',
    bodyHtml: '<p>El contrato {{contract}} alcanzó su fecha de fin y se ha marcado como vencido.</p>',
  },
  'crm.contract_renewal': {
    label: 'Renovación de contrato pendiente',
    subject: 'Renovación de contrato pendiente: {{contract}}',
    bodyHtml: '<p>El contrato {{contract}} finaliza el {{end_date}}. Inicia ya la conversación de renovación.</p>',
  },
  'crm.deal_stalled': {
    label: 'Oportunidad estancada',
    subject: 'Oportunidad estancada: {{name}}',
    bodyHtml: '<p>La oportunidad {{name}} lleva {{days_in_stage}} días en {{stage_label.es_ES}}. Es hora de avanzarla o volver a cualificarla.</p>',
  },
  'crm.large_deal_won': {
    label: 'Gran operación ganada',
    subject: 'Gran operación ganada: {{name}}',
    bodyHtml: '<p>{{name}} se cerró por {{amount | number:2}}. Enhorabuena al equipo.</p>',
  },
  'crm.lead_conversion_approved': {
    label: 'Cliente potencial aprobado para conversión',
    subject: 'Cliente potencial aprobado para conversión: {{person_name}}',
    bodyHtml: '<p>Este cliente potencial ha sido aprobado. Puedes convertirlo en cuenta, contacto y oportunidad.</p>',
  },
  'crm.lead_conversion_rejected': {
    label: 'Cliente potencial no aprobado',
    subject: 'Cliente potencial no aprobado: {{person_name}}',
    bodyHtml: '<p>La conversión de este cliente potencial no fue aprobada. Sigue trabajándolo o descalifícalo indicando un motivo.</p>',
  },
  'crm.lead_converted': {
    label: 'Cliente potencial convertido',
    subject: 'Cliente potencial convertido: {{person_name}}',
    bodyHtml: '<p>El cliente potencial {{person_name}} se convirtió en cuenta y contacto.</p>',
  },
  'crm.lead_routing_hot': {
    label: 'Asignación de cliente potencial caliente',
    subject: 'Cliente potencial caliente — haz el seguimiento en 24 h: {{person_name}}',
    bodyHtml: '<p>{{person_name}} de {{company}} (puntuación {{rating}}) es tuyo. Haz el seguimiento antes de que termine mañana.</p>',
  },
  'crm.lead_routing_new': {
    label: 'Asignación de cliente potencial',
    subject: 'Nuevo cliente potencial asignado a ti: {{person_name}}',
    bodyHtml: '<p>{{person_name}} de {{company}} ahora es tuyo. Haz el seguimiento en los próximos 3 días.</p>',
  },
  'crm.opportunity_approved': {
    label: 'Oportunidad aprobada',
    subject: 'Oportunidad aprobada: {{name}}',
    bodyHtml: '<p>Tu oportunidad {{name}} ha sido aprobada.</p>',
  },
  'crm.opportunity_rejected': {
    label: 'Oportunidad rechazada',
    subject: 'Oportunidad rechazada: {{name}}',
    bodyHtml: '<p>Tu oportunidad {{name}} no fue aprobada. Revísala y corrígela antes de volver a enviarla.</p>',
  },
  'crm.task_reminder': {
    label: 'Recordatorio de tarea',
    subject: 'Recordatorio de tarea: {{subject}}',
    bodyHtml: '<p>Tu tarea "{{subject}}" vence (recordatorio fijado para {{reminder_date}}).</p>',
  },
  'crm.urgent_task': {
    label: 'Tarea urgente',
    subject: 'Tarea urgente: {{subject}}',
    bodyHtml: '<p>Se te ha asignado una tarea urgente "{{subject}}" que requiere atención.</p>',
  },
  // Sent by `contract_drafted_notice` when accepting a quote drafts its
  // contract (#2371 row 6).
  // A change order's notices (hotcrm#2809).
  'crm.contract_change_approved': {
    label: 'Orden de cambio aprobada',
    subject: 'Orden de cambio aprobada: {{number}}',
    bodyHtml: '<p>La orden de cambio {{number}} del contrato {{contract}} está aprobada. Sube en la orden de cambio el acuerdo complementario firmado por ambas partes: el contrato cambia en cuanto se sube.</p>',
  },
  'crm.contract_change_rejected': {
    label: 'Orden de cambio rechazada',
    subject: 'Orden de cambio rechazada: {{number}}',
    bodyHtml: '<p>La orden de cambio {{number}} del contrato {{contract}} fue rechazada: {{comment}}. El contrato no cambia; crea una nueva orden de cambio si el cambio sigue haciendo falta.</p>',
  },
  'crm.contract_change_applied': {
    label: 'Orden de cambio aplicada',
    subject: 'Contrato cambiado: {{contract}}',
    bodyHtml: '<p>La orden de cambio {{number}} ha entrado en vigor: el contrato {{contract}} está ahora en la versión {{version}}. Revisa su plan de cobros y sus facturas con las nuevas condiciones.</p>',
  },
  'crm.contract_drafted': {
    label: 'Contrato redactado',
    subject: 'Contrato redactado: {{contract}}',
    bodyHtml: '<p>Al aceptar la cotización se redactó el contrato {{contract}}. Su plazo y su tipo de contrato son valores iniciales: revíselos antes de activarlo.</p>',
  },
  // Sent by `contract_approval` once the last level approves: the contract is
  // Pending Signature (hotcrm#3088).
  'crm.contract_signature_due': {
    label: 'Contrato aprobado, pendiente de firma',
    subject: 'Contrato aprobado, pendiente de firma: {{contract}}',
    bodyHtml: '<p>El contrato {{contract}} se aprobó y está Pendiente de firma. Suba en Copia firmada el contrato firmado por ambas partes; al guardarla, el contrato se activa. Hasta entonces sus condiciones están bloqueadas: para cambiar alguna, vuelva a borrador y envíelo de nuevo.</p>',
  },
  // Sent by `contract_activated_notice` when a contract enters Activated
  // (hotcrm#3088).
  'crm.contract_activated': {
    label: 'Contrato activado',
    subject: 'Contrato activado: {{contract}}',
    bodyHtml: '<p>El contrato {{contract}} está Activado. Sus pedidos y su facturación pueden seguir adelante.</p>',
  },
};

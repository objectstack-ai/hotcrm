// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { TranslationData } from '@objectstack/spec/system';
import { restoredLinkRefusals } from './restored-link';
import { sellerCompanyRefusals } from './seller-company';

/**
 * Español (es-ES) — the Sales hooks' refusal sentences (#2496).
 *
 * Keyed `hooks.<hook>.refusals.<CODE>[.reasons.<REASON>].message`, one entry
 * per sentence the hook's `refusals` catalogue declares; the English sentence
 * is the declared message itself. `test/hook-refusal-catalogue.test.ts` holds
 * every declared sentence to a translation here, with only declared holes.
 */
export const hooks: NonNullable<TranslationData['hooks']> = {
  account_protection: {
    refusals: {
      VALIDATION_FAILED: {
        message: 'El Sitio Web debe empezar por http:// o https://',
        reasons: {
          annual_revenue: {
            message: 'Los Ingresos Anuales deben ser mayores o iguales a 0',
          },
          converted_from_lead: {
            message: 'Convertida desde Prospecto solo la establece Convertir Prospecto, cuando crea la cuenta. Déjelo vacío; la cuenta se envía a aprobación como cuenta nueva.',
          },
        },
      },
      DELETE_RESTRICTED: {
        message: 'No se puede eliminar la cuenta de cliente: 1 oportunidad, abierta o cerrada, todavía la referencia. Elimine primero la oportunidad o marque la cuenta como inactiva para retirarla en su lugar.',
        reasons: {
          opportunities: {
            message: 'No se puede eliminar la cuenta de cliente: {{count}} oportunidades, abiertas o cerradas, todavía la referencian. Elimine primero las oportunidades o marque la cuenta como inactiva para retirarla en su lugar.',
          },
          contract: {
            message: 'No se puede eliminar la cuenta de cliente: 1 contrato activado todavía la referencia. Rescíndalo o reasígnelo primero.',
          },
          contracts: {
            message: 'No se puede eliminar la cuenta de cliente: {{count}} contratos activados todavía la referencian. Rescíndalos o reasígnelos primero.',
          },
        },
      },
    },
  },
  contact_integrity: {
    refusals: {
      DUPLICATE_VALUE: {
        message: 'Ya existe otro contacto con el correo electrónico {{email}}.',
        reasons: {
          named: {
            message: 'Ya existe otro contacto ({{contact}}) con el correo electrónico {{email}}.',
          },
        },
      },
      DELETE_RESTRICTED: {
        message: 'El contacto {{contact}} sigue referenciado por oportunidades abiertas ({{opportunities}}), cotizaciones abiertas ({{quotes}}) y contratos activos ({{contracts}}), por lo que no se puede eliminar, ni tampoco su cuenta, porque eliminar una cuenta elimina sus contactos. Para liberar el contacto, cierre cada oportunidad abierta o asígnele otro contacto principal; asigne otro contacto a cada cotización abierta o recházela; y asigne otro contacto principal a cada contrato: un contrato conserva su contacto principal incluso después de terminar.',
        reasons: {
          opportunities: {
            message: 'El contacto {{contact}} sigue referenciado por oportunidades abiertas ({{opportunities}}), por lo que no se puede eliminar, ni tampoco su cuenta, porque eliminar una cuenta elimina sus contactos. Para liberar el contacto, cierre cada oportunidad abierta o asígnele otro contacto principal.',
          },
          quotes: {
            message: 'El contacto {{contact}} sigue referenciado por cotizaciones abiertas ({{quotes}}), por lo que no se puede eliminar, ni tampoco su cuenta, porque eliminar una cuenta elimina sus contactos. Para liberar el contacto, asigne otro contacto a cada cotización abierta o recházela.',
          },
          contracts: {
            message: 'El contacto {{contact}} sigue referenciado por contratos activos ({{contracts}}), por lo que no se puede eliminar, ni tampoco su cuenta, porque eliminar una cuenta elimina sus contactos. Para liberar el contacto, asigne otro contacto principal a cada contrato: un contrato conserva su contacto principal incluso después de terminar.',
          },
          opportunities_quotes: {
            message: 'El contacto {{contact}} sigue referenciado por oportunidades abiertas ({{opportunities}}) y cotizaciones abiertas ({{quotes}}), por lo que no se puede eliminar, ni tampoco su cuenta, porque eliminar una cuenta elimina sus contactos. Para liberar el contacto, cierre cada oportunidad abierta o asígnele otro contacto principal; y asigne otro contacto a cada cotización abierta o recházela.',
          },
          opportunities_contracts: {
            message: 'El contacto {{contact}} sigue referenciado por oportunidades abiertas ({{opportunities}}) y contratos activos ({{contracts}}), por lo que no se puede eliminar, ni tampoco su cuenta, porque eliminar una cuenta elimina sus contactos. Para liberar el contacto, cierre cada oportunidad abierta o asígnele otro contacto principal; y asigne otro contacto principal a cada contrato: un contrato conserva su contacto principal incluso después de terminar.',
          },
          quotes_contracts: {
            message: 'El contacto {{contact}} sigue referenciado por cotizaciones abiertas ({{quotes}}) y contratos activos ({{contracts}}), por lo que no se puede eliminar, ni tampoco su cuenta, porque eliminar una cuenta elimina sus contactos. Para liberar el contacto, asigne otro contacto a cada cotización abierta o recházela; y asigne otro contacto principal a cada contrato: un contrato conserva su contacto principal incluso después de terminar.',
          },
          all: {
            message: 'El contacto {{contact}} sigue referenciado por oportunidades abiertas ({{opportunities}}), cotizaciones abiertas ({{quotes}}) y contratos activos ({{contracts}}), por lo que no se puede eliminar, ni tampoco su cuenta, porque eliminar una cuenta elimina sus contactos. Para liberar el contacto, cierre cada oportunidad abierta o asígnele otro contacto principal; asigne otro contacto a cada cotización abierta o recházela; y asigne otro contacto principal a cada contrato: un contrato conserva su contacto principal incluso después de terminar.',
          },
        },
      },
    },
  },
  // Change orders (hotcrm#2809).
  contract_change_open: {
    refusals: {
      VALIDATION_FAILED: {
        message: "Una orden de cambio cambia un contrato activado. Este contrato no está activado.",
        reasons: {
          open: { message: "Este contrato ya tiene una orden de cambio abierta. Espera a que se decida o se aplique, o retírala o anúlala, antes de crear otra." },
          termination_terms: { message: 'Una rescisión no cambia ninguna condición. Deja vacíos el nuevo valor, Tomar importe del pedido, la nueva fecha de fin y las nuevas condiciones de pago.' },
          nothing: { message: "Una orden de cambio cambia el valor, la fecha de fin o las condiciones de pago. Indica al menos una condición nueva distinta de la del contrato." },
          order_value: { message: "El valor de un contrato de pedido es el importe de su pedido: elige Tomar importe del pedido en lugar de escribir un valor." },
          not_order: { message: "Tomar importe del pedido solo vale para un contrato de pedido. Escribe el nuevo valor." },
        },
      },
      FORBIDDEN: { message: "Solo el propietario del contrato, un gerente de ventas o un administrador puede crear una orden de cambio en él." },
    },
  },
  contract_change_progress: {
    refusals: {
      RECORD_LOCKED: {
        message: "Una orden de cambio conserva las condiciones con que se creó. Retírala, recházala o anúlala, y crea una nueva.",
        reasons: {
          not_approved: { message: "Sube el acuerdo complementario cuando la orden de cambio esté aprobada, no antes." },
          attached: { message: 'Esta orden de cambio ya tiene su acuerdo complementario y no se reemplaza.' },
          order_moved: { message: "El importe del pedido ha cambiado desde que se aprobó esta orden de cambio. Anúlala y crea una nueva con Tomar importe del pedido." },
        },
      },
      FORBIDDEN: {
        message: "El estado de una orden de cambio lo mueven su aprobación, la subida del acuerdo complementario y Anular.",
        reasons: {
          void: { message: "Solo el remitente o un gerente de ventas puede anular una orden de cambio." },
          upload: { message: "Solo el remitente, el propietario del contrato, un gerente de ventas o un administrador puede subir el acuerdo complementario." },
        },
      },
    },
  },
  contract_change_effect: {
    refusals: {
      VALIDATION_FAILED: {
        message: "El valor de un acuerdo marco no puede quedar por debajo de lo ya facturado en él ({{invoiced}}) más lo que retienen sus solicitudes de factura en curso ({{requested}}). Anule o corrija primero las facturas o las solicitudes, o elija un valor de al menos la suma de ambos.",
        reasons: {
          below_received: { message: "El valor de un acuerdo marco no puede quedar por debajo de lo ya cobrado en él ({{received}}). Resuelva primero el cobro en exceso o elija un valor de al menos esa cantidad." },
        },
      },
    },
  },
  // Contract approval (hotcrm#3086).
  contract_approval_status: {
    refusals: {
      FORBIDDEN: {
        message: 'El estado de un contrato no se fija a mano: Enviar a aprobación, Volver a borrador y Rescindir lo mueven, su aprobación lo decide y subir la copia firmada lo activa.',
        reasons: {
          insert: { message: 'Un contrato nuevo empieza como Borrador. Envíelo a aprobación cuando esté listo.' },
          approval: { message: 'Un contrato pasa a Pendiente de firma solo cuando su aprobación se aprueba. Envíelo a aprobación.' },
          activate: { message: 'Un contrato se activa subiendo su copia firmada, una vez aprobado y en Pendiente de firma.' },
          reason_field: { message: 'Solo un administrador fija el estado a mano, con Fijar estado y un motivo.' },
          terminate: { message: 'Un contrato activado solo se rescinde mediante una aprobación: elija Rescindir e indique el motivo. El contrato termina cuando se aprueba la orden de cambio que se crea. Si no ve ese botón, pídaselo al propietario del contrato o a un gerente de ventas.' },
          termination_reason: { message: 'El motivo de la rescisión lo escribe Rescindir y no se edita después.' },
          locked: { message: 'Un representante de ventas edita un contrato mientras es un Borrador. Una vez enviado, su aprobación lo decide; una vez activado, solo cambia o termina con Cambiar o Rescindir, que crean una orden de cambio para aprobar.' },
        },
      },
      VALIDATION_FAILED: {
        message: 'Indique el motivo para fijar el estado a mano.',
        reasons: { termination_reason: { message: 'Indique el motivo para rescindir el contrato.' } },
      },
      RECORD_LOCKED: { message: 'Este contrato está aprobado y espera la firma, así que sus condiciones están bloqueadas. Devuélvalo a Borrador para cambiarlas y vuelva a enviarlo a aprobación.' },
    },
  },
  // The contract's form, an order contract's value and Change (#2804).
  contract_form_and_change: {
    refusals: {
      FORBIDDEN: {
        message: 'Un contrato de pedido se redacta desde su pedido con Redactar contrato. Elija Acuerdo Marco u Otro.',
        reasons: {
          change_order: { message: 'Los datos de cambio de un contrato solo los escribe una orden de cambio aplicada. Elija Cambiar para crear una: el contrato cambia cuando se aprueba y se sube en ella el acuerdo complementario.' },
        },
      },
      RECORD_LOCKED: {
        message: 'El valor de un contrato de pedido es el importe de su pedido: cambie el pedido, y un contrato en borrador lo sigue.',
        reasons: {
          form: { message: 'La forma de un contrato se elige mientras es un borrador, y un contrato de pedido sigue siéndolo.' },
          contract_value: { message: 'El Valor del Contrato de un contrato activado solo cambia con una orden de cambio: elija Cambiar, y el cambio se aplica cuando se aprueba y se sube en ella el acuerdo complementario.' },
          end_date: { message: 'La Fecha de Fin de un contrato activado solo cambia con una orden de cambio: elija Cambiar, y el cambio se aplica cuando se aprueba y se sube en ella el acuerdo complementario.' },
          payment_terms: { message: 'Las Condiciones de Pago de un contrato activado solo cambian con una orden de cambio: elija Cambiar, y el cambio se aplica cuando se aprueba y se sube en ella el acuerdo complementario.' },
          start_date: { message: 'La Fecha de Inicio de un contrato activado está fijada por el contrato firmado y no se edita directamente: solo cambia con una orden de cambio. Elija Cambiar, y el cambio se aplica cuando se aprueba y se sube en ella el acuerdo complementario.' },
          contract_term_months: { message: 'El Plazo del Contrato (Meses) de un contrato activado está fijado por el contrato firmado y no se edita directamente: solo cambia con una orden de cambio. Elija Cambiar, y el cambio se aplica cuando se aprueba y se sube en ella el acuerdo complementario.' },
          billing_frequency: { message: 'La Frecuencia de Facturación de un contrato activado está fijada por el contrato firmado y no se edita directamente: solo cambia con una orden de cambio. Elija Cambiar, y el cambio se aplica cuando se aprueba y se sube en ella el acuerdo complementario.' },
          contract_type: { message: 'El Tipo de Contrato de un contrato activado está fijado por el contrato firmado y no se edita directamente: solo cambia con una orden de cambio. Elija Cambiar, y el cambio se aplica cuando se aprueba y se sube en ella el acuerdo complementario.' },
          special_terms: { message: 'Los Términos Especiales de un contrato activado están fijados por el contrato firmado y no se editan directamente: solo cambian con una orden de cambio. Elija Cambiar, y el cambio se aplica cuando se aprueba y se sube en ella el acuerdo complementario.' },
          crm_account: { message: 'La Cuenta de un contrato activado está fijada por el contrato firmado y no se edita directamente: solo cambia con una orden de cambio. Elija Cambiar, y el cambio se aplica cuando se aprueba y se sube en ella el acuerdo complementario.' },
          signed_date: { message: 'La Fecha de Firma de un contrato activado está fijada por el contrato firmado y no se edita directamente: solo cambia con una orden de cambio. Elija Cambiar, y el cambio se aplica cuando se aprueba y se sube en ella el acuerdo complementario.' },
          signed_by: { message: 'El campo Firmado Por de un contrato activado está fijado por el contrato firmado y no se edita directamente: solo cambia con una orden de cambio. Elija Cambiar, y el cambio se aplica cuando se aprueba y se sube en ella el acuerdo complementario.' },
          signed_copy: { message: 'La Copia firmada de un contrato activado es el contrato tal como se firmó y no se reemplaza: un acuerdo complementario va en una orden de cambio. Elija Cambiar, y el cambio se aplica cuando se aprueba y se sube en ella el acuerdo complementario.' },
          expired: { message: 'Un contrato expirado se conserva en el registro tal como se firmó: sus condiciones, su cuenta y los datos de la firma no se editan. Una renovación es un contrato nuevo.' },
        },
      },
      VALIDATION_FAILED: {
        message: 'Una orden de cambio se aplica con su motivo y el acuerdo complementario recién subido.',
        reasons: {
          not_activated: { message: 'Una orden de cambio solo se aplica a un contrato activado, y este contrato no está activado.' },
          order_value: { message: 'En un cambio no se escribe el valor de un contrato de pedido: elija Tomar importe del pedido para tomar el importe del pedido.' },
        },
      },
    },
  },
  contract_validation: {
    refusals: {
      VALIDATION_FAILED: {
        message: 'La duración del contrato ({{term}} meses) no coincide con el rango de fechas ({{calc}} meses del {{start}} al {{end}}).',
        reasons: {
          end_before_start: { message: 'La Fecha de Fin ({{end}}) es anterior a la Fecha de Inicio ({{start}}). Elija una Fecha de Fin posterior a la Fecha de Inicio.' },
        },
      },
    },
  },
  // A person's delete of an Activated or Expired contract (#2875).
  contract_delete_guard: {
    refusals: {
      RECORD_LOCKED: {
        message: 'El contrato «{{contract}}» está Activado, así que no se puede eliminar. Rescíndalo antes.',
        reasons: {
          expired: { message: 'El contrato «{{contract}}» está Expirado, así que no se puede eliminar: un contrato expirado se conserva en el registro.' },
          submitted: { message: 'El contrato «{{contract}}» se envió a aprobación, así que no se puede eliminar: un contrato enviado se conserva en el registro. Rescíndalo en su lugar.' },
          not_draft: { message: 'El contrato «{{contract}}» no es un Borrador, así que no se puede eliminar: solo se elimina un Borrador que nunca se envió a aprobación.' },
        },
      },
    },
  },
  event_do_not_call_guard: {
    refusals: {
      FORBIDDEN: {
        message: 'Este prospecto está marcado como No Llamar, por lo que no se le puede programar una llamada. Registre la llamada como realizada si ya ocurrió, reserve una reunión en su lugar o quite No Llamar del registro primero.',
        reasons: {
          contact: {
            message: 'Este contacto está marcado como No Llamar, por lo que no se le puede programar una llamada. Registre la llamada como realizada si ya ocurrió, reserve una reunión en su lugar o quite No Llamar del registro primero.',
          },
        },
      },
    },
  },
  event_attendee_unique: {
    refusals: {
      DUPLICATE_VALUE: { message: '{{ person }} ya es asistente de {{ event }}. Abra ese asistente en lugar de añadir otro.' },
    },
  },
  task_completion: {
    refusals: {
      VALIDATION_FAILED: {
        message: 'El recordatorio ({{reminder}}) es posterior a la fecha límite ({{due}}); los recordatorios deben dispararse antes del plazo.',
      },
    },
  },
  task_do_not_call_guard: {
    refusals: {
      FORBIDDEN: {
        message: 'Este prospecto está marcado como No Llamar, por lo que no se le puede programar una tarea de Llamada. Registre una llamada completada si ya ocurrió, elija un tipo de actividad que no sea telefónica o quite No Llamar del registro primero.',
        reasons: {
          contact: {
            message: 'Este contacto está marcado como No Llamar, por lo que no se le puede programar una tarea de Llamada. Registre una llamada completada si ya ocurrió, elija un tipo de actividad que no sea telefónica o quite No Llamar del registro primero.',
          },
        },
      },
    },
  },
  opportunity_lifecycle: {
    refusals: {
      RECORD_LOCKED: {
        message: 'El cambio de estado de esta oportunidad requiere aprobación: establezca Estado Solicitado (y el motivo de ganada o perdida) en su lugar. La etapa se aplica cuando se aprueba la solicitud.',
        reasons: {
          qualification_stage: {
            message: 'Esta oportunidad necesita primero la aprobación de calificación: marque Solicitar Aprobación de Calificación. La Etapa podrá cambiar una vez aprobada.',
          },
          qualification_requested_status: {
            message: 'Esta oportunidad necesita primero la aprobación de calificación: marque Solicitar Aprobación de Calificación. El Estado Solicitado podrá cambiar una vez aprobada.',
          },
          qualification_both: {
            message: 'Esta oportunidad necesita primero la aprobación de calificación: marque Solicitar Aprobación de Calificación. La Etapa y el Estado Solicitado podrán cambiar una vez aprobada.',
          },
          large_create: {
            message: 'Una oportunidad de {{amount}} o más debe aprobarse antes de poder marcarse como Cerrada Ganada. Créela en una etapa abierta y envíela a aprobación. Solo un administrador puede crearla ya ganada.',
          },
          large_pending: { message: 'Una oportunidad de {{amount}} o más debe aprobarse antes de poder marcarse como Cerrada Ganada.' },
          large_rejected: { message: 'Una oportunidad de {{amount}} o más debe aprobarse antes de poder marcarse como Cerrada Ganada.' },
          large_unsent: { message: 'Una oportunidad de {{amount}} o más debe aprobarse antes de poder marcarse como Cerrada Ganada.' },
          bulk_raise_unrecorded: {
            message: 'El Monto de esta oportunidad aprobada ({{value}}) no puede aumentarse con una actualización masiva antes de que se registre su Monto Aprobado. Cámbielo en la propia oportunidad.',
          },
          large_above_approved: { message: 'El Monto de la oportunidad supera su Monto Aprobado. Envíela de nuevo a aprobación.' },
          large_stage: { message: 'Esta oportunidad debe aprobarse antes de pasar a esta etapa.' },
          closed_won: {
            message: 'La oportunidad {{name}} está cerrada (Cerrada Ganada); solo se pueden editar su Descripción y su Próximo Paso.',
          },
          closed_lost: {
            message: 'La oportunidad {{name}} está cerrada (Cerrada Perdida); solo se pueden editar su Descripción y su Próximo Paso.',
          },
        },
      },
      VALIDATION_FAILED: {
        message: 'La Probabilidad (%) sigue a la etapa y no se puede fijar por separado. Omítala o mueva la oportunidad a la etapa que corresponda.',
        reasons: {
          submit_closed: { message: 'Una oportunidad cerrada no se puede enviar a aprobación.' },
          submit_under_line: { message: 'Una oportunidad de menos de {{amount}} no necesita aprobación.' },
          submit_pending: { message: 'Esta oportunidad ya está pendiente de aprobación.' },
          submit_approved: { message: 'Esta oportunidad ya está aprobada por {{approved}}; su Monto no lo supera.' },
          submit_other_pending: { message: 'Esta oportunidad tiene pendiente una aprobación de calificación o de cambio de estado. Envíela a aprobación cuando esa aprobación se resuelva.' },
        },
      },
    },
  },
  // The account-approval gate on a new order and a new contract (hotcrm#2981): names no account.
  sales_order_account_approval: {
    refusals: {
      VALIDATION_FAILED: {
        message: 'Esta cuenta aún no ha superado la aprobación de cuentas, por lo que no se puede crear un pedido. Pida al aprobador que la resuelva en la bandeja de aprobaciones y vuelva a intentarlo.',
        reasons: {
          account_rejected: { message: 'La aprobación de esta cuenta fue rechazada. Corrija los datos de la cuenta y reenvíela a aprobación.' },
        },
      },
    },
  },
  contract_account_approval: {
    refusals: {
      VALIDATION_FAILED: {
        message: 'Esta cuenta aún no ha superado la aprobación de cuentas, por lo que no se puede crear un contrato. Pida al aprobador que la resuelva en la bandeja de aprobaciones y vuelva a intentarlo.',
        reasons: {
          account_rejected: { message: 'La aprobación de esta cuenta fue rechazada. Corrija los datos de la cuenta y reenvíela a aprobación.' },
        },
      },
    },
  },
  opportunity_account_capability: {
    refusals: {
      VALIDATION_FAILED: {
        message: 'No se puede abrir una oportunidad para esta cuenta: su Capacidad Comercial es Solo Liquidación, por lo que está disponible para facturación y pagos, pero no se puede registrar negocio nuevo con ella. Elija otra cuenta o haga que reclasifiquen la cuenta como Completa primero.',
      },
    },
  },
  // The closed-won activation task's title (#2522); the private title names no deal.
  opportunity_promote_account: {
    texts: {
      activation_named: { message: 'Activar nuevo cliente de la oportunidad {{ opportunity }}' },
      activation_private: { message: 'Activar nuevo cliente (oportunidad privada)' },
      activation_untitled: { message: 'Activar nuevo cliente' },
    },
  },
  lead_automation: {
    texts: {
      follow_up_named: { message: 'Dar seguimiento al prospecto calificado: {{ lead }}' },
      follow_up_untitled: { message: 'Dar seguimiento al prospecto calificado' },
    },
    refusals: {
      RECORD_LOCKED: {
        message: 'Del prospecto convertido {{lead}} solo se pueden editar la Descripción y las Notas. Haga los cambios en los registros convertidos.',
        reasons: {
          convert_pending: {
            message: 'No se puede convertir el prospecto {{lead}}: su conversión aún espera aprobación. La conversión se habilita cuando un aprobador la autoriza; el campo Aprobación de Conversión del prospecto muestra en qué punto está.',
          },
          convert_rejected: {
            message: 'No se puede convertir el prospecto {{lead}}: su conversión fue rechazada. La conversión se habilita cuando un aprobador la autoriza; el campo Aprobación de Conversión del prospecto muestra en qué punto está.',
          },
        },
      },
    },
  },
  // The order's line lock, header amount lock (#2826), delete guard (#2862) and line fill (REQ-0010, hotcrm#2555).
  sales_order_workflow: {
    refusals: {
      RECORD_LOCKED: {
        message: 'El pedido {{order}} está Confirmado, así que ya no se pueden añadir, cambiar ni quitar sus líneas. Pulse «Volver a Borrador» para cambiarlas.',
        reasons: {
          completed: {
            message: 'El pedido {{order}} está Completado, así que ya no se pueden añadir, cambiar ni quitar sus líneas.',
          },
          cancelled: {
            message: 'El pedido {{order}} está Cancelado, así que ya no se pueden añadir, cambiar ni quitar sus líneas.',
          },
          in_approval: {
            message: 'El pedido {{order}} está En aprobación, así que ya no se pueden añadir, cambiar ni quitar sus líneas. Retire su aprobación para cambiarlas.',
          },
          amount_confirmed: {
            message: 'El pedido {{order}} está Confirmado, así que su importe ya no se puede cambiar. Pulse antes «Volver a Borrador».',
          },
          amount_completed: {
            message: 'El pedido {{order}} está Completado, así que su importe ya no se puede cambiar.',
          },
          amount_cancelled: {
            message: 'El pedido {{order}} está Cancelado, así que su importe ya no se puede cambiar.',
          },
          amount_in_approval: {
            message: 'El pedido {{order}} está En aprobación, así que su importe ya no se puede cambiar. Retire primero su aprobación.',
          },
          seller_confirmed: { message: 'El pedido {{order}} está Confirmado, así que su empresa vendedora ya no se puede cambiar. Pulse antes «Volver a Borrador».' },
          seller_completed: { message: 'El pedido {{order}} está Completado, así que su empresa vendedora ya no se puede cambiar.' },
          seller_cancelled: { message: 'El pedido {{order}} está Cancelado, así que su empresa vendedora ya no se puede cambiar.' },
          seller_in_approval: { message: 'El pedido {{order}} está En aprobación, así que su empresa vendedora ya no se puede cambiar. Retire primero su aprobación.' },
          delete_confirmed: {
            message: 'El pedido {{order}} está Confirmado, así que no se puede eliminar. Pulse antes «Volver a Borrador» o «Cancelar pedido».',
          },
          delete_completed: {
            message: 'El pedido {{order}} está Completado, así que no se puede eliminar: un pedido completado se conserva en el registro.',
          },
          delete_in_approval: {
            message: 'El pedido {{order}} está En aprobación, así que no se puede eliminar. Retire primero su aprobación.',
          },
          contract_in_approval: { message: 'El contrato del pedido {{order}} está En aprobación, así que las líneas del pedido ya no se pueden añadir, cambiar ni eliminar. Espere la aprobación del contrato o retírela.' },
          amount_contract_in_approval: { message: 'El contrato del pedido {{order}} está En aprobación, así que el importe del pedido ya no se puede cambiar. Espere la aprobación del contrato o retírela.' },
          seller_contract_in_approval: { message: 'El contrato del pedido {{order}} está En aprobación, así que la empresa vendedora del pedido ya no se puede cambiar. Espere la aprobación del contrato o retírela.' },
        },
      },
      VALIDATION_FAILED: {
        message: 'El pedido {{order}} tiene líneas, así que su Subtotal es la suma de sus líneas y no se puede escribir. Cambie las líneas en su lugar.',
      },
    },
  },
  sales_order_line_fill: {
    refusals: {
      VALIDATION_FAILED: {
        message: 'Escriba un Precio de Venta para esta línea, o elija un producto para tomar su precio de lista.',
      },
    },
  },
  // Which company may be named as the seller (hotcrm#3066).
  sales_order_seller_company: sellerCompanyRefusals,
  contract_seller_company: sellerCompanyRefusals,
  // A settled record takes back only the link a delete took from it (hotcrm#3192).
  opportunity_restored_link: restoredLinkRefusals,
  lead_restored_link: restoredLinkRefusals,
  // Which contract a person may link an order to (hotcrm#2917).
  sales_order_contract_link: {
    refusals: {
      VALIDATION_FAILED: {
        message: 'El contrato {{contract}} no se puede vincular a este pedido. Solo se puede elegir un Acuerdo Marco Activado de la misma cuenta: elija otro o deje Contrato vacío.',
      },
    },
  },
  sales_order_total_rollup: {
    refusals: {
      RECORD_LOCKED: {
        message: 'El pedido {{order}} está Confirmado, así que ya no se pueden añadir, cambiar ni quitar sus líneas. Pulse «Volver a Borrador» para cambiarlas.',
        reasons: {
          completed: {
            message: 'El pedido {{order}} está Completado, así que ya no se pueden añadir, cambiar ni quitar sus líneas.',
          },
          cancelled: {
            message: 'El pedido {{order}} está Cancelado, así que ya no se pueden añadir, cambiar ni quitar sus líneas.',
          },
          in_approval: {
            message: 'El pedido {{order}} está En aprobación, así que ya no se pueden añadir, cambiar ni quitar sus líneas. Retire su aprobación para cambiarlas.',
          },
        },
      },
    },
  },
  // An order with no contract is confirmed through its approval (hotcrm#3090).
  sales_order_approval_status: {
    refusals: {
      FORBIDDEN: {
        message: 'El pedido {{order}} no tiene contrato, así que se confirma mediante aprobación: pulse «Confirmar pedido» para enviarlo.',
        reasons: {
          insert: { message: 'Un pedido nuevo empieza como Borrador. Confírmelo cuando esté listo.' },
          in_approval: { message: 'El pedido {{order}} está En aprobación: su aprobación lo confirma o lo devuelve a Borrador. Para cambiarlo ahora, retire su aprobación.' },
          contract: { message: 'El pedido {{order}} está bajo un contrato y no necesita aprobación propia: pulse «Confirmar pedido».' },
          contract_pending: { message: 'El pedido {{order}} está bajo un contrato de pedido que aún no está aprobado. Espere la aprobación del contrato y luego confirme el pedido.' },
          contract_amount: { message: 'El precio total del pedido {{order}} difiere del valor de su contrato. Devuelva el contrato a Borrador, donde toma el importe del pedido, y vuelva a enviarlo a aprobación; luego confirme el pedido.' },
          contract_change: { message: 'El precio total del pedido {{order}} difiere del valor de su contrato activado. Envíe un cambio del contrato por este importe; el pedido se puede confirmar cuando se apruebe el cambio.' },
          contract_closed: { message: 'El pedido {{order}} está bajo un contrato de pedido Vencido o Terminado, así que no se puede confirmar.' },
          agreement_pending: { message: 'El pedido {{order}} se revisa con el acuerdo marco redactado a partir de él, que aún no está aprobado. Espere la aprobación del acuerdo y luego confirme el pedido.' },
        },
      },
    },
    texts: {
      submitted: { message: 'El pedido {{order}} necesita aprobación, así que se envió a aprobación en lugar de confirmarse. Su Motivo de aprobación indica por qué; una vez aprobado, queda confirmado.' },
    },
  },
};

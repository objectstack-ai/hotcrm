// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { ObjectTranslationData } from '@objectstack/spec/system';

import { activityActions } from './_shared';

/**
 * Español (es-ES) — `objects` translations for the CUSTOMER family:
 * the customer record itself — accounts and the people at them.
 *
 * Roster: `crm_account`, `crm_contact`.
 *
 * SPLIT AXIS (#1311): translation NAMESPACE first, then CRM DOMAIN FAMILY.
 * Everything that is not `objects` lives in `./app.ts`; `objects` — 69-78% of
 * every bundle — is one file per CRM domain family, and a detail object
 * follows its master. A new row goes in the file for ITS family, never in
 * whichever file is already open: that is how one file re-grows past the 70%
 * advisory band `pnpm hygiene` prints. Full rule and rationale:
 * `src/sales/translations/es-ES.ts`.
 */
export const customer: Record<string, ObjectTranslationData> = {
  crm_account: {
    label: 'Cuenta',
    pluralLabel: 'Cuentas',
    description: 'Empresas y organizaciones con las que mantenemos relación comercial',
    fields: {
      account_number: { label: 'Número de Cuenta' },
      registration_number: {
        label: 'Número de Registro',
        help: 'La identidad registrada de la contraparte, emitida por su propio registro gubernamental. No es el Número de Cuenta, que emitimos nosotros.',
      },
      commercial_capability: {
        label: 'Capacidad Comercial',
        help: 'Si se puede abrir nuevo negocio con esta cuenta. Las cuentas de Solo Liquidación siguen siendo utilizables para facturación y pagos, pero no se les puede vincular ninguna oportunidad nueva.',
        options: { full: 'Completa', settlement_only: 'Solo Liquidación' },
      },
      incumbent_vendor: { label: 'Proveedor Actual', help: 'El proveedor que actualmente atiende el gasto que perseguimos en esta cuenta.' },
      annual_purchasing_budget: { label: 'Presupuesto Anual de Compras', help: 'Lo que esta cuenta espera gastar con proveedores este año, no sus propios ingresos.' },
      payment_cycle: {
        label: 'Ciclo de Pago',
        options: { prepaid: 'Prepago', net_30: '30 días', net_60: '60 días', net_90: '90 días' },
      },
      approval_status: {
        label: 'Estado de Aprobación',
        help: 'En qué punto de su aprobación está esta cuenta. Una cuenta nueva comienza Pendiente y se decide en la bandeja de aprobaciones. Una cuenta creada por Convertir Prospecto no pasa por aprobación y queda vacía. Una cuenta rechazada puede corregirse y enviarse de nuevo con Reenviar a Aprobación.',
        options: { pending: 'Pendiente', approved: 'Aprobada', rejected: 'Rechazada' },
      },
      converted_from_lead_id: { label: 'Convertida desde Prospecto', help: 'El prospecto a partir del cual Convertir Prospecto creó esta cuenta. Solo lo escribe la conversión de prospectos.' },
      name: { label: 'Nombre de Cuenta', help: 'Nombre legal de la empresa u organización' },
      name_normalized: {
        label: 'Nombre de Cuenta (Normalizado)',
        help: 'Clave de coincidencia para la conversión de prospectos: el Nombre de Cuenta en minúsculas, sin espacios sobrantes y con los espacios internos reducidos a uno. Lo mantiene el hook account_protection — nunca lo edite directamente.',
      },
      type: {
        label: 'Tipo',
        // `former` is 'Former Customer' in account.object.ts; the `en` bundle
        // had truncated it to 'Former', and translating that truncation gave
        // a bare 'Anterior' — an adjective with no noun, next to three option
        // labels that are all nouns.
        options: { prospect: 'Prospecto', customer: 'Cliente', partner: 'Socio', former: 'Cliente Anterior' },
      },
      industry: { label: 'Industria' },
      annual_revenue: { label: 'Ingresos Anuales' },
      child_account_revenue: { label: 'Ingresos de Cuentas Hijas', help: 'Suma de los ingresos anuales de las cuentas hijas directas.' },
      number_of_employees: { label: 'Número de Empleados' },
      phone: { label: 'Teléfono' },
      website: { label: 'Sitio Web' },
      billing_address: { label: 'Dirección de Facturación' },
      billing_country: {
        label: 'País de Facturación',
        help: 'Derivado de la Dirección de Facturación — el país tal como se introdujo, sin espacios y en mayúsculas.',
      },
      territory: {
        label: 'Territorio',
        help: 'Derivado de la Dirección de Facturación — el territorio de ventas que usan las reglas de compartición. Las cuentas fuera de los territorios con equipo asignado son Otro.',
        options: { na: 'Norteamérica', emea: 'EMEA', other: 'Otro' },
      },
      office_location: { label: 'Ubicación de Oficina' },
      owner_id: { label: 'Propietario de Cuenta' },
      parent_account: { label: 'Cuenta Matriz', help: 'Empresa matriz en la jerarquía' },
      description: { label: 'Descripción' },
      is_active: { label: 'Activo' },
      customer_since: { label: 'Cliente Desde', help: 'El día en que la cuenta pasó a ser Cliente por primera vez. Se rellena automáticamente y después no cambia. Vacío si la cuenta ya era cliente antes de que HotCRM guardara esta fecha; un gerente de ventas o un administrador puede completarlo.' },
      customer_since_unknown: { label: 'Fecha de Cliente Desconocida', help: 'La cuenta fue cliente desde un día que HotCRM no conoce, así que Cliente Desde no se rellena automáticamente. Lo mantiene el hook account_customer_since: no lo edite directamente.' },
      last_activity_date: { label: 'Fecha de Última Actividad' },
      brand_color: { label: 'Color de Marca' },
      logo: { label: 'Logo de la Empresa' },
      tier: {
        label: 'Nivel de Cliente',
        options: {
          strategic: 'Estratégico', enterprise: 'Gran Empresa',
          mid_market: 'Mediana Empresa', smb: 'PYME',
        },
      },
      segment: {
        label: 'Segmento',
        options: {
          net_new: 'Cliente Nuevo', growth: 'Crecimiento',
          at_risk: 'En Riesgo', stable: 'Estable',
        },
      },
      health_score: {
        label: 'Índice de Salud',
        help: 'Indicador de salud mantenido por el CSM',
        options: {
          healthy: 'Saludable', watching: 'En Observación',
          at_risk: 'En Riesgo', churning: 'En Fuga',
        },
      },
    },
    _views: {
      all_accounts: {
        label: 'Todas las Cuentas', description: 'Lista maestra de cuentas con ingresos e industria',
        bulkActions: {
          delete: {
            label: 'Eliminar',
            confirmLabel: 'Eliminar',
            confirmText: '¿Eliminar {{count}} cuenta(s)? Irán a la papelera, donde un administrador puede restaurarlas.',
          },
          update_tier: {
            label: 'Actualizar nivel',
            confirmText: '¿Actualizar el nivel de {{count}} cuenta(s) a {{tier}}?',
            params: {
              tier: {
                label: 'Nivel de cliente',
              },
            },
          },
        },
      },
      account_gallery: { label: 'Galería de Cuentas', description: 'Vista de tarjetas con colores de marca' },
      account_map: { label: 'Mapa de Cuentas', description: 'Distribución geográfica de cuentas' },
      enterprise_accounts: { label: 'Cuentas Empresariales', description: 'Cuentas cuyo Nivel de Cliente es Gran Empresa' },
      my_accounts: { label: 'Mis Cuentas', description: 'Cuentas asignadas al usuario actual' },
      at_risk_accounts: { label: '⚠️ Cuentas en Riesgo' },
    },
    _sections: {
      basic: { label: 'Información Básica' },
      financials: { label: 'Datos Financieros' },
      business_profile: { label: 'Perfil de Negocio' },
      contact_info: { label: 'Información de Contacto' },
      ownership: { label: 'Propiedad y Estado' },
      branding: { label: 'Identidad de Marca' },
      system: { label: 'Sistema' },
      description: { label: 'Descripción' },
    },
    _actions: {
      ...activityActions,
      // Resubmit for Approval on a rejected account (#2979).
      resubmit_account_approval: {
        label: 'Reenviar a Aprobación',
        confirmText: '¿Enviar esta cuenta a aprobación de nuevo? Corrija primero lo que el aprobador rechazó; los gerentes de ventas la revisarán de nuevo.',
        successMessage: 'Enviada a aprobación de nuevo.',
      },
    },
  },
  crm_contact: {
    _validations: {
      // At least one name part (#2684).
      person_name_required: {
        message: 'Introduce un nombre o un apellido. Cualquiera de los dos puede contener el nombre completo.',
      },
    },
    label: 'Contacto',
    pluralLabel: 'Contactos',
    description: 'Personas asociadas a las cuentas',
    fields: {
      // Mismo juego de valores que `crm_lead.salutation` — tradúzcanse igual.
      salutation: { label: 'Título' },
      first_name: { label: 'Nombre' },
      last_name: { label: 'Apellido' },
      full_name: { label: 'Nombre Completo' },
      crm_account: { label: 'Cuenta' },
      email: { label: 'Correo Electrónico' },
      phone: { label: 'Teléfono' },
      mobile: { label: 'Móvil' },
      title: { label: 'Cargo' },
      department: {
        label: 'Departamento',
        options: {
          executive: 'Ejecutivo', sales: 'Ventas', marketing: 'Marketing',
          engineering: 'Ingeniería', support: 'Soporte', finance: 'Finanzas',
          hr: 'Recursos Humanos', operations: 'Operaciones',
        },
      },
      // Centro de compra (REQ-0004) — el mapa de la decisión. La etiqueta
      // inglesa es 'Buying Function' y no 'Buying Role': la regla
      // security-role-word reserva la palabra inglesa `role` en las
      // declaraciones (ADR-0090 D3). Esa regla sólo lee inglés y no alcanza
      // los paquetes de idioma, así que aquí va el término natural.
      buying_function: {
        label: 'Rol de Compra',
        options: {
          decision_maker: 'Decisor', economic_buyer: 'Comprador Económico',
          technical_evaluator: 'Evaluador Técnico', user: 'Usuario',
          influencer: 'Influenciador', gatekeeper: 'Guardián',
        },
      },
      attitude: {
        label: 'Actitud hacia Nosotros',
        options: {
          champion: 'Defensor', supportive: 'Favorable', neutral: 'Neutral',
          skeptical: 'Escéptico', blocker: 'Bloqueador',
        },
      },
      relationship_strength: {
        label: 'Fuerza de la Relación',
        options: {
          distant: 'Distante', acquaintance: 'Conocido', working: 'Relación de Trabajo',
          strong: 'Fuerte', trusted_advisor: 'Asesor de Confianza',
        },
      },
      owner_id: { label: 'Propietario de Contacto' },
      description: { label: 'Descripción' },
      is_primary: { label: 'Contacto Principal', help: '¿Es este el contacto principal de la cuenta?' },
      avatar: { label: 'Foto de Perfil' },
      mailing_address: { label: 'Dirección de Correo' },
      // Juego compartido con `crm_lead.lead_source` y
      // `crm_opportunity.lead_source` — los tres deben coincidir literalmente.
      lead_source: { label: 'Origen del Prospecto' },
      do_not_call: { label: 'No Llamar' },
      email_opt_out: { label: 'Excluir de Correos' },
      last_contacted_date: { label: 'Último contacto' },
    },
    _views: {
      all_contacts: { label: 'Todos los Contactos' },
      contact_directory: { label: 'Directorio de Contactos' },
      primary_contacts: { label: 'Contactos Principales' },
    },
    _sections: {
      identity: { label: 'Identidad' },
      account_info: { label: 'Cuenta y Cargo' },
      buying_centre: { label: 'Centro de Compra' },
      contact_info: { label: 'Información de Contacto' },
      mailing_address: { label: 'Dirección de Correo' },
      additional: { label: 'Información Adicional' },
      preferences: { label: 'Preferencias de Comunicación' },
    },
    _actions: {
      ...activityActions,
      mark_primary: {
        label: 'Marcar como Principal',
        confirmText: '¿Establecer este contacto como contacto principal de la cuenta?',
        successMessage: '¡Establecido como contacto principal!',
      },
      send_email: {
        label: 'Enviar Correo',
        description: 'Se envía a la dirección de correo de este contacto. Se pone en cola y luego se registra en la cronología del contacto.',
        params: {
          subject: { label: 'Asunto' },
          body: { label: 'Cuerpo' },
        },
        successMessage: 'Correo en cola para este contacto.',
        refusals: { VALIDATION_FAILED: { message: 'Este contacto no tiene dirección de correo, así que no se envió nada. Añade una dirección de correo al contacto y vuelve a enviar el correo.' } },
      },
      add_contact_to_campaign: {
        label: 'Añadir a Campaña',
        successMessage: '{{ result.output.campaignName }}: {{ result.output.addedCount }} agregado(s), {{ result.output.alreadyCount }} ya era(n) miembro(s).',
        params: {
          campaignId: { label: 'Campaña' },
        },
      },
    },
  },
};

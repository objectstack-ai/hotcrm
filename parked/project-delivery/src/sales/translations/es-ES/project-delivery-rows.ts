// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * PARKED (hotcrm#3214) — not built, not linted, not type-checked.
 *
 * The Project Delivery rows cut verbatim out of `appSurface` in
 * `src/sales/translations/es-ES/app.ts`: paste each back under the key
 * named above it. See `parked/project-delivery/README.md`.
 */
export const ParkedProjectDeliveryRows = {
  // → appSurface.apps
  apps: {
    crm_psa: {
      // The ids this package contributes into the Project Delivery app (#2316).
      navigation: {
        nav_account: { label: 'Cuentas' },
        nav_opportunity: { label: 'Oportunidades' },
        nav_contract: { label: 'Contratos' },
        nav_my_tasks: { label: 'Mis Tareas' },
      },
    },
  },
  // → appSurface.positions
  positions: {
    crm_project_director: {
      label: 'Director de proyectos',
      description: 'Dirige la entrega de proyectos: gestiona proyectos y consulta cada proyecto, parte de horas y gasto con su coste y margen.',
    },
    crm_pmo: {
      label: 'PMO',
      description: 'La oficina de gestión de proyectos: consulta el coste y margen de cada proyecto, mantiene las tarifas y gestiona proyectos.',
    },
    crm_project_manager: {
      label: 'Jefe de proyecto',
      description: 'Abre y gestiona proyectos, asigna personal según una tarifa y aprueba los partes de horas y gastos del equipo.',
    },
    crm_project_member: {
      label: 'Miembro del equipo de proyecto',
      description: 'Un consultor asignado a proyectos: registra horas y gastos en los proyectos en los que participa.',
    },
  },
  // → appSurface.permissions
  permissions: {
    project_manager: {
      label: 'Jefe de proyecto',
      description: 'Entrega: abre y gestiona proyectos, asigna personal según una tarifa, registra horas y gastos, y consulta cada cuenta, oportunidad y contrato.',
    },
    project_member: {
      label: 'Miembro del proyecto',
      description: 'Entrega: consulta los proyectos en los que participa y registra sus propios partes de horas y gastos, sin ver las tarifas de coste.',
    },
  },
};

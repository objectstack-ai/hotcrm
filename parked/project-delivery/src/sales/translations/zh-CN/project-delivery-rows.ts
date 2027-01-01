// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * PARKED (hotcrm#3214) — not built, not linted, not type-checked.
 *
 * The Project Delivery rows cut verbatim out of `appSurface` in
 * `src/sales/translations/zh-CN/app.ts`: paste each back under the key
 * named above it. See `parked/project-delivery/README.md`.
 */
export const ParkedProjectDeliveryRows = {
  // → appSurface.apps
  apps: {
    crm_psa: {
      // The ids this package contributes into the Project Delivery app (#2316).
      navigation: {
        nav_account: { label: '客户' },
        nav_opportunity: { label: '商机' },
        nav_contract: { label: '合同' },
        nav_my_tasks: { label: '我的任务' },
      },
    },
  },
  // → appSurface.positions
  positions: {
    crm_project_director: {
      label: '项目总监',
      description: '领导项目交付：负责项目，并可查看每个项目、工时单和费用及其成本与毛利。',
    },
    crm_pmo: {
      label: '项目管理办公室',
      description: '项目管理办公室：查看每个项目的成本与毛利，维护费率卡，并负责项目。',
    },
    crm_project_manager: {
      label: '项目经理',
      description: '立项并负责项目，按费率卡安排人员，审批团队的工时单和费用。',
    },
    crm_project_member: {
      label: '项目成员',
      description: '投入项目的顾问：在自己参与的项目上填报工时和费用。',
    },
  },
  // → appSurface.permissions
  permissions: {
    project_manager: {
      label: '项目经理',
      description: '交付：立项并负责项目，按费率卡安排人员，填报工时和费用，可查看每个客户、商机和合同。',
    },
    project_member: {
      label: '项目成员',
      description: '交付：查看自己参与的项目，填报自己的工时单和费用，看不到成本单价。',
    },
  },
};

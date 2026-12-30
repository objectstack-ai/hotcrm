// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { Field, type ObjectExtension } from '@objectstack/spec/data';

/**
 * Billing a project through Order to Cash (hotcrm#2621, phase 3 step 3a;
 * `docs/architecture/psa-module-plan.md`, *Phase 3*). One billing run is one
 * plan step: Prepare Billing (`../actions/billing.actions.ts`) puts a
 * project's approved billable time and expenses on a new step under the
 * project's order or contract, and finance records the invoice and the
 * payment as for any step.
 *
 * This module depends on Order to Cash for it (`module-split-plan.md`, item
 * 21), so the fields it adds to Order to Cash's step, and to the expense
 * module's expense, are this module's contributions (ADR-0130 D5): ⛔ never
 * a field written into `src/o2c/` or `src/expense/`. Disabled, Project
 * Delivery takes them with it; enabled again, the stored values return
 * (measured on 18.5.0 by the probe, hotcrm#2618, item 5).
 *
 * **The step's Project.** Any plan step may name a project, so a fixed-fee
 * project's steps, written by hand, show on its page as well as the steps
 * Prepare Billing makes. Optional, and written by whoever writes the step
 * (the rep, the manager, finance's sets read it). Its related list puts the
 * project's steps on the project page. ⛔ No column for it in Order to
 * Cash's own views: a column on a field another module contributes failed the
 * whole list while that module was disabled (objectstack#34901), and the
 * card keeps every view of every module off such a field.
 *
 * **The expense's billed-on step** (`ExpenseBilledOnField`, registered in the
 * one `crm_expense` entry of `./expense-project.extension.ts`: a package
 * extends an object once). Which step an approved billable expense
 * was billed on; empty while it is not billed. Nobody types it: it is
 * `readonly`, so a person's write of it is dropped by the platform and only
 * Prepare Billing (a script body, which writes as the system) stamps it.
 * Deleting the step clears it (objectstack#34899, carried since 18.6.0), so
 * the expense is billed again by the next run. Its twin on the time entry is
 * the time entry's own field (`../objects/time_entry.object.ts`). Hidden from
 * project members (`src/sales/profiles/project-member.profile.ts`).
 */
export const ExpenseBilledOnField = {
  crm_billing_milestone: Field.lookup('crm_billing_milestone', {
    label: 'Billed On',
    group: 'basic',
    readonly: true,
    description: 'The payment plan step this expense was billed on, filled in by Prepare Billing on the project.',
  }),
};

export const BillingExtensions: ObjectExtension[] = [
  {
    extend: 'crm_billing_milestone',
    place: [
      { list: 'crm_time_entry', columns: ['entry_date', 'owner_id', 'hours', 'bill_rate', 'bill_amount'] },
      { list: 'crm_expense.crm_billing_milestone', columns: ['name', 'owner_id', 'expense_date', 'category', 'amount'] },
    ],
    fields: {
      crm_project: Field.lookup('crm_project', {
        label: 'Project',
        group: 'basic',
        description: 'The project this step bills. Prepare Billing fills it on the step it makes.',
      }),
    },
  },
];

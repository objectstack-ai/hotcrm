// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/** Fields this module contributes to other packages' objects: the expense's project (hotcrm#2556) and the travel request's (hotcrm#2581). */
export { ExpenseProjectExtensions } from './expense-project.extension';

/** Where this module's projects sit among the tabs of the app's opportunity and order (hotcrm#2742). */
export { RecordTabPlacements } from './record-tabs.extension';

/** What billing a project through Order to Cash adds to the step and the expense (hotcrm#2621). */
export { BillingExtensions } from './billing.extension';

/** The Project column and the no-project entry of the expense module's approvals, as data its stack takes (hotcrm#3214). */
export { EXPENSE_NO_PROJECT_CONDITION, PsaExpenseAddOns } from './expense-add-ons';

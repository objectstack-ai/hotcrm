// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * PARKED (hotcrm#3214) — not built, not linted, not type-checked.
 *
 * Cut verbatim out of `src/sales/sharing/demo-staffing.ts`: the Project
 * Delivery consultant's `DemoOrgStaffing` row (paste it back at the end of
 * that array) and the `DemoProjectStaffing` table with its type (paste them
 * back after `DEV_ADMIN_KEY`). `scripts/demo-staff.ts` read the table; its
 * staffing step is parked beside this file. See
 * `parked/project-delivery/README.md`.
 */
import { DEV_ADMIN_KEY } from '../../../../../src/sales/sharing/demo-staffing';

export const ParkedConsultantRow = [
  // The Project Delivery consultant (maintainer ruling 2026-12-21, hotcrm#3028,
  // 7903867312, 「都按推荐」). Holds the Project Team Member position only. Staffed
  // on a demo project by `DemoProjectStaffing`, she books its hours and sends
  // last week's timesheet to the project's manager, the dev admin, who approves
  // it, so approved hours and cost reach the project and its dashboard. She owns
  // none of the routed book.
  {
    key: 'project_consultant',
    name: 'Clara Novak',
    email: 'consultant@objectos.ai',
    password: 'demo1234',
    positions: ['crm_project_member'],
    demonstrates:
      'the project_member set: books hours on the project she is staffed on, in her weekly ' +
      "timesheet, and sends it to the project's manager for approval.",
    mustRead: ['crm_project', 'crm_time_entry'],
  },
];

/**
 * One person on one seeded project, and the hours they book on it.
 *
 * ### Why the script writes this and the seed does not
 *
 * A project member names a person (`crm_project_member.person` is a `sys_user`
 * lookup), and a seed cannot name a user: the demo people are created by
 * `pnpm demo:staff` after the seed has loaded (see "Why this file is NOT
 * metadata" above, and the note at the top of `src/psa/data/psa.seed.ts`). So
 * the staffing and the hours are written by the script, through the data API,
 * as an administrator staffs a project in the app.
 *
 * ### Who books, and who approves
 *
 * The consultant books the hours (her row in {@link DemoOrgStaffing}, ruling
 * 7903867312 on hotcrm#3028); the dev admin is the project's manager, so a
 * timesheet she creates names the dev admin as its approver. Last week's
 * timesheet is submitted as her and approved as the dev admin through the
 * approvals door, never by a status write: the project's Labor Cost counts
 * approved timesheets only, so that approval is what puts a real Actual Cost,
 * Approved Hours and Budget Used on the Project Delivery dashboard. This
 * week's hours stay in a draft timesheet, which is what her My Week shows.
 *
 * The dev admin books nothing. Their own timesheet could not be approved on a
 * box with one administrator: the approval leaves out its submitter, and
 * nobody else could take it.
 *
 * Project and rate card are named by their ENGLISH seed name; the script finds
 * the zh-CN twin's name when the box seeded the Chinese story.
 */
export type DemoProjectMember = {
  /** The seeded project, by its English `name` (`src/psa/data/psa.seed.ts`). */
  readonly project: string;
  /** A {@link DemoOrgStaffing} `key`, or {@link DEV_ADMIN_KEY}. */
  readonly person: string;
  /** A `crm_project_member.responsibility` value. */
  readonly responsibility: string;
  /** The seeded rate card, by its English `name`, or `null` for none (hours cost nothing). */
  readonly rateCard: string | null;
  readonly billable: boolean;
  /**
   * Hours booked on each weekday of the current and the previous week, or `0`
   * for none. Booked by the person, signed in as themselves.
   */
  readonly hoursPerWeekday: number;
  /**
   * Whether last week's timesheet is submitted as the person and approved by
   * the project's manager through the approvals door.
   */
  readonly submitsLastWeek: boolean;
  /** What this row makes visible. Asserted to be non-empty. */
  readonly why: string;
};

export const DemoProjectStaffing: readonly DemoProjectMember[] = [
  // The manager first: a timesheet names as its approver the project manager of
  // the moment it is created, so the manager is staffed before anyone books.
  {
    project: 'Wayne Operations Module Rollout',
    person: DEV_ADMIN_KEY,
    responsibility: 'project_manager',
    rateCard: null,
    billable: false,
    hoursPerWeekday: 0,
    submitsLastWeek: false,
    why: "the project's manager, and so the approver of the consultant's timesheets",
  },
  {
    project: 'Wayne Operations Module Rollout',
    person: 'project_consultant',
    responsibility: 'consultant',
    rateCard: 'Consultant',
    billable: true,
    hoursPerWeekday: 7,
    submitsLastWeek: true,
    why:
      "the project's booked hours: last week's are approved, so the dashboard's Actual Cost, Approved " +
      'Hours and Budget Used read above zero, and this week\'s fill her My Week',
  },
  {
    project: 'Wayne Operations Module Rollout',
    person: 'finance_controller',
    responsibility: 'finance_partner',
    rateCard: null,
    billable: false,
    hoursPerWeekday: 0,
    submitsLastWeek: false,
    why: 'finance watches the cost and margin of the project it partners on; she books no hours',
  },
];

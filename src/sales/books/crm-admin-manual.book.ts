// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { defineBook } from '@objectstack/spec';

/**
 * The Admin Manual (#2327) — the go-live order, who sees whose records, where
 * every automated threshold lives, and how data comes in (#2329). Opened from
 * *Help*, and only by an administrator. The pages order themselves by their
 * `order:` frontmatter: the go-live checklist first, data import last.
 *
 * ## The audience is whoever may open Setup
 *
 * `{ systemPermission }` is enforced at the REST read layer (ADR-0046 §6.7): a
 * member without the capability gets 403 from `/meta/book/crm_admin_manual/tree`
 * and from `/meta/doc/crm_admin_*`, and the `type: 'doc'` entry in *Help* is not
 * served to them.
 *
 * `setup.access` is the platform's "Enter the Setup app shell", the gate of the
 * Setup app and of the platform's own Setup manual. Every administrator holds
 * it without being assigned a HotCRM set: the platform administrator through
 * `admin_full_access`, an organization's owner and admins through
 * `organization_admin` or `organization_admin_no_bypass`, which the platform
 * grants from the membership role. No HotCRM set carries it, so no position
 * opens the manual. The steps this manual describes are taken in Setup.
 *
 * ⛔ Not `{ permissionSet: 'system_admin' }`, which it was until #3105: one
 * named set opens a book to the holders of that set alone, no administrator
 * excepted, so the owner of a marketplace install was refused the go-live
 * checklist. Naming a platform capability also needs no swap in the SaaS
 * composition, which registers another admin set.
 *
 * Only `crm_admin_*` pages are claimed here, and no other book claims them, so
 * their effective audience is this one alone (§6.7 union).
 */
export const CrmAdminManual = defineBook({
  name: 'crm_admin_manual',
  label: 'HotCRM Admin Manual',
  description: 'Going live, access, every automated threshold and data import — for administrators.',
  icon: 'shield-check',
  order: 2,
  audience: { systemPermission: 'setup.access' },
  groups: [
    { key: 'admin', label: 'Administration', order: 1, include: 'crm_admin_*' },
  ],
});

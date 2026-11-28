// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { defaultRecordPageObject } from '@objectstack/spec/ui';

export type PickablePage = {
  name?: string;
  type?: string;
  object?: string;
  isDefault?: boolean;
  apps?: unknown;
  kind?: string;
  print?: unknown;
  slots?: Record<string, unknown>;
};

/** A page that declares `print` (`PageSchema.print`, an object): a print page. */
export const declaresPrint = (page: PickablePage): boolean =>
  page.print !== null && typeof page.print === 'object';

/**
 * The authored page a record of `object` opens on, picked the way the pinned
 * console's record route picks it (`usePageAssignment`, `@object-ui/react`
 * 19.0.0-next.2): the page scoped to the app the record opens in, then the
 * object's DEFAULT record page, then the first record page that does NOT
 * declare `print` (objectstack PR #35461). `null` means no authored page
 * applies, and the console draws the default record page it derives from the
 * object (`buildDefaultPageSchema`).
 *
 * The model is this repo's reading of the platform, kept beside the facts it
 * pins; the platform's own tests hold the hook itself.
 */
export const recordPageOpened = (pages: readonly PickablePage[], object: string, app?: string): PickablePage | null => {
  const candidates = pages.filter((p) => (p.type ?? 'record') === 'record' && p.object === object);
  if (app) {
    const scoped = candidates.find((p) => defaultRecordPageObject(p, app) === object);
    if (scoped) return scoped;
  }
  return candidates.find((p) => defaultRecordPageObject(p) === object) ?? candidates.find((p) => !declaresPrint(p)) ?? null;
};

/**
 * Where the print door renders `page` for a record of `object`
 * (`printPageUrl`, `@objectstack/service-print` 19.0.0-next.2): the record's
 * own route when the page is the object's default record page, else the
 * named-page route, `…/record/ID/page/NAME`, where the console opens the page
 * by name whatever the object falls back to.
 */
export const printRoute = (page: PickablePage, object: string): 'record' | 'named-page' =>
  defaultRecordPageObject(page) === object ? 'record' : 'named-page';

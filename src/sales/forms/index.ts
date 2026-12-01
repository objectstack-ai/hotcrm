// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * Sales (the app package) forms barrel.
 *
 * A `form` item is a named form with a consumer (ADR-0159): here, the public
 * Web-to-Lead form. Registration is file by file, like every other metadata
 * directory: a `*.form.ts` that never reaches this barrel is validated by
 * nothing and served by nothing. `src/service/forms/index.ts` is the service
 * package's half.
 */

export { WebToLeadForm } from './lead.form';

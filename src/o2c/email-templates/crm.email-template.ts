// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { EmailTemplateDefinition } from '@objectstack/spec/system';
import { bundle, type TemplateVariables } from '../../sales/email-templates/_bundle';
import { en } from './en';
import { zhCN } from './zh-CN';
import { jaJP } from './ja-JP';
import { esES } from './es-ES';

/** What each template reads, once for all four locales (`TemplateVariables`, hotcrm#2451). */
const VARIABLES: TemplateVariables = {
  'crm.invoice_request_to_invoice': [{ name: 'number' }],
  'crm.invoice_request_rejected': [{ name: 'number' }],
  'crm.invoice_registered': [{ name: 'invoice' }, { name: 'number' }],
};

/**
 * Order to Cash — every `sys_email_template` row this package's `notify`
 * nodes name (hotcrm#3060): four locale packs crossed with the two results of
 * the invoice request's approval (`invoice_request_approval`: approved, told
 * to Accounts Receivable; rejected, told to the requester) and the invoice
 * registered against a request (`invoice_registered_notice`, told to the
 * requester). `bundle()` comes along this module's edge into sales, as
 * `src/psa/email-templates/` takes it.
 */
export const O2cEmailTemplates: EmailTemplateDefinition[] = bundle({
  'en-US': en,
  'zh-CN': zhCN,
  'ja-JP': jaJP,
  'es-ES': esES,
}, VARIABLES);

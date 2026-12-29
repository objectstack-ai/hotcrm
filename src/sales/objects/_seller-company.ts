// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { Field, type Hook, type HookContext } from '@objectstack/spec/data';
import { F, P } from '@objectstack/spec';
import type { HookApi } from './_hook-api';

/**
 * The seller company of a document (hotcrm#3066): one implementation for the
 * quote, the order, the contract, the invoice request and the invoice. It lives
 * in the app package because three packages need it, and a module imports along
 * its edge into sales (AGENTS.md, rule 2 of the layout).
 *
 * The seller is a business unit of kind Company (`sys_business_unit`), and its
 * legal name and tax number are that unit's company profile (objectstack#44078).
 *
 * ## Which company sells
 *
 * The company the document belongs to (`owning_company_id`, written by the
 * platform), unless **Seller Company** names another one. An empty Seller
 * Company therefore means "the company this record belongs to", and that is what
 * a document of an organization with one company holds.
 *
 * ## When the field is filled, and shown
 *
 * It is filled where the company belongs to a group: a unit stands above it,
 * which is how the platform tells a group (`resolveGroupCoverage`,
 * `@objectstack/core`, and the group page of its docs). A company on its own is
 * the only seller there is, so nothing is filled, and `visibleWhen` shows the
 * field on no form and no page. Once filled it cannot be cleared
 * (`requiredWhen`), only changed.
 *
 * ⚠️ The rule the card asks for is "two companies or more", and no condition of
 * a field can read that: the platform tells it to the console alone
 * (`hasSeveralCompanies`), for its own Owning Company column. ⛔ Nothing here
 * counts units instead. The two answers differ in one place that the group page
 * names: a group being set up, which has its top unit and still one company.
 *
 * ## No effect on access (D5 of objectstack#43915)
 *
 * No permission set, sharing rule or record scope reads the seller. Who sees a
 * document follows its account, its owner and `owning_company_id`.
 */
const SELLER_HELD = P`previous != null && has(previous.seller_company) && !isBlank(previous.seller_company)`;
// Shown while it holds a company, and after a person empties it in Edit, so the
// refusal has a field to stand beside. ⚠️ `has(record.id)` comes first: a New form
// binds no `previous`, a condition that reads it there cannot be evaluated, and
// the form then SHOWS the field, with one company too (seen in the console).
const SELLER_SHOWN = P`(has(record.seller_company) && !isBlank(record.seller_company))
  || (has(record.id) && previous != null && has(previous.seller_company) && !isBlank(previous.seller_company))`;

/**
 * The lookup. `group` is the object's field group it sits in; `lock` is the
 * object's own lock, where it has one. It locks a seller that is there: an empty
 * one is still filled, on a contract imported as Activated, say, since the
 * platform holds the hook's own second write to the same rule.
 *
 * - The picker offers the units of kind Company; `sellerIsCompany` refuses a
 *   unit of another kind on save.
 * - `restrict`: a company named on a document is not deleted under it. It can
 *   be renamed and switched off.
 * - `relatedList: false`: the unit's page in Setup gains no list.
 */
export const sellerCompanyField = (group: string, lock?: ReturnType<typeof P>) => Field.lookup('sys_business_unit', {
  label: 'Seller Company',
  group,
  deleteBehavior: 'restrict',
  relatedList: false,
  allowCreate: false,
  trackHistory: true,
  lookupFilters: [{ field: 'kind', operator: 'eq', value: 'company' }],
  visibleWhen: SELLER_SHOWN,
  requiredWhen: SELLER_HELD,
  ...(lock ? { readonlyWhen: { dialect: 'cel' as const, source: `${SELLER_HELD.source} && (${lock.source})` } } : {}),
  description: 'The company that sells and is named as the seller. Filled with the company this record belongs to, or with the seller of the document it is made from. It does not change who can see or edit the record.',
});

/**
 * What the printed document names, on the two documents that are signed: the
 * quote and the contract.
 *
 * `seller_signed_name` / `seller_signed_tax_id` are the seller as signed: copied
 * from the company profile on the write that signs the document
 * (`createSellerCompanyHook`), and never changed after it, so a company renamed
 * later prints its old name on what it signed.
 *
 * `seller_name` / `seller_tax_id` are what the page prints: the signed copy;
 * before the signature the seller's profile, read live; without a chosen seller
 * the profile of the company the record belongs to; and for a record of no
 * company the organization's own name. A company with no legal name prints its
 * unit's name. The tax number is always the one of the company that is printed.
 *
 * All four are hidden: the page prints them, and no form or record page changes.
 * The page's blocks are `sellerHeaderLines` (`../pages/_seller-lines.ts`).
 */
export const sellerPrintFields = (group: string) => ({
  seller_signed_name: Field.text({
    label: 'Seller Name as Signed',
    group,
    maxLength: 255,
    readonly: true,
    hidden: true,
    description: "The seller's legal name when the document was signed. It does not change afterwards.",
  }),
  seller_signed_tax_id: Field.text({
    label: 'Seller Tax Number as Signed',
    group,
    maxLength: 80,
    readonly: true,
    hidden: true,
    description: "The seller's tax number when the document was signed. It does not change afterwards.",
  }),
  seller_name: Field.formula({
    label: 'Seller',
    group,
    returnType: 'text',
    hidden: true,
    expression: F`has(record.seller_signed_name) && !isBlank(record.seller_signed_name) ? record.seller_signed_name
      : !isBlank(record.seller_company.?legal_name.orValue(null)) ? record.seller_company.?legal_name.orValue(null)
      : !isBlank(record.seller_company.?name.orValue(null)) ? record.seller_company.?name.orValue(null)
      : !isBlank(record.owning_company_id.?legal_name.orValue(null)) ? record.owning_company_id.?legal_name.orValue(null)
      : !isBlank(record.owning_company_id.?name.orValue(null)) ? record.owning_company_id.?name.orValue(null)
      : record.organization_id.?name.orValue(null)`,
    description: 'The seller the printed document names.',
  }),
  seller_tax_id: Field.formula({
    label: 'Seller Tax Number',
    group,
    returnType: 'text',
    hidden: true,
    expression: F`has(record.seller_signed_name) && !isBlank(record.seller_signed_name) ? (has(record.seller_signed_tax_id) ? record.seller_signed_tax_id : null)
      : !isBlank(record.seller_company.?name.orValue(null)) ? record.seller_company.?tax_id.orValue(null)
      : record.owning_company_id.?tax_id.orValue(null)`,
    description: "The tax number of the seller the printed document names.",
  }),
});

/**
 * The seller is a company. The picker offers nothing else; this holds a write
 * past it. Judged on the write that names the unit, so a unit whose kind
 * changes later freezes no document. `conditional`, because a read through an
 * empty reference cannot be evaluated.
 */
export const sellerIsCompany = {
  name: 'seller_is_company',
  type: 'conditional' as const,
  severity: 'error' as const,
  message: 'Seller Company must be a business unit of kind Company.',
  when: P`has(record.seller_company) && record.seller_company != null`,
  then: {
    name: 'seller_is_company_check',
    type: 'cross_field' as const,
    fields: ['seller_company'],
    severity: 'error' as const,
    message: 'Seller Company must be a business unit of kind Company.',
    condition: P`has(record.seller_company.kind) && record.seller_company.kind != "company"
      && (previous == null || !has(previous.seller_company) || previous.seller_company != record.seller_company.id)`,
  },
};

/**
 * Fills Seller Company, and copies the seller onto the document it signs.
 *
 * **Filled** (where the company belongs to a group, above), when the write
 * names none:
 *   - on an invoice request from its order, else its contract; again when a
 *     person moves the request onto another order, or, without an order, onto
 *     another contract;
 *   - on an invoice from its invoice request, else its order, else its
 *     contract; once, since an issued invoice keeps the company whose tax number
 *     issued it;
 *   - on every other document, and where the source names no seller, with the
 *     company the record belongs to. The platform writes that company after
 *     every `beforeInsert` hook (objectstack `stampOwningCompanies`), so a new
 *     record is filled by a second write, `afterInsert`; a record saved before
 *     this field existed, on a person's next save.
 *
 * **Signed**: the write that moves a quote to Accepted, or a contract to
 * Activated, the two states that ask for the signed copy (`signed_copy`). That
 * write copies the seller's legal name (its unit's name where it has none) and
 * tax number onto the document.
 *
 * Priority 320, after every guard of the five objects has judged what the person
 * wrote. `runAs: 'system'`: the copy is written whatever the signer may read,
 * and the platform has already refused a source the writer cannot read. Every
 * read is one record by its id, pinned to the document's organization (AGENTS.md
 * rule 10).
 *
 * ⚠️ The handler runs body-only in the QuickJS sandbox (AGENTS.md, Tech Stack
 * rule 3): it reads the object from `ctx.object`, never from a closure.
 */
export function createSellerCompanyHook(objectName: string, hookName: string): Hook {
  return {
    name: hookName,
    object: objectName,
    events: ['beforeInsert', 'beforeUpdate', 'afterInsert'],
    priority: 320,
    runAs: 'system',
    description: "Fill Seller Company from the document this one is made from, else from the company the record belongs to; copy the seller's legal name and tax number onto a quote when it is accepted and onto a contract when it is activated.",
    handler: async (ctx: HookContext) => {
      const SOURCES: Record<string, string[]> = {
        crm_invoice_request: ['crm_sales_order', 'crm_contract'],
        crm_invoice: ['crm_invoice_request', 'crm_sales_order', 'crm_contract'],
      };
      const SIGNED: Record<string, string> = { crm_quote: 'accepted', crm_contract: 'activated' };
      type Row = Record<string, unknown>;
      const api = ctx.api as HookApi | undefined;
      const object = String(ctx.object ?? '');
      if (!api) return;
      // A reference arrives as an id, or expanded as `{ id }`.
      function refId(value: unknown): string {
        if (typeof value === 'string') return value;
        if (value && typeof value === 'object' && typeof (value as Row).id === 'string') return String((value as Row).id);
        return '';
      }
      const input = (ctx.input ?? {}) as Row;
      const previous = (ctx.previous ?? {}) as Row;
      const row = (ctx.event === 'afterInsert' ? ctx.result ?? {} : {}) as Row;
      const org = input.organization_id ?? previous.organization_id ?? row.organization_id;
      const inOrg = typeof org === 'string' && org ? { organization_id: org } : {};
      const unitOf = (id: string): Promise<Row | null | undefined> => api.object('sys_business_unit').findOne({
        where: { id, ...inOrg }, fields: ['id', 'name', 'legal_name', 'tax_id', 'parent_business_unit_id'],
      }) as Promise<Row | null | undefined>;
      const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
      const signature = (unit: Row): Row => ({
        seller_signed_name: text(unit.legal_name) || text(unit.name) || null,
        seller_signed_tax_id: text(unit.tax_id) || null,
      });
      const signedStatus = SIGNED[object];

      if (ctx.event === 'afterInsert') {
        const id = refId(row.id);
        const seller = refId(row.seller_company);
        const own = refId(row.owning_company_id);
        const signed = Boolean(signedStatus) && row.status === signedStatus;
        if (!id || (seller ? !signed : !own)) return;
        const unit = await unitOf(seller || own);
        if (!unit) return;
        const patch: Row = signed ? signature(unit) : {};
        if (!seller && refId(unit.parent_business_unit_id)) patch.seller_company = own;
        if (Object.keys(patch).length > 0) await api.object(object).update({ id, ...patch }, { where: { id } });
        return;
      }

      const held = refId(previous.seller_company);
      // A form sends the whole record: the stored seller sent back is no choice.
      const chosen = 'seller_company' in input && refId(input.seller_company) !== held;
      const inserting = ctx.event === 'beforeInsert';
      const person = Boolean(ctx.user?.id) && !ctx.session?.isSystem;
      const signing = !inserting && Boolean(signedStatus) && input.status === signedStatus && previous.status !== signedStatus;

      const source = (key: string): string => refId(key in input ? input[key] : previous[key]);
      const moved = (key: string): boolean => key in input && refId(input[key]) !== refId(previous[key]);
      const follows = object === 'crm_invoice_request' && !inserting && person
        && (moved('crm_sales_order') || (moved('crm_contract') && !source('crm_sales_order')));
      if (!chosen && (inserting || follows || (!held && person))) {
        let from = '';
        for (const key of SOURCES[object] ?? []) {
          const id = source(key);
          if (from || !id) continue;
          const found = await api.object(key).findOne({ where: { id, ...inOrg }, fields: ['id', 'seller_company'] });
          from = refId(found?.seller_company);
        }
        const own = refId(previous.owning_company_id);
        if (!from && !held && own) {
          const unit = await unitOf(own);
          if (refId(unit?.parent_business_unit_id)) from = own;
        }
        if (from) input.seller_company = from;
      }

      if (signing) {
        const seller = refId(input.seller_company) || held || refId(previous.owning_company_id);
        const unit = seller ? await unitOf(seller) : null;
        if (unit) Object.assign(input, signature(unit));
      }
    },
  };
}

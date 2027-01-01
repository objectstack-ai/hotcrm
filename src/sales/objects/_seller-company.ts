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
 * counts units instead. The two answers differ in three places:
 *   - a group being set up, with its top unit and still one company, shows the
 *     field;
 *   - two companies with no unit above them do not: each document prints its
 *     own company;
 *   - a document of no company does not either. The people of the head office
 *     stand at the top unit, which is no company, so what they create, unless
 *     from a document of a company (hotcrm#3067), belongs to none and prints
 *     the organization's name without a tax number. Once the document is given
 *     its company, the next save fills the seller.
 *
 * ## No effect on access (D5 of objectstack#43915)
 *
 * No permission set, sharing rule or record scope reads the seller. Who sees a
 * document follows its account and its owner.
 */
const SELLER_HELD = P`previous != null && has(previous.seller_company) && !isBlank(previous.seller_company)`;
// Shown while it holds a company, and after a person empties it in Edit, so the
// refusal has a field to stand beside. ⚠️ `has(record.id)` comes first: a New form
// binds no `previous`, a condition that reads it there cannot be evaluated, and
// the form then SHOWS the field, with one company too (seen in the console).
const SELLER_SHOWN = P`(has(record.seller_company) && !isBlank(record.seller_company))
  || (has(record.id) && previous != null && has(previous.seller_company) && !isBlank(previous.seller_company))`;

// Signed: the copy is there. Only the quote and the contract have the field.
const SIGNED_COPY = P`previous != null && has(previous.seller_signed_name) && !isBlank(previous.seller_signed_name)`;

/**
 * The lookup. `group` is the object's field group it sits in; `lock` is the
 * object's own lock, where it has one, read off `previous`: the state the record
 * WAS in decides, so the save that submits a contract may still name its seller.
 * It locks a seller that is there and, where the object `signs`, an empty one
 * beside a signed copy (a document of no company names the organization for
 * good). Any other empty one is still filled, on a contract imported as
 * Activated, say, since the platform holds the hook's own second write to the
 * same rule. ⚠️ The hook states the same locks (`LOCKED`): it runs before the
 * platform drops a locked value, so it would otherwise act on one.
 *
 * - The picker offers the active companies that stand below another unit, so
 *   neither the group's top unit nor a company that was switched off.
 *   `sellerIsCompany` refuses a unit of another kind on save, and the hook those
 *   two.
 * - The order has no `lock` here: `sales_order_workflow` locks its seller with
 *   its amount and lines.
 * - `restrict`: a company named on a document is not deleted under it. It can
 *   be renamed and switched off.
 * - `relatedList: false`: the unit's page in Setup gains no list.
 */
export const sellerCompanyField = (group: string, lock?: ReturnType<typeof P>, signs = false) => Field.lookup('sys_business_unit', {
  label: 'Seller Company',
  group,
  deleteBehavior: 'restrict',
  relatedList: false,
  allowCreate: false,
  trackHistory: true,
  lookupFilters: [
    { field: 'kind', operator: 'eq', value: 'company' },
    { field: 'active', operator: 'eq', value: true },
    { field: 'parent_business_unit_id', operator: 'ne', value: null },
  ],
  visibleWhen: SELLER_SHOWN,
  requiredWhen: SELLER_HELD,
  ...(lock ? { readonlyWhen: { dialect: 'cel' as const, source: `(${signs ? `(${SELLER_HELD.source}) || (${SIGNED_COPY.source})` : SELLER_HELD.source}) && (${lock.source})` } } : {}),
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
 * unit's name, and one of spaces only is none, as the signature reads it. The
 * tax number is always the one of the company that is printed.
 *
 * All four are hidden: the page prints them, and no form or record page changes.
 * The two signed values are off the timeline too (`fieldHistory: false`), where
 * every reader of the document would meet a field that no page shows. ⚠️ A write
 * that changes nothing else is still told there by the label: the second write
 * of a document that is created as signed (an import), when no seller is filled
 * with it. The platform has no switch for that.
 * The page's blocks are `sellerHeaderLines` (`../pages/_seller-lines.ts`).
 */
export const sellerPrintFields = (group: string) => ({
  seller_signed_name: Field.text({
    label: 'Seller Name as Signed',
    group,
    maxLength: 255,
    readonly: true,
    hidden: true,
    fieldHistory: false,
    description: "The seller's legal name when the document was signed. It does not change afterwards.",
  }),
  seller_signed_tax_id: Field.text({
    label: 'Seller Tax Number as Signed',
    group,
    maxLength: 80,
    readonly: true,
    hidden: true,
    fieldHistory: false,
    description: "The seller's tax number when the document was signed. It does not change afterwards.",
  }),
  seller_name: Field.formula({
    label: 'Seller',
    group,
    returnType: 'text',
    hidden: true,
    expression: F`has(record.seller_signed_name) && !isBlank(record.seller_signed_name) ? record.seller_signed_name
      : !isBlank(trim(record.seller_company.?legal_name.orValue(null))) ? trim(record.seller_company.?legal_name.orValue(null))
      : !isBlank(record.seller_company.?name.orValue(null)) ? record.seller_company.?name.orValue(null)
      : !isBlank(trim(record.owning_company_id.?legal_name.orValue(null))) ? trim(record.owning_company_id.?legal_name.orValue(null))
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
      : !isBlank(record.seller_company.?name.orValue(null))
        ? (isBlank(trim(record.seller_company.?tax_id.orValue(null))) ? null : trim(record.seller_company.?tax_id.orValue(null)))
      : isBlank(trim(record.owning_company_id.?tax_id.orValue(null))) ? null : trim(record.owning_company_id.?tax_id.orValue(null))`,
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
 *   - a source that names no seller stands for the company it belongs to;
 *   - on every other document, and where the source has neither, with the
 *     company the record belongs to. The platform writes that company after
 *     every `beforeInsert` hook (objectstack `stampOwningCompanies`), so a new
 *     record is filled by a second write, `afterInsert`, and the answer to the
 *     create carries what that write stored; a record saved before this field
 *     existed, on a person's next save. ⛔ Never on a document that is already
 *     signed: that would be a guess, and the seller of a contract is locked.
 *
 * **Refused** as a choice: the top unit of a group, which stands for the whole
 * group and is no company (the ruling objectstack#43915 / 8035626417, rule 1),
 * whoever writes it; and a company that is switched off, for a person. A
 * document whose own company, or whose source's seller, was switched off still
 * takes it.
 *
 * **Signed**: the write that moves a quote to Accepted, or a contract to
 * Activated, the two states that ask for the signed copy (`signed_copy`). That
 * write copies the seller's legal name (its unit's name where it has none) and
 * tax number onto the document, and for a document of no company the
 * organization's name, which is what it prints. The seller is the one the write
 * STORES: a contract's is locked by then, so another one sent along with the
 * signed copy is not what signs.
 *
 * **A predicate update** (`multi: true`) sends one payload for every record it
 * matches (ADR-0058 Addendum II D3, the note in `forecast.hook.ts`), so it fills
 * nothing, and one that would sign is refused: each document keeps the name of
 * its own seller.
 *
 * Priority 320, after every guard of the five objects has judged what the person
 * wrote. `runAs: 'system'`: the copy is written whatever the signer may read,
 * and the platform has already refused a source the writer cannot read. Every
 * read is one record by its id, or the units below one, pinned to the document's
 * organization (AGENTS.md rule 10).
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
    refusals: {
      VALIDATION_FAILED: {
        message: 'This business unit is the top unit of the group and is not a company. Choose one of the companies below it as the Seller Company.',
        status: 400,
        reasons: {
          switched_off: { message: 'This company is switched off, so it cannot be chosen as the Seller Company. Choose an active one.' },
        },
      },
      RECORD_LOCKED: {
        message: 'One update cannot sign several documents, because each keeps the name of its own seller. Accept each quote, or activate each contract, by itself.',
        status: 409,
      },
    },
    handler: async (ctx: HookContext) => {
      // The refusal envelope. ⚠️ Mirrored from `src/sales/objects/_refusal.ts` because a lowered
      // body has no module scope and `extractHookBody` THROWS on an import;
      // `test/refusal-envelope.test.ts` pins every copy against it.
      function refuse(
        message: string,
        code: string,
        status: number,
        userMessage: string = message,
      ): Error {
        const err = new Error(message) as Error & {
          code: string;
          status: number;
          userMessage: string;
        };
        err.code = code;
        err.status = status;
        err.userMessage = userMessage;
        return err;
      }
      const SOURCES: Record<string, string[]> = {
        crm_invoice_request: ['crm_sales_order', 'crm_contract'],
        crm_invoice: ['crm_invoice_request', 'crm_sales_order', 'crm_contract'],
      };
      // The state that signs, and the states of a document that is signed already.
      const SIGNED: Record<string, string> = { crm_quote: 'accepted', crm_contract: 'activated' };
      const PAST_SIGNATURE: Record<string, string[]> = { crm_quote: ['accepted'], crm_contract: ['activated', 'expired', 'terminated'] };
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
      const org = input.organization_id ?? previous.organization_id ?? row.organization_id ?? ctx.session?.organizationId;
      const inOrg = typeof org === 'string' && org ? { organization_id: org } : {};
      const unitOf = (id: string): Promise<Row | null | undefined> => api.object('sys_business_unit').findOne({
        where: { id, ...inOrg }, fields: ['id', 'name', 'legal_name', 'tax_id', 'kind', 'active', 'parent_business_unit_id'],
      }) as Promise<Row | null | undefined>;
      const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
      const signature = async (company: string): Promise<Row> => {
        const unit = company ? await unitOf(company) : null;
        const organization = !unit && typeof org === 'string' && org
          ? await api.object('sys_organization').findOne({ where: { id: org }, fields: ['id', 'name'] })
          : null;
        return {
          seller_signed_name: text(unit?.legal_name) || text(unit?.name) || text(organization?.name) || null,
          seller_signed_tax_id: text(unit?.tax_id) || null,
        };
      };
      /** `company` where it belongs to a group: the one that is filled as a seller. */
      const inGroup = async (company: string): Promise<string> =>
        (company && refId((await unitOf(company))?.parent_business_unit_id) ? company : '');
      const signedStatus = SIGNED[object];
      const person = Boolean(ctx.user?.id) && !ctx.session?.isSystem;

      if (ctx.event === 'afterInsert') {
        const id = refId(row.id);
        const seller = refId(row.seller_company);
        const own = refId(row.owning_company_id);
        const signed = Boolean(signedStatus) && row.status === signedStatus;
        if (!id) return;
        const patch: Row = signed ? await signature(seller || own) : {};
        const filled = seller ? '' : await inGroup(own);
        if (filled) patch.seller_company = filled;
        if (Object.keys(patch).length === 0) return;
        const saved = await api.object(object).update({ id, ...patch }, { where: { id } });
        // The create answers with this row. Without what the second write stored,
        // its `updated_at` is out of date at once, and a change sent with it is
        // refused as somebody else's (409 CONCURRENT_UPDATE).
        if (saved && typeof saved === 'object') {
          for (const key of [...Object.keys(patch), 'updated_at']) {
            if (key in (saved as Row)) row[key] = (saved as Row)[key];
          }
        }
        return;
      }

      const inserting = ctx.event === 'beforeInsert';
      const held = refId(previous.seller_company);
      const was = typeof previous.status === 'string' ? previous.status : '';
      // The objects' own locks, as `sellerCompanyField` is given them.
      const LOCKED: Record<string, boolean> = {
        crm_quote: was === 'accepted',
        crm_contract: was !== '' && was !== 'draft',
        crm_invoice_request: was !== '' && was !== 'draft' && was !== 'rejected' && was !== 'withdrawn',
      };
      const locked = !inserting && LOCKED[object] === true;
      const pastSignature = !inserting && (PAST_SIGNATURE[object] ?? []).includes(was);
      const signing = !inserting && Boolean(signedStatus) && input.status === signedStatus && was !== signedStatus;
      // One payload for several records: nothing below may be written into it.
      const bulk = !inserting && ctx.dispatch?.mode === 'per-row';
      if (bulk && signing) {
        throw refuse(
          'One update cannot sign several documents, because each keeps the name of its own seller. Accept each quote, or activate each contract, by itself.',
          'RECORD_LOCKED',
          409,
        );
      }

      // A form sends the whole record: the stored seller sent back is no choice.
      const named = refId(input.seller_company);
      let chosen = 'seller_company' in input && named !== held;
      // A locked record takes none. The platform drops one that replaces a seller;
      // where there is none, one is dropped here: anybody's on a document signed
      // without a company, whose copy names the organization, and a person's on a
      // record that is locked and not signed. A document signed before this
      // release has no copy, and whoever may still edit it may name its seller.
      if (chosen && locked && !bulk) {
        if (held) chosen = false;
        else if (pastSignature ? text(previous.seller_signed_name) !== '' : person) {
          chosen = false;
          input.seller_company = null;
        }
      }
      if (chosen && named) {
        const unit = await unitOf(named);
        // A unit of another kind is `sellerIsCompany`'s to refuse.
        if (unit?.kind === 'company') {
          if (person && unit.active === false) {
            throw Object.assign(refuse(
              'This company is switched off, so it cannot be chosen as the Seller Company. Choose an active one.',
              'VALIDATION_FAILED',
              400,
            ), { reason: 'switched_off' });
          }
          // The top unit of a group: nothing above it, and a company below it,
          // with a department between them or without.
          let level = refId(unit.parent_business_unit_id) ? [] : [named];
          for (let depth = 0; depth < 32 && level.length > 0; depth++) {
            const below = await api.object('sys_business_unit').find({
              where: { parent_business_unit_id: { $in: level }, ...inOrg }, fields: ['id', 'kind'], top: 1000,
            });
            if (below.some((child) => child.kind === 'company')) {
              throw refuse(
                'This business unit is the top unit of the group and is not a company. Choose one of the companies below it as the Seller Company.',
                'VALIDATION_FAILED',
                400,
              );
            }
            level = below.map((child) => refId(child.id)).filter((id) => id !== '');
          }
        }
      }
      if (bulk) return;

      const source = (key: string): string => refId(key in input ? input[key] : previous[key]);
      const moved = (key: string): boolean => key in input && refId(input[key]) !== refId(previous[key]);
      // The order and the contract of a request lock with the state it is in and
      // with the one it moves to (`REQUEST_LOCKED`): a move the platform drops
      // brings no other seller.
      const stays = locked || ('status' in input && !['draft', 'rejected', 'withdrawn'].includes(String(input.status)));
      const follows = object === 'crm_invoice_request' && !inserting && person && !stays
        && (moved('crm_sales_order') || (moved('crm_contract') && !source('crm_sales_order')));
      if (!chosen && (inserting || follows || (!held && person && !pastSignature))) {
        let from = '';
        for (const key of SOURCES[object] ?? []) {
          const id = source(key);
          if (from || !id) continue;
          const found = await api.object(key).findOne({ where: { id, ...inOrg }, fields: ['id', 'seller_company', 'owning_company_id'] });
          from = refId(found?.seller_company) || await inGroup(refId(found?.owning_company_id));
        }
        if (!from && (!held || follows)) from = await inGroup(refId(previous.owning_company_id));
        if (from) input.seller_company = from;
      }

      if (signing) {
        const seller = (locked ? held : '') || refId(input.seller_company) || held || refId(previous.owning_company_id);
        Object.assign(input, await signature(seller));
      }
    },
  };
}

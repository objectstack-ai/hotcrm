// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * **Seller Is Not the Owning Company** (hotcrm#3068): the documents whose
 * Seller Company is set and is not the company they belong to. One definition
 * for the quote, the order, the contract, the invoice request and the invoice,
 * because finance checks the same question on each.
 *
 * It judges nothing. A group may well sell through another of its companies, so
 * a row here is a document to look at, not an error. It reads the record the
 * reader already sees: no flag is stored and no permission changes.
 *
 * - `{ $field }` compares two fields of the same record, on the server. A
 *   document of no company that names a seller is listed: an empty company
 *   differs from any seller.
 * - ⛔ Do not drop the first rule. The second alone also lists the documents
 *   with no seller and no company, which is every document of an organization
 *   without a company.
 * - Where there is one company nobody is asked for a seller and none is filled
 *   (`../objects/_seller-company.ts`), so the list is empty.
 * - Newest first by `created_at`: the last document entered is the one that is
 *   still cheap to correct, whatever date it carries.
 */
export const sellerNotOwningCompanyView = (object: string, fields: { number: string; amount: string }) => ({
  name: 'seller_not_owning_company',
  type: 'grid' as const,
  label: 'Seller Is Not the Owning Company',
  userActions: { editInline: true },
  data: { provider: 'object' as const, object },
  columns: [
    { field: fields.number, width: 130, link: true, pinned: 'left' as const },
    { field: 'crm_account', width: 200 },
    { field: 'owning_company_id', width: 170 },
    { field: 'seller_company', width: 170 },
    { field: 'status', width: 130 },
    { field: fields.amount, width: 140, align: 'right' as const },
    { field: 'owner_id', width: 150 },
  ],
  filter: [
    { field: 'seller_company', operator: 'is_not_empty' as const },
    { field: 'seller_company', operator: 'not_equals' as const, value: { $field: 'owning_company_id' } },
  ],
  sort: [{ field: 'created_at', order: 'desc' as const }],
});

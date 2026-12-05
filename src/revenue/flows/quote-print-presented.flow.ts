// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { cel, P } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
type Flow = Automation.Flow;

/**
 * Quote printed → Presented (REQ-0008 phase 1, #2312).
 *
 * Printing a quote IS presenting it: the PDF `print_quote` produces is the
 * document the rep sends. So when that PDF is filed on a quote, a `draft` or
 * `in_review` quote moves to `presented`; a quote in any other state keeps it,
 * whatever is filed.
 *
 * ── Since 19.0.0-next.4: a print files nothing (objectstack#39076) ────────
 * Through 19.0.0-next.3 the print service filed the PDF on the quote, and that
 * write started this flow on every print. Since next.4 the print door answers
 * the PDF as a download and stores nothing, so a print alone no longer starts
 * this flow: the rep presents a printed quote with Mark Presented
 * (`mark_quote_presented`), or files the downloaded PDF under the quote's
 * attachments, which still starts it — the download keeps the name the
 * service gave the filed copy, `<quote name>.pdf`. The platform's release
 * note asks for the explicit action; the action is there, and this flow stays
 * for the filed copy until the maintainer decides otherwise (hotcrm#2943).
 *
 * ── Why a flow on `sys_attachment`, not a hook on `crm_quote` ─────────────
 * The archive writes ONE row the app can see — the `sys_attachment` that ties
 * the PDF to the quote — and never writes the quote, so no `crm_quote` hook
 * fires on a print. A hook on `sys_attachment` is refused by `defineStack`
 * ("Hook … references object 'sys_attachment' which is not defined in
 * objects", measured on 18.1.0): an app hooks only its own objects (ADR-0130
 * R4). A `record_change` flow on the platform object is accepted, and a status
 * flip is a flow's job in this repo anyway (AGENTS.md, "no workflow metadata
 * type").
 *
 * ── Which attachment is a print ───────────────────────────────────────────
 * `sys_attachment` carries no origin field: the service sets the parent, the
 * file name, the MIME type and the size, nothing that says "print". So the
 * flow recognises a print by the file name the service gives it. Since
 * 19.0.0-next.3 (objectstack#36801) a print with no `filename` — and
 * `print_quote` passes none — is named from the record's display name,
 * `crm_quote.name`: `<quote name>.pdf`. The start condition therefore admits
 * a PDF parented on a quote; `get_quote` reads the quote; `match_print` sets
 * `isPrint` when `file_name == <quote name> + ".pdf"` (an assignment sees the
 * trigger record, an edge condition only flow variables); and the edge into
 * `mark_presented` requires `isPrint` and a Draft or In Review status. Any
 * other PDF on the quote records a completed
 * run that changes nothing; a non-PDF records no run.
 *
 * The pre-19 name, `quote_print_page-<quote id>.pdf`, is still accepted, and
 * not for old prints (each fired its run when it was filed; the start is
 * `record-after-create`): it is the platform's own fallback today, used when
 * the quote's name leaves nothing after the platform cleans it (a name such
 * as `.pdf`). A PDF a person uploads under either name counts as a print,
 * which it is a copy of.
 *
 * INTERIM (maintainer, 2026-12-01, hotcrm#2600 option A), until
 * objectstack-ai/objectstack#38894 ships a print-origin marker on the
 * attachment; then key on that marker and delete the name match. ⛔ The match
 * deliberately does not restate the platform's name cleaning
 * (`defaultPrintFilename` in `@objectstack/service-print`), so a quote whose
 * name the platform changes is a KNOWN GAP: it prints and is filed, but stays
 * Draft / In Review. That is a name with a reserved character
 * (backslash / : * ? " < > | or a control character, each replaced), with
 * leading, trailing or repeated whitespace (trimmed and collapsed), leading
 * dots, a name ending in `.pdf` (that suffix dropped), or one longer than 100
 * characters (cut at 100). Mark it Presented by hand.
 *
 * ── What can still stop the move ──────────────────────────────────────────
 * `runAs: 'user'` (Metadata semantics rule 9): the move is the printing rep's
 * own write, under their own rights — the archive already required edit
 * access to the quote. Every rule on the quote judges it, deliberately:
 * `crm_contact` is `requiredWhen` the quote becomes `presented`, so printing a
 * quote with no contact still archives the PDF (the print answers 201) and the
 * move is refused with "Contact is required"; the quote keeps its status and
 * the refusal is in the flow's run history. ⛔ The flow does not restate that
 * gate as an edge: the object owns it, once.
 *
 * The discount approval (#2751) stops it the same two ways, and only there:
 * a quote over the discount line that no sales manager approved is refused by
 * `discount_approval_before_presented`, and a quote whose approval is still
 * pending is locked, so the printing rep's write is refused `RECORD_LOCKED`.
 * Either way the PDF is filed and the quote keeps its status. A quote at or
 * under the line, or approved for its discount, is presented as before.
 */
export const QuotePrintPresentedFlow: Flow = {
  name: 'quote_print_presented',
  label: 'Quote Printed → Presented',
  description: 'When a quote\'s printed PDF is filed on it, move a draft or in-review quote to Presented.',
  type: 'record_change',
  status: 'active',
  // The TRIGGERING USER, not `system` — the one record-change flow on `user`,
  // listed in `USER_IDENTITY_FLOWS` (`test/actions-flows-integrity.test.ts`)
  // with the reason: the print service archives only for a signed-in user
  // acting for themselves, so this flow always has one, and the move is the
  // printing rep's own write (Metadata semantics rules 9 and 11).
  runAs: 'user',
  variables: [
    // Bound by `match_print` on every run, so the edges read it unguarded.
    { name: 'isPrint', type: 'boolean', isInput: false, isOutput: false },
  ],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (PDF filed on a quote)',
      config: {
        objectName: 'sys_attachment',
        triggerType: 'record-after-create',
        // Any PDF on a quote: whether it is THIS quote's print needs the
        // quote's name, which only `get_quote` reads (`match_print` decides).
        condition: P`has(record.parent_object) && record.parent_object == "crm_quote"
          && has(record.parent_id) && has(record.file_name)
          && record.file_name.endsWith(".pdf")`,
      },
    },
    {
      id: 'get_quote',
      type: 'get_record',
      label: 'Get Quote',
      config: { objectName: 'crm_quote', filter: { id: cel`record.parent_id` }, outputVariable: 'quoteRecord' },
    },
    {
      // Is this PDF the quote's print? Read HERE because an assignment sees the
      // trigger record and an edge does not. Always bound, true or false.
      id: 'match_print',
      type: 'assignment',
      label: 'Is It the Print?',
      config: {
        assignments: {
          isPrint: cel`has(record.file_name) && has(record.parent_id)
            && ((has(vars.quoteRecord) && vars.quoteRecord != null && has(vars.quoteRecord.name)
                && string(record.file_name) == string(vars.quoteRecord.name) + ".pdf")
              || string(record.file_name) == "quote_print_page-" + string(record.parent_id) + ".pdf")`,
        },
      },
    },
    // Gateway only — the live predicates are on the out-edges `e3` / `e4`
    // (a `decision` node's own `config.condition` is never read).
    { id: 'unsent', type: 'decision', label: 'Draft or In Review?', config: {} },
    {
      // By id alone: the by-id update path binds ONLY the id, so the status
      // test lives on the edge above rather than in this filter.
      id: 'mark_presented',
      type: 'update_record',
      label: 'Mark Presented',
      config: { objectName: 'crm_quote', filter: { id: cel`record.parent_id` }, fields: { status: 'presented' } },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'get_quote', type: 'default' },
    { id: 'e2', source: 'get_quote', target: 'match_print', type: 'default' },
    { id: 'e2b', source: 'match_print', target: 'unsent', type: 'default' },
    {
      id: 'e3',
      source: 'unsent',
      target: 'mark_presented',
      type: 'conditional',
      label: 'Printed while Draft or In Review',
      condition: P`vars.isPrint == true && has(vars.quoteRecord) && has(vars.quoteRecord.status)
        && (vars.quoteRecord.status == "draft" || vars.quoteRecord.status == "in_review")`,
    },
    {
      // `e3`'s exact negation, so the two partition.
      id: 'e4',
      source: 'unsent',
      target: 'end',
      type: 'conditional',
      label: 'Not its print, or presented or settled',
      condition: P`!(vars.isPrint == true && has(vars.quoteRecord) && has(vars.quoteRecord.status)
        && (vars.quoteRecord.status == "draft" || vars.quoteRecord.status == "in_review"))`,
    },
    { id: 'e5', source: 'mark_presented', target: 'end', type: 'default' },
  ],
};

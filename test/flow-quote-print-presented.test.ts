// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import { StorageServicePlugin } from '@objectstack/service-storage';
import { bootOptions, signUpPerson, flowRuns, committedFile, type Person } from './helpers/verify-stack';
import { QUOTE_DISCOUNT_APPROVAL_PERCENT } from '../src/sales/objects/_thresholds';
import { PrintQuoteAction } from '../src/revenue/actions/quote.actions';
import { Quote } from '../src/revenue/objects/quote.object';
import artifact from '../objectstack.config';

type Rec = Record<string, any>;

/**
 * Printing a quote presents it (REQ-0008 phase 1, #2312): `quote_print_presented`
 * moves a draft or in-review quote to `presented` when the print service files
 * the quote's PDF, and does nothing for any other attachment or any other
 * status.
 *
 * The print service is not what this suite drives: it needs a browser. What
 * it leaves behind is one `sys_attachment` row, written AS the printing user,
 * parented on the quote. Its name was `<page>-<recordId>.pdf` up to 18.x
 * (`quote_print_page-<id>.pdf`, measured with `pnpm dev` and a local Chromium
 * on 18.1.0 and 18.3.0); since 19.0.0-next.3 (objectstack#36801) a print with
 * no `filename` is named from the record's display name, so a quote's PDF is
 * `<quote name>.pdf` (read from `defaultPrintFilename` in
 * `@objectstack/service-print`, #2600), and the old name is only the
 * platform's fallback for a name that cleans to nothing. The print files that PDF through the platform's server-side
 * attach verb (`attachFileAs` on the `file-attachments` service, which
 * `printRecordToFile` calls), as the user who printed. So each case attaches
 * through that same verb, as the rep, and reads the quote and the run history
 * afterwards.
 *
 * ### Why the verb and not the data door (#2440)
 *
 * This suite used to write the `sys_attachment` row itself, through the
 * handle's data door, naming a `sys_file` seeded for the rep. From 18.4.0 a
 * person's write may name in a lookup only a record they can read
 * (objectstack#29029), and a rep does not read `sys_file`, so that write is
 * refused (`reference_not_found` on the file) while the print itself still
 * works: the attach verb vouches for the one file it has just created. The
 * verb is the door the product uses, so the flow is proven against a real
 * attachment on both sides of that release.
 *
 * ### Why this suite boots its own stack
 *
 * The attach verb is `@objectstack/service-storage`'s, which `objectstack
 * serve` mounts in its always-on slate and the handle's lean boot does not
 * (the same reason `test/record-attachments-access.test.ts` gives). So this
 * file boots the app's own options plus that plugin, on a throwaway storage
 * root, and stops the stack when it is done.
 */

let verify: VerifyStack;
let storageRoot: string;
let rep: Person;
let manager: Person;
let accountId: string;
let contactId: string;
let k = 0;

beforeAll(async () => {
  storageRoot = mkdtempSync(join(tmpdir(), 'hotcrm-quote-print-'));
  const base = bootOptions();
  verify = await bootStack(artifact, {
    ...base,
    extraPlugins: [...(base.extraPlugins ?? []), new StorageServicePlugin({ local: { rootDir: storageRoot } })],
  });
  rep = await signUpPerson(verify, 'rep@quote-print.test', {
    name: 'Quote Print Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  // The bench `quote_discount_approval` routes to (#2751).
  manager = await signUpPerson(verify, 'manager@quote-print.test', {
    name: 'Quote Print Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  const [account] = await verify.seed('crm_account', [{ name: 'Quote Print Co', owner_id: rep.id }]);
  accountId = String(account!.id);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Paula', last_name: 'Print', email: 'paula@quote-print.test', crm_account: accountId, owner_id: rep.id,
  }]);
  contactId = String(contact!.id);
}, 120_000);

afterAll(async () => {
  await verify?.stop();
  if (storageRoot) rmSync(storageRoot, { recursive: true, force: true });
});

/** A quote of the rep's, seeded straight into `status` (an accepted one with its signed copy, #2317). */
const quote = async (status: string, withContact = true): Promise<string> => {
  const [row] = await verify.seed('crm_quote', [{
    name: `Print Quote ${++k}`, crm_account: accountId, owner_id: rep.id, status,
    ...(withContact ? { crm_contact: contactId } : {}),
    ...(status === 'accepted' ? { signed_copy: await committedFile(verify, rep.id) } : {}),
    quote_date: '2030-01-01', expiration_date: '2030-02-01',
  }]);
  return String(row!.id);
};

/**
 * A file attached to the quote by the rep, through the attach verb the print
 * calls: one `sys_file` the rep owns and one `sys_attachment` row on the
 * quote, written as the rep (every gate on the insert judges them, and the
 * row is stamped `uploaded_by` them). Returns the attachment's id.
 */
const attach = async (quoteId: string, fileName: string): Promise<string> => {
  const context = await verify.contextFor(rep.token);
  const attachments = verify.kernel.getService<Rec>('file-attachments');
  const attached = await attachments.attachFileAs({
    parentObject: 'crm_quote', parentId: quoteId, organizationId: context.tenantId ?? null,
    filename: fileName, mimeType: 'application/pdf', data: Buffer.from('%PDF-1.4\n'),
  }, context) as Rec;
  return String(attached.attachmentId);
};

/**
 * What the print service names the PDF it files for `quoteId` since
 * 19.0.0-next.3: the quote's name, plus `.pdf` (#2600). The names this suite
 * seeds (`Print Quote N`) are ones the platform leaves as they are.
 */
const printArchive = async (quoteId: string): Promise<string> =>
  `${String((await verify.rows('crm_quote', { id: quoteId }))[0]?.name)}.pdf`;

/** The pre-19 print name, still the platform's fallback for a name that cleans to nothing. */
const legacyArchive = (quoteId: string) => `quote_print_page-${quoteId}.pdf`;

const statusOf = async (quoteId: string): Promise<string> =>
  String((await verify.rows('crm_quote', { id: quoteId }))[0]?.status);

/**
 * The flow's runs for one attachment, once the first history row has landed:
 * the engine writes a finished run's row after the run returns.
 */
const landedRuns = (attachmentId: string) => vi.waitFor(async () => {
  const rows = await flowRuns(verify, 'quote_print_presented', attachmentId);
  expect(rows.length, `no quote_print_presented run recorded for ${attachmentId}`).toBeGreaterThan(0);
  return rows;
}, { timeout: 10_000, interval: 50 });

describe('quote_print_presented — printing presents an unsent quote', () => {
  it.each(['draft', 'in_review'])('moves a %s quote to presented when its PDF is filed', async (from) => {
    const id = await quote(from);
    const attachment = await attach(id, await printArchive(id));
    await landedRuns(attachment);
    expect(await statusOf(id)).toBe('presented');
  });

  it('a PDF under the pre-19 print name still presents a draft quote', async () => {
    const id = await quote('draft');
    await landedRuns(await attach(id, legacyArchive(id)));
    expect(await statusOf(id)).toBe('presented');
  });

  it('a quote with no contact keeps its status: the contact gate refuses the move (#1017)', async () => {
    // Measured on 18.1.0 with `pnpm dev`: the PDF is filed (the print answers
    // 201) and the move is refused, so the run records the failure and the
    // quote stays where it was. The flow does not restate the gate; the
    // object's `requiredWhen` decides.
    const id = await quote('in_review', false);
    const attachment = await attach(id, await printArchive(id));
    const [run] = await landedRuns(attachment);
    expect(run!.status).toBe('failed');
    expect(String(run!.error)).toMatch(/Contact/);
    expect(await statusOf(id)).toBe('in_review');
  });
});

describe('quote_print_presented — and nothing else', () => {
  it.each(['draft', 'in_review'])('a PDF a person uploads under another name leaves a %s quote as it is', async (from) => {
    const id = await quote(from);
    // Every PDF on a quote starts a run (only the quote's name says whether
    // it is the print); this one ends without a write.
    const [run] = await landedRuns(await attach(id, 'customer-redline.pdf'));
    expect(run!.status).toBe('completed');
    expect(await statusOf(id)).toBe(from);
  });

  it('an attachment that is not a PDF records no run at all', async () => {
    const id = await quote('in_review');
    const attachment = await attach(id, 'customer-redline.docx');
    // A start condition that does not hold records no run at all.
    expect(await flowRuns(verify, 'quote_print_presented', attachment)).toEqual([]);
    expect(await statusOf(id)).toBe('in_review');
  });

  it.each([
    ['its name', printArchive],
    ['the pre-19 name', async (id: string) => legacyArchive(id)],
  ])('a print archive named for ANOTHER quote (%s) changes nothing', async (_, name) => {
    const id = await quote('draft');
    const other = await quote('draft');
    const [run] = await landedRuns(await attach(id, await name(other)));
    expect(run!.status).toBe('completed');
    expect(await statusOf(id)).toBe('draft');
    expect(await statusOf(other)).toBe('draft');
  });

  it.each(['presented', 'accepted', 'rejected', 'expired'])('a reprint of a %s quote keeps its status', async (status) => {
    const id = await quote(status);
    const attachment = await attach(id, await printArchive(id));
    const [run] = await landedRuns(attachment);
    expect(run!.status).toBe('completed');
    expect(await statusOf(id)).toBe(status);
  });
});

/**
 * The discount approval's gate on the move to Presented holds on the print
 * path too (#2751, ruling 7157473292 item 6): printing is the rep's own save,
 * so a quote over the discount line that no sales manager approved is refused
 * by `discount_approval_before_presented`, and one whose approval is pending
 * is refused by the approval's lock. The PDF is filed either way.
 */
describe('quote_print_presented — a quote over the discount line is presented only once approved', () => {
  const OVER = QUOTE_DISCOUNT_APPROVAL_PERCENT + 10;

  /** A rep's draft quote over the line, written as the rep so its flows run. */
  const overQuote = async (): Promise<string> => {
    const row = await verify.hooks.run('crm_quote', 'insert', {
      name: `Print Quote ${++k}`, crm_account: accountId, crm_contact: contactId, owner_id: rep.id, status: 'draft', discount: OVER,
      quote_date: '2030-01-01', expiration_date: '2030-02-01',
    }, { as: rep.token });
    return String((row as Rec).id);
  };
  const pendingRequest = async (id: string): Promise<Rec> => {
    await verify.actions.run('crm_quote', 'submit_quote_for_review', { as: rep.token, recordId: id });
    return vi.waitFor(async () => {
      const [request] = await verify.rows('sys_approval_request', { object_name: 'crm_quote', record_id: id, status: 'pending' });
      expect(request, 'no pending discount approval').toBeTruthy();
      expect(request!.process_name).toBe('flow:quote_discount_approval');
      return request!;
    }, { timeout: 15_000, interval: 100 });
  };

  it('a Draft over the line that was never approved keeps Draft: the gate refuses the move', async () => {
    const id = await overQuote();
    const [run] = await landedRuns(await attach(id, await printArchive(id)));
    expect(run!.status).toBe('failed');
    expect(await statusOf(id)).toBe('draft');
  });

  it('a quote whose approval is pending keeps In Review: the lock refuses the move', async () => {
    const id = await overQuote();
    await pendingRequest(id);
    const [run] = await landedRuns(await attach(id, await printArchive(id)));
    expect(run!.status).toBe('failed');
    expect(String(run!.error)).toMatch(/RECORD_LOCKED|locked/);
    expect(await statusOf(id)).toBe('in_review');
  });

  it('once a sales manager approves, printing presents it', async () => {
    const id = await overQuote();
    const request = await pendingRequest(id);
    const res = await verify.apiAs(manager.token, 'POST', `/approvals/requests/${request.id}/approve`, { comment: 'ok' });
    expect(res.status, await res.clone().text()).toBe(200);
    await vi.waitFor(async () => expect((await verify.rows('crm_quote', { id }))[0]?.approved_discount).toBe(OVER), { timeout: 15_000, interval: 100 });
    await landedRuns(await attach(id, await printArchive(id)));
    expect(await statusOf(id)).toBe('presented');
  });
});

/**
 * The file-name half of #2600, cured by the platform: `print_quote` passes no
 * `filename`, so the print service names the PDF from the quote's display
 * field, which is its name — `<quote name>.pdf` since 19.0.0-next.3. These
 * two facts are this repo's; the naming rule is the platform's.
 */
describe('print_quote — a printed quote is named by the quote', () => {
  it('the print action leaves the file name to the platform', () => {
    expect(PrintQuoteAction.bodyExtra).not.toHaveProperty('filename');
  });

  it("the quote's display field is its name", () => {
    expect(Quote.nameField).toBe('name');
  });
});

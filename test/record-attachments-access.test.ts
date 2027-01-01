// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import { StorageServicePlugin } from '@objectstack/service-storage';
import { bootOptions, signUpPerson, type Person } from './helpers/verify-stack';
import artifact from '../objectstack.config';

/**
 * A sales rep reaches the attachments of the quotes they can read, and of no
 * other (#2029), and uploads and deletes only where they can edit the record
 * (#2038).
 *
 * ### What was wrong
 *
 * Measured on a fresh `pnpm dev` box (`@objectstack/*` 17.7.0), signed in as
 * `na.rep` (`sales_rep` + `na_sales_team`): the quote's Attachments tab said
 * "You don't have access to these attachments.", `GET /api/v1/data/sys_attachment`
 * answered 403 `PERMISSION_DENIED`, and an upload to a quote the rep can edit
 * answered the same 403. Every other demo persona got the same answer; only
 * the platform admin saw the panel. `sys_attachment` is an object like any
 * other, the platform's member baseline names it nowhere, and no permission
 * set of this app granted it, although a comment said none had to.
 *
 * ### The two halves this file measures together
 *
 * Whether a person may open the panel at all is this app's: the
 * `sys_attachment` grant on their permission set (canonical note on
 * `enable.files` in `src/sales/objects/index.ts`). Which attachments it then
 * lists is the platform's: `service-storage` intersects every read with the
 * parent records the caller can read. So the fixture puts one attachment on a
 * quote shared with the rep and one on a quote they cannot reach, and asserts both sides.
 *
 * ### Uploads and deletes (#2038)
 *
 * The grant carries upload and delete beside the read. Where they take is the
 * platform's parent gate again: an upload is admitted only where a by-id update
 * of the parent would be, and a delete only from the file's uploader or a
 * person whose update of the parent would be (objectstack-ai/objectstack#24549,
 * in 18.1.0). Until that release the two bits were held back, because the gate
 * did not yet give that answer. So the fixture adds a case the rep owns, which
 * they read and may not edit (`sales_rep` holds no edit on `crm_case`), and the
 * write cases assert both sides: the editable quote takes the rep's upload and
 * their deletes, the case and the unreachable quote refuse them. (Until
 * hotcrm#3087 the read-only parent was a contract; a rep edits contracts now.)
 *
 * The rep's upload goes through the panel's own door (#2440). Since 18.4.0
 * the panel completes its upload with `attachTo` and the server attaches the
 * file as the user in that call (`POST /api/v1/storage/upload/complete`),
 * because a person's write may name in a lookup only a record they can read
 * (objectstack#29029) and a rep does not read `sys_file`: the panel's old
 * second call, `POST /api/v1/data/sys_attachment` naming the file it had just
 * uploaded, is refused `reference_not_found` there. So the upload case makes
 * the panel's three calls: presign in the `attachments` scope, put the bytes,
 * complete with `attachTo`.
 *
 * ### Why this suite boots its own stack
 *
 * The parent-derived half lives in `@objectstack/service-storage`, which
 * `objectstack serve` mounts in its always-on slate and the handle's lean boot
 * does not. Without it every `sys_attachment` row would be readable by anyone
 * holding the grant, and this file could not tell "the rep's attachments" from
 * "every attachment". So it boots the app's own options plus that plugin, on a
 * throwaway storage root, and stops the stack when it is done.
 */

type AnyRec = Record<string, any>;

const SYS = { isSystem: true } as AnyRec;

let verify: VerifyStack;
let storageRoot: string;
/** The rep under test: the positions `pnpm demo:staff` gives `na.rep`. */
let rep: Person;
/** Fixture ids, by role. */
const id: Record<string, string> = {};

/** Insert as the system (the handle's `seed` door), returning the new row's id. */
const insert = async (object: string, doc: AnyRec): Promise<string> => {
  const [row] = await verify.seed(object, [doc]);
  return String(row?.id);
};

/**
 * A committed attachments-scope file, as the upload door leaves one. `owner`
 * is who uploaded it: since @objectstack 18.3.0 (service-storage 1fd68ea) the
 * `sys_attachment` write gate admits a caller only to a file they may open, so
 * a file the rep attaches is the rep's own upload, as it is in the console.
 */
const fileRow = (name: string, owner?: string) =>
  insert('sys_file', {
    key: `attachments/${name}`, name, mime_type: 'application/pdf', size: 1, scope: 'attachments', status: 'committed',
    ...(owner ? { owner_id: owner } : {}),
  });

/** The fields an Attachments-panel upload posts, for a record (a quote unless named). */
const attachmentOn = async (parentId: string, name: string, parentObject = 'crm_quote', owner?: string) => ({
  parent_object: parentObject, parent_id: parentId, file_id: await fileRow(name, owner),
  file_name: name, mime_type: 'application/pdf', size: 1,
});

beforeAll(async () => {
  storageRoot = mkdtempSync(join(tmpdir(), 'hotcrm-attachments-'));
  const base = bootOptions();
  verify = await bootStack(artifact, {
    ...base,
    extraPlugins: [...(base.extraPlugins ?? []), new StorageServicePlugin({ local: { rootDir: storageRoot } })],
  });

  rep = await signUpPerson(verify, 'rep@attachments.test', {
    name: 'Territory Rep', positions: ['crm_sales_rep', 'crm_na_sales_team'],
  });
  id.owner = await insert('sys_user', { name: 'Another Owner', email: 'owner@attachments.test' });

  // Two accounts the rep owns neither of: the US one reaches them through
  // `north_america_territory` (an `edit` share), the JP one does not. The
  // territory is derived from the address by `account_protection`, so it is
  // left unstated here.
  const account = (name: string, country: string) => insert('crm_account', {
    name, type: 'customer', is_active: true, owner_id: id.owner, billing_address: { country },
  });
  id.acct_US = await account('Attachments US Customer', 'US');
  id.acct_JP = await account('Attachments JP Customer', 'JP');

  const quote = (accountId: string, name: string) => insert('crm_quote', {
    name, crm_account: accountId, owner_id: id.owner, status: 'draft',
    quote_date: '2026-01-01', expiration_date: '2026-02-01',
  });
  id.quote_US = await quote(id.acct_US, 'Attachments US Quote');
  id.quote_JP = await quote(id.acct_JP, 'Attachments JP Quote');

  // A case the rep owns: `sales_rep` reads its own cases and holds no edit on
  // `crm_case`, so they may not update it (#2038).
  id.contact_US = await insert('crm_contact', {
    first_name: 'Ann', last_name: 'Attachments', email: 'ann@attachments.test', crm_account: id.acct_US, owner_id: id.owner,
  });
  id.case_own = await insert('crm_case', {
    subject: 'Attachments read-only parent', description: 'The parent a rep reads and may not edit.',
    crm_account: id.acct_US, crm_contact: id.contact_US, owner_id: rep.id, status: 'new', priority: 'medium', origin: 'web',
  });

  // One attachment on each quote and on the case, uploaded by its owner,
  // and a second one on the reachable quote for the parent-editor delete.
  const ownerFile = async (parentId: string, name: string, parentObject?: string) =>
    insert('sys_attachment', { ...(await attachmentOn(parentId, name, parentObject)), uploaded_by: id.owner });
  id.att_US = await ownerFile(id.quote_US, 'us-quote.pdf');
  id.att_US_other = await ownerFile(id.quote_US, 'us-quote-redline.pdf');
  id.att_JP = await ownerFile(id.quote_JP, 'jp-quote.pdf');
  id.att_case_own = await ownerFile(id.case_own, 'own-case.pdf', 'crm_case');

  // The boot backfill ran before this population existed. The sharing service
  // is a kernel service the handle does not front, so it is driven directly.
  const rules: AnyRec = verify.kernel.getService('sharingRules');
  await rules.evaluateRule('north_america_territory', SYS);

  // A quote is its own owner's (hotcrm#3069 part C): the territory rule hands
  // over the account, and the US quote reaches the rep by a share of its own.
  const shared = await verify.apiAs(await verify.signIn(), 'POST', `/data/crm_quote/${id.quote_US}/shares`, {
    recipientType: 'user', recipientId: rep.id, accessLevel: 'edit',
  });
  expect(shared.status, await shared.clone().text()).toBe(201);
}, 120_000);

afterAll(async () => {
  await verify?.stop();
  if (storageRoot) rmSync(storageRoot, { recursive: true, force: true });
});

/** The fixture's own labels for the `sys_attachment` rows a response carries. */
const fixtureLabels = (records: AnyRec[]): string[] => {
  const byId = new Map(Object.entries(id).map(([label, value]) => [value, label]));
  return records
    .map((r) => byId.get(String(r.id)))
    .filter((label): label is string => label !== undefined)
    .sort();
};

describe('the fixture discriminates (controls)', () => {
  it('the rep reads the US quote and not the JP one', async () => {
    // The parent-derived gate can only be seen if the parents differ in reach.
    expect(await verify.rows('crm_quote', { id: id.quote_US }, { as: rep.token })).toHaveLength(1);
    expect(await verify.rows('crm_quote', { id: id.quote_JP }, { as: rep.token })).toHaveLength(0);
  });

  it('the rep reads their case and may not update it', async () => {
    // The write cases tell "may edit the record" from "may read it" only if
    // one parent is readable and not editable.
    expect(await verify.rows('crm_case', { id: id.case_own }, { as: rep.token })).toHaveLength(1);
    const res = await verify.apiAs(rep.token, 'PATCH', `/data/crm_case/${id.case_own}`, { subject: 'Rewritten' });
    expect(res.status, await res.clone().text()).toBe(403);
  });
});

describe('a sales rep and the Attachments panel of a quote (#2029)', () => {
  it('lists the attachments of a quote they can read, and of no other', async () => {
    const res = await verify.apiAs(rep.token, 'GET', '/data/sys_attachment');
    const body = (await res.json()) as AnyRec;
    // Before #2029: 403 PERMISSION_DENIED, the panel's "You don't have access".
    expect(res.status, JSON.stringify(body)).toBe(200);
    expect(fixtureLabels(body.records ?? [])).toEqual(['att_US', 'att_US_other', 'att_case_own']);
  });
});

/** A call on the data door as the rep: its status and error code. */
const asRep = async (method: string, path: string, payload?: unknown) => {
  const res = await verify.apiAs(rep.token, method, path, payload);
  const body = (await res.json().catch(() => ({}))) as AnyRec;
  return { status: res.status, code: body.code as string | undefined, body };
};

/**
 * An upload from the Attachments panel, as the rep: the three calls the
 * console makes (`@object-ui/data-objectstack`'s upload adapter) — presign in
 * the `attachments` scope, put the bytes to the URL it answers, then complete
 * with `attachTo`, which attaches the file to the record as the rep in the
 * same call. Answers the completion's status and body.
 */
const panelUpload = async (parentObject: string, parentId: string, name: string) => {
  const bytes = Buffer.from('%PDF-1.4\n');
  const presigned = await asRep('POST', '/storage/upload/presigned', {
    filename: name, mimeType: 'application/pdf', size: bytes.byteLength, scope: 'attachments',
  });
  expect(presigned.status, JSON.stringify(presigned.body)).toBe(200);
  const { fileId, uploadUrl } = (presigned.body.data ?? presigned.body) as AnyRec;
  const put = await verify.raw(new URL(String(uploadUrl), 'http://localhost').pathname, {
    method: 'PUT', body: bytes, headers: { authorization: `Bearer ${rep.token}`, 'content-type': 'application/pdf' },
  });
  expect(put.status, await put.clone().text()).toBe(200);
  return asRep('POST', '/storage/upload/complete', { fileId, attachTo: { parentObject, parentId } });
};

describe('a sales rep uploads and deletes where they can edit the record (#2038)', () => {
  it('uploads to a quote they can edit, and deletes their own file', async () => {
    const posted = await panelUpload('crm_quote', id.quote_US, 'rep-upload.pdf');
    // Before #2038: 403 PERMISSION_DENIED, the grant was read only.
    expect(posted.status, JSON.stringify(posted.body)).toBe(200);
    const [mine] = await verify.rows('sys_attachment', { parent_id: id.quote_US, file_name: 'rep-upload.pdf' });
    expect(mine?.uploaded_by).toBe(rep.id);

    const deleted = await asRep('DELETE', `/data/sys_attachment/${mine!.id}`);
    expect(deleted.status, JSON.stringify(deleted.body)).toBe(200);
    expect(await verify.rows('sys_attachment', { id: mine!.id })).toHaveLength(0);
  });

  it("deletes another person's file on a quote they can edit", async () => {
    // The platform's rule, and the files-and-comments guide's: the uploader
    // and anyone who can edit the record delete a file.
    const res = await asRep('DELETE', `/data/sys_attachment/${id.att_US_other}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await verify.rows('sys_attachment', { id: id.att_US_other })).toHaveLength(0);
  });

  it('is refused an upload to a case they only read, and to a quote they cannot reach', async () => {
    // The rep holds create on sys_attachment, so the refusal is the platform's
    // parent gate, not the object gate.
    const parent = await asRep('POST', '/data/sys_attachment', await attachmentOn(id.case_own, 'stray-case.pdf', 'crm_case', rep.id));
    expect({ status: parent.status, code: parent.code }, JSON.stringify(parent.body)).toEqual({
      status: 403, code: 'ATTACHMENT_PARENT_ACCESS',
    });
    const quote = await asRep('POST', '/data/sys_attachment', await attachmentOn(id.quote_JP, 'stray-quote.pdf', 'crm_quote', rep.id));
    expect({ status: quote.status, code: quote.code }, JSON.stringify(quote.body)).toEqual({
      status: 403, code: 'ATTACHMENT_PARENT_ACCESS',
    });
    expect(fixtureLabels(await verify.rows('sys_attachment', { parent_id: id.case_own }))).toEqual(['att_case_own']);
    expect(fixtureLabels(await verify.rows('sys_attachment', { parent_id: id.quote_JP }))).toEqual(['att_JP']);
  });

  it("is refused a delete of another person's file where they cannot edit the record", async () => {
    // On the case they read: refused by name. On the quote they cannot
    // reach: the file is not there for them at all.
    const parent = await asRep('DELETE', `/data/sys_attachment/${id.att_case_own}`);
    expect({ status: parent.status, code: parent.code }, JSON.stringify(parent.body)).toEqual({
      status: 403, code: 'ATTACHMENT_DELETE_DENIED',
    });
    const quote = await asRep('DELETE', `/data/sys_attachment/${id.att_JP}`);
    expect({ status: quote.status, code: quote.code }, JSON.stringify(quote.body)).toEqual({
      status: 404, code: 'RECORD_NOT_FOUND',
    });
    expect(fixtureLabels(await verify.rows('sys_attachment', { id: { $in: [id.att_case_own, id.att_JP] } })))
      .toEqual(['att_JP', 'att_case_own']);
  });
});

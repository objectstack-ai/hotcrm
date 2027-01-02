// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ObjectQL } from '@objectstack/objectql';
import { SqliteWasmDriver } from '@objectstack/driver-sqlite-wasm';
import stack, { type AnyRec } from './helpers/composed-stack';
import { newRecordOf } from './helpers/record-dialog';

/**
 * A knowledge article's language is its author's choice, made by the time it is
 * published (#3125, the maintainer's ruling D of 2026-12-28): none is preset, a
 * draft may leave it empty, publishing needs it, and an article published
 * without one before the rule stays editable.
 */
const ORG = 'org_1';
const NAME = 'crm_knowledge_article';
const article = (((stack as AnyRec).objects ?? []) as AnyRec[]).find((o) => o.name === NAME)!;

describe('a knowledge article needs a language to be published (#3125)', () => {
  const opened: AnyRec[] = [];
  const open = async (driver: SqliteWasmDriver, def: AnyRec) => {
    const ql = (await ObjectQL.create({
      datasources: { default: driver },
      objects: { [NAME]: def } as never,
    })) as AnyRec;
    await ql.syncSchemas();
    opened.push(ql);
    return ql.createContext({ isSystem: true, tenantId: ORG }).object(NAME);
  };
  let articles: AnyRec;

  beforeAll(async () => {
    articles = await open(new SqliteWasmDriver({ filename: ':memory:' }), article);
  }, 60_000);
  afterAll(async () => {
    for (const ql of opened) await ql.close();
  });

  const stored = (id: string) => articles.findOne({ where: { id } });
  const languageRequired = {
    code: 'VALIDATION_FAILED',
    fields: [expect.objectContaining({ field: 'language', code: 'required' })],
  };

  it('presets no language on a new article, and stores a draft without one', async () => {
    expect(newRecordOf(article)).toEqual({ category: 'getting_started', status: 'draft', audience: 'public' });
    const draft = await articles.insert({ title: 'Draft', body: 'Text' });
    expect(await stored(draft.id)).toMatchObject({ status: 'draft', language: null });
  });

  it('refuses to publish a draft without a language, and publishes it with one', async () => {
    const draft = await articles.insert({ title: 'To publish', body: 'Text' });
    await expect(articles.update({ status: 'published' }, { where: { id: draft.id } })).rejects.toMatchObject(languageRequired);
    expect((await stored(draft.id)).status).toBe('draft');

    await articles.update({ status: 'published', language: 'zh_cn' }, { where: { id: draft.id } });
    expect(await stored(draft.id)).toMatchObject({ status: 'published', language: 'zh_cn' });
    await expect(articles.update({ language: null }, { where: { id: draft.id } })).rejects.toMatchObject(languageRequired);
  });

  it('refuses a row written straight as Published without a language, as an import writes it', async () => {
    await expect(articles.insert({ title: 'Imported', body: 'Text', status: 'published' })).rejects.toMatchObject(languageRequired);
  });

  it('leaves an article published without a language before the rule editable, and does not fill one in', async () => {
    const driver = new SqliteWasmDriver({ filename: ':memory:' });
    const before = structuredClone(article);
    delete before.fields.language.requiredWhen;
    const old = await (await open(driver, before)).insert({ title: 'Old', body: 'Text', status: 'published' });

    const after = await open(driver, article);
    await after.update({ body: 'Corrected' }, { where: { id: old.id } });
    expect(await after.findOne({ where: { id: old.id } })).toMatchObject({
      status: 'published', body: 'Corrected', language: null,
    });
  });
});

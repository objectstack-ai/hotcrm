// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { extractHookBody } from '@objectstack/cli/hook-body';
import { allHooks } from '../objectstack.composition';
import { phoneKey } from '../src/sales/objects/_phone-key';

/**
 * How a phone number is compared (#3276): one table of numbers, run through the
 * function as written and through the copy each hook ships in its body.
 */

const shipped = (hook: string): typeof phoneKey => {
  const { handler } = (allHooks as unknown as { name: string; handler: never }[]).find((h) => h.name === hook)!;
  const { source } = extractHookBody(handler, `hook '${hook}'`);
  const text = /function phoneKey\(raw\) \{[\s\S]*?return length < 7[^\n]*\n\s*\}/.exec(source)?.[0];
  expect(text, `${hook} ships no phoneKey`).toBeTruthy();
  return new Function(`${text}; return phoneKey;`)() as typeof phoneKey;
};

const MOBILE = '13800001234';
const BEIJING = '1012345678';
const SAME: [string, string, string[]][] = [
  ['a mainland mobile', MOBILE, [
    '13800001234', '138 0000 1234', '138-0000-1234', '+86 138 0000 1234', '+86-138-0000-1234', '(+86) 13800001234', '0086 13800001234', '008613800001234', '8613800001234', '86 138 0000 1234',
    '013800001234', '＋８６ １３８ ００００ １２３４', '１３８００００１２３４', 'tel:+8613800001234', '手机 13800001234', ' 13800001234 ',
  ]],
  ['a mobile with more behind it', MOBILE, ['13800001234 ext. 12', '13800001234转801', '13800001234, 13900001234', '13800001234/13900001234', '13800001234、13900001234', '13800001234；13900001234']],
  ['a Beijing landline', BEIJING, ['010-12345678', '(010) 12345678', '（010）12345678', '01012345678', '10 1234 5678', '+86 10 1234 5678', '+86 (0)10 1234 5678', '+86 010 1234 5678', '0086-10-12345678', '861012345678', '8601012345678']],
  ['its extensions', BEIJING, ['010-12345678-801', '010-12345678 801', '010-12345678(801)', '010-12345678（801）', '010-12345678转801', '010-12345678 轉801', '010-12345678 分机801', '010-12345678 x801', '010-12345678 ext 801', '010-12345678 Ext.801', '010-12345678#801', '010-12345678*801', '+86 10 1234 5678-801']],
  ['a three-digit area code, 8 digits', '57188881234', ['0571-88881234', '+86 571 8888 1234', '0571-88881234-12']],
  ['a three-digit area code, 7 digits', '9517654321', ['0951-7654321', '+86 951 765 4321', '0951-7654321-12']],
  ['a 400 number', '4001234567', ['400-123-4567', '4001234567', '400-123-4567-801']],
  ['a local number, with no area code', '12345678', ['12345678', '1234-5678']],
  ['a local number that begins with 86', '86123456', ['86123456', '8612-3456']],
  ['a US number with its country code', '+13105551234', ['+1 310 555 1234', '+1 (310) 555-1234', '001 310 555 1234', '+1-310-555-1234 x99']],
  ['a UK number', '+442079460958', ['+44 20 7946 0958', '+44 (0)20 7946 0958', '0044 20 7946 0958']],
  ['Hong Kong, Macau and Taiwan', '+85221234567', ['+852 2123 4567', '00852-21234567']],
  ['a Taiwan mobile, whose code begins with 88, not 86', '+886912345678', ['+886 912 345 678']],
  ['the shortest number compared', '1234567', ['1234567', '123 4567']],
  ['too short, or no number', '-', ['123456', '95588', '+86 95588', 'n/a', '-', 'ask reception', '+', '00', '0000000']],
  ['too long for one number', '-', ['13800001234 13900005678', '1234567890123456']],
];

describe.each([
  ['the function', () => phoneKey],
  ['the copy lead_duplicate_check ships', () => shipped('lead_duplicate_check')],
  ['the copy contact_integrity ships', () => shipped('contact_integrity')],
])('%s', (_name, of) => {
  it.each(SAME)('%s: %s', (_case, key, numbers) => {
    const fold = of();
    expect(Object.fromEntries(numbers.map((n) => [n, fold(n)]))).toEqual(Object.fromEntries(numbers.map((n) => [n, key])));
  });

  it('no value has no key', () => {
    expect([undefined, null, '', '  ', 13800001234].map((n) => of()(n))).toEqual([null, null, null, null, null]);
  });

  it('a US number never has the key of the mainland number with the same digits', () => {
    const fold = of();
    expect(fold('+1 310 555 1234')).not.toBe(fold('13105551234'));
    expect(fold('+1 380 000 1234')).not.toBe(fold('+86 138 0000 1234'));
    expect(fold('+1 010 1234 5678')).not.toBe(fold('010-12345678'));
  });
});

it('both hooks carry the function word for word', () => {
  const text = (file: string): string => {
    const source = readFileSync(new URL(`../src/sales/objects/${file}`, import.meta.url), 'utf8');
    return /function phoneKey\([\s\S]*?return length < 7[^\n]*\n\s*\}/.exec(source)![0].replace(/^\s+/gm, '');
  };
  expect(text('lead.hook.ts')).toBe(text('_phone-key.ts'));
  expect(text('contact.hook.ts')).toBe(text('_phone-key.ts'));
});

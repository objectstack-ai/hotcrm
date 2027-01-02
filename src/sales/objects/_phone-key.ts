// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The key two phone numbers are compared by (#3276): `phone_normalized` and
 * `mobile_normalized` on `crm_lead` and `crm_contact`.
 *
 * - A mainland China number is its national number, without `+86` / `0086` /
 *   `86` and without the 0 of the area code: `13800001234`, `1012345678`.
 * - A number that names another country keeps its country code and a `+`:
 *   `+13105551234`. ⛔ The `+` is load-bearing. `13105551234` without it has
 *   the shape of a mainland mobile, and would match one.
 * - Any other number is its digits. Its country is not known, so a US number
 *   typed as `1 310 555 1234` cannot be told from the mainland mobile.
 * - An extension is dropped, and so is a second number behind a comma, a
 *   semicolon or a slash.
 * - `null` for no value. `-` ({@link NO_PHONE_KEY}) for a value that is not a
 *   number to compare: fewer than 7 digits, or more than 15. ⛔ Not `null`:
 *   `phone_match_fill` reads the rows whose key is `null`, and would read those
 *   again every hour, in the place of rows it has yet to fill.
 *
 * ⛔ A hook cannot import this: its body ships without module scope
 * (`_refusal.ts` has the measurement). `lead.hook.ts` and `contact.hook.ts`
 * carry the function word for word, and `test/phone-key.test.ts` holds both to
 * this one and runs the same table of numbers through all three.
 */
export function phoneKey(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  // Full-width digits and signs, as a Chinese keyboard types them.
  let text = raw.replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).toLowerCase();
  const digits = (part: string): string => part.replace(/\D/g, '');
  // What follows a whole number is an extension or a second number.
  for (const mark of text.matchAll(/ext|x|分机|分機|内线|內線|转|轉|#|,|;|、|\//g)) {
    if (digits(text.slice(0, mark.index)).length < 7) continue;
    text = text.slice(0, mark.index);
    break;
  }
  const abroad = /^\D*\+|^\D*00/.test(text);
  // `+44 (0)20 …`: the 0 is for callers inside the country.
  if (abroad) text = text.replace(/\(0\)/, '');
  // A complete mainland number, mobile or area code and number, or nothing.
  const mainland = (number: string): string | undefined => {
    const national = number.replace(/^0/, '');
    return /^(1[3-9]\d{9}|(10|2\d)\d{8}|[3-9]\d{2}\d{7,8})$/.test(national) ? national : undefined;
  };
  const complete = (part: string): string | undefined => {
    const all = digits(part).replace(/^00+/, '');
    if (abroad) return all.startsWith('86') ? mainland(all.slice(2)) : undefined;
    return mainland(all) ?? (all.startsWith('86') ? mainland(all.slice(2)) : undefined);
  };
  let key = complete(text);
  if (key === undefined) {
    // `010-12345678-801`: an extension with no word before it.
    const tail = /^(.*\d)[\s)]*[-–—\s(*][\s(]*\d{1,6}[\s)]*$/.exec(text);
    if (tail) key = complete(tail[1]!);
  }
  if (key === undefined) {
    const all = digits(text);
    const number = abroad ? all.replace(/^0+/, '') : all;
    if (!abroad) key = number;
    else key = number.startsWith('86') ? number.slice(2).replace(/^0/, '') : `+${number}`;
  }
  const length = digits(key).length;
  return length < 7 || length > 15 ? '-' : key;
}

/** What a phone that cannot be compared is stored as. */
export const NO_PHONE_KEY = '-';

/** The help text of the four fields, one per source field. */
export const phoneKeyField = (source: 'Phone' | 'Mobile') => ({
  label: `${source} (Normalized)`,
  description: `Match key for the duplicate check: ${source} as digits, without an extension and without the country code of mainland China. Maintained by a hook, never edit directly.`,
  readonly: true,
  hidden: true,
  maxLength: 32,
  group: 'contact_info',
} as const);

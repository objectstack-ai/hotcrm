// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers/repo-root';

/**
 * `.github/labels.yml` — GitHub's 100-character description cap.
 *
 * The `label-sync` workflow applies the manifest only after it lands on
 * `main`, and GitHub rejects a label description over 100 characters with a
 * 422 ("description is too long (maximum is 100 characters)"). A too-long
 * description therefore passes every PR check and turns `Label Sync` red on
 * `main`, where it stays red on every later push: that is what a 106-character
 * `docs-en-only` description did from 2026-11-18 (#2857). This test moves the
 * refusal into PR CI.
 *
 * Parsed with a regex, like `labeler-config.test.ts`: the manifest is a flat
 * `- name: / color: / description:` list, and a YAML dependency here would be
 * one more reason the suite could be skipped.
 */

const MANIFEST = join(REPO_ROOT, '.github/labels.yml');
const GITHUB_DESCRIPTION_CAP = 100;

/** Strip one level of YAML scalar quoting. */
function unquote(raw: string): string {
  const v = raw.trim();
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) return v.slice(1, -1).replace(/\\"/g, '"');
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

/** label name → description, straight out of the manifest text. */
function parseLabelManifest(text: string): Map<string, string> {
  const labels = new Map<string, string>();
  let current: string | null = null;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '');
    const name = /^- name:\s*(.+)$/.exec(line);
    if (name) {
      current = unquote(name[1]);
      labels.set(current, '');
      continue;
    }
    const desc = /^\s+description:\s*(.*)$/.exec(line);
    if (desc && current) labels.set(current, unquote(desc[1]));
  }
  return labels;
}

/** GitHub counts characters, not bytes: `—` and CJK count as one each. */
const length = (s: string) => [...s].length;

function overCap(labels: Map<string, string>): string[] {
  return [...labels]
    .filter(([, d]) => length(d) > GITHUB_DESCRIPTION_CAP)
    .map(([n, d]) => `${n} (${length(d)} chars)`);
}

const labels = parseLabelManifest(readFileSync(MANIFEST, 'utf8'));

describe('.github/labels.yml', () => {
  it('parses into a non-trivial label set', () => {
    expect(labels.size, 'no labels parsed — the parser or the file shape changed').toBeGreaterThan(10);
    // A label the manifest gives a description, so a parser that stopped
    // reading descriptions cannot pass the cap check over empty strings.
    expect(labels.get('bug')).toBe("Something isn't working");
  });

  it(`every description fits GitHub's ${GITHUB_DESCRIPTION_CAP}-character cap`, () => {
    expect(
      overCap(labels),
      `label description(s) over ${GITHUB_DESCRIPTION_CAP} characters — GitHub refuses them and Label Sync fails on main`,
    ).toEqual([]);
  });

  it('refuses a description one character over the cap (guards the guard)', () => {
    const at = 'x'.repeat(GITHUB_DESCRIPTION_CAP);
    const parsed = parseLabelManifest(
      `- name: ok\n  color: "ededed"\n  description: "${at}"\n` +
        `- name: long\n  color: "ededed"\n  description: ${at}—\n`,
    );
    expect(overCap(parsed)).toEqual([`long (${GITHUB_DESCRIPTION_CAP + 1} chars)`]);
  });
});

// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers/repo-root';
import { releaseNotesFromChangelog, releaseNotesProblems } from '../scripts/lib/marketplace-release-notes.mjs';

/**
 * The release notes of the version being released lose nothing without saying
 * so (#2838, maintainer ruling ②, 2026-12-02).
 *
 * The listing and the GitHub Release read one text from `CHANGELOG.md`, capped
 * at 8,000 characters. 6.7.0's generated section would have shown 3 of its 27
 * entries, and 7.0.0's listing carried its `### Major Changes` alone: the
 * opening "Requires ObjectStack 19" paragraph and its 9 Minor and Patch entries
 * were dropped with no notice. Both were visible only as a log line of a dry
 * run the release procedure did not ask anyone to read.
 *
 * The first block is the check itself, on the version `package.json` names.
 * It runs in `pnpm test`, so the release PR, which writes that version and its
 * section, goes red until the section is rewritten for the listing
 * (`docs/RELEASE_STRATEGY.md`, Release Checklist). On any other PR it reads the
 * last release, already checked. `scripts/publish-marketplace.mjs` refuses on
 * the same answer before its first request, DRY_RUN included.
 */

const CHANGELOG = readFileSync(join(REPO_ROOT, 'CHANGELOG.md'), 'utf8');
const VERSION: string = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')).version;

describe('the version package.json names', () => {
  it('has a CHANGELOG.md section, so the check below reads something', () => {
    expect(
      releaseNotesFromChangelog(CHANGELOG, VERSION),
      `CHANGELOG.md has no non-empty ## ${VERSION} section: run \`pnpm changeset:version\`, which writes both.`,
    ).toBeDefined();
  });

  it('is published whole: not truncated, and no text dropped by a Major Changes section', () => {
    expect(
      releaseNotesProblems(CHANGELOG, VERSION),
      `The ${VERSION} listing would lose text without saying so. Rewrite the new section for the listing ` +
        '(docs/RELEASE_STRATEGY.md, Release Checklist step 4), then run ' +
        '`pnpm publish:marketplace:dry-run` and read its `release notes:` line.',
    ).toEqual([]);
  });
});

const entry = (headline: string, filler = 0) =>
  `- abc1234: **${headline}.** ${'Words of detail. '.repeat(filler)}`.trimEnd();

/** One `## version` section: the intro, then each `### title` with its entries. */
function section(version: string, intro: string, subsections: Array<[string, string[]]>): string {
  return [`## ${version}`, intro, ...subsections.map(([t, es]) => `### ${t}\n\n${es.join('\n')}`)]
    .filter(Boolean)
    .join('\n\n');
}

const changelog = (...sections: string[]) => `# Changelog\n\n${sections.join('\n\n')}\n`;

describe('the check', () => {
  it('passes a section that fits the cap whole', () => {
    const md = changelog(section('1.1.0', '', [['Patch Changes', [entry('One'), entry('Two')]]]));
    expect(releaseNotesProblems(md, '1.1.0', { cap: 400 })).toEqual([]);
  });

  it('refuses a section over the cap, and counts what the listing would omit', () => {
    const md = changelog(section('1.1.0', '', [['Patch Changes', [1, 2, 3, 4].map((n) => entry(`Change ${n}`, 8))]]));
    const problems = releaseNotesProblems(md, '1.1.0', { cap: 400 });
    expect(problems).toHaveLength(1);
    const omitted = releaseNotesFromChangelog(md, '1.1.0', { cap: 400 })!.omitted;
    expect(omitted).toBeGreaterThan(0);
    expect(problems[0]).toContain(`${omitted} ${omitted === 1 ? 'entry' : 'entries'} omitted`);
  });

  it('refuses a cut that drops no whole entry (an intro alone over the cap)', () => {
    const md = changelog(section('1.1.0', 'Intro words. '.repeat(60), []));
    expect(releaseNotesProblems(md, '1.1.0', { cap: 400 })).toHaveLength(1);
  });

  it('refuses a Major Changes section with Minor or Patch entries or an opening paragraph beside it (7.0.0)', () => {
    const md = changelog(
      section('2.0.0', '**Requires platform 19.**', [
        ['Major Changes', [entry('Moves to platform 19')]],
        ['Minor Changes', [entry('Quotes need approval')]],
        ['Patch Changes', [entry('Fix one'), entry('Fix two')]],
      ]),
    );
    const problems = releaseNotesProblems(md, '2.0.0');
    expect(problems).toHaveLength(1);
    for (const lost of ['its opening text', '### Minor Changes (1 entry)', '### Patch Changes (2 entries)']) {
      expect(problems[0]).toContain(lost);
    }
    // The drop is not a truncation: the notes fit the cap and omit nothing.
    expect(releaseNotesFromChangelog(md, '2.0.0')!).toMatchObject({ omitted: 0, truncated: false });
  });

  it('passes a major section whose reader text all sits under Major Changes, grouped by #### headings', () => {
    const md = changelog(
      section('2.0.0', '', [
        ['Major Changes', ['**Requires platform 19.**', '', '#### Sales', '', entry('Quotes need approval'), '', '#### Fixes', '', entry('Fix one')]],
      ]),
    );
    expect(releaseNotesProblems(md, '2.0.0')).toEqual([]);
    const text = releaseNotesFromChangelog(md, '2.0.0')!.text;
    for (const kept of ['Requires platform 19', '#### Sales', 'Quotes need approval', 'Fix one']) expect(text).toContain(kept);
  });

  it('does not count the span declaration as dropped text', () => {
    const md = changelog(
      section('2.0.0', 'First published release since 1.0.0: the 1.1.0 entries below apply too.', [
        ['Major Changes', [entry('Moves to platform 19')]],
      ]),
      section('1.1.0', '', [['Patch Changes', [entry('Fix one')]]]),
      section('1.0.0', '', [['Patch Changes', [entry('First')]]]),
    );
    expect(releaseNotesFromChangelog(md, '2.0.0')!.span).toEqual(['2.0.0', '1.1.0']);
    expect(releaseNotesProblems(md, '2.0.0')).toEqual([]);
  });

  it('reads the version being released only: an older section is not checked', () => {
    const md = changelog(
      section('2.0.1', '', [['Patch Changes', [entry('Fix three')]]]),
      section('2.0.0', '', [
        ['Major Changes', [entry('Moves to platform 19')]],
        ['Patch Changes', [entry('Fix one')]],
      ]),
    );
    expect(releaseNotesProblems(md, '2.0.1')).toEqual([]);
    expect(releaseNotesProblems(md, '2.0.0')).toHaveLength(1);
  });

  it('answers nothing for a version the changelog does not carry', () => {
    expect(releaseNotesProblems(changelog(section('1.0.0', '', [['Patch Changes', [entry('First')]]])), '9.9.9')).toEqual([]);
  });

  it('names what 7.0.0 dropped, on the real CHANGELOG.md', () => {
    const problems = releaseNotesProblems(CHANGELOG, '7.0.0');
    expect(problems).toHaveLength(1);
    for (const lost of ['its opening text', '### Minor Changes (1 entry)', '### Patch Changes (8 entries)']) {
      expect(problems[0]).toContain(lost);
    }
  });
});

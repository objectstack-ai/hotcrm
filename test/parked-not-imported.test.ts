// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

/**
 * ═══ Nothing the package builds or tests reads the parked Project Delivery code (hotcrm#3214) ═══
 *
 * Project Delivery left the package with no switch to put it back (maintainer,
 * 2026-12-30); its code is kept under `parked/project-delivery/` and takes no
 * part in the build. `tsconfig.json` excludes `parked/` and vitest reads
 * `test/**` only, but an import from `src/`, the two `objectstack.*.ts` roots,
 * `scripts/` or `test/` would pull a parked file back in through the import
 * graph. This pins that no such import exists.
 */

const REPO_ROOT = resolve(__dirname, '..');
const PARKED = join(REPO_ROOT, 'parked') + sep;
const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
// `from '…'`, `import '…'`, `import('…')`, `require('…')`, `export … from '…'`.
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"`])([^'"`\n]+)\1/g;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (SOURCE.test(name)) out.push(path);
  }
  return out;
}

function parkedImports(): string[] {
  const files = [
    ...['src', 'scripts', 'test'].flatMap((dir) => walk(join(REPO_ROOT, dir))),
    ...readdirSync(REPO_ROOT).filter((name) => /^objectstack\..*\.ts$/.test(name)).map((name) => join(REPO_ROOT, name)),
  ];
  const found: string[] = [];
  for (const file of files) {
    for (const match of readFileSync(file, 'utf8').matchAll(SPECIFIER)) {
      const specifier = match[2];
      const target = specifier.startsWith('.') ? resolve(dirname(file), specifier) : resolve(REPO_ROOT, specifier);
      if (target.startsWith(PARKED) || /(?:^|\/)parked\//.test(specifier)) {
        found.push(`${relative(REPO_ROOT, file)} -> ${specifier}`);
      }
    }
  }
  return found;
}

describe('the parked Project Delivery code is outside the package (hotcrm#3214)', () => {
  it('no file under src/, scripts/, test/ or an objectstack.*.ts root imports from parked/', () => {
    expect(parkedImports()).toEqual([]);
  });
});

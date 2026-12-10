// SPDX-License-Identifier: AGPL-3.0-only
// lw-chg-022 AC-5: no Rego source text in client sources, i18n catalogs or
// built client bundles. Patterns are assembled from parts so this test file
// does not match itself.
import { describe, expect, it } from 'vitest';
import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const clientDir = here;
const appDir = join(here, '../..');
const repoRoot = join(appDir, '../..');

const REGEXES: RegExp[] = [
  new RegExp('import' + '\\s+rego' + '\\.v1'),
  new RegExp('\\brego' + '\\.v1\\b'),
  new RegExp('\\bpackage\\s+(arch|policy|graph)\\b'),
  new RegExp('\\binput\\.(action|resource|principal)\\b'),
];

function matches(text: string): string | null {
  for (const re of REGEXES) {
    const m = text.match(re);
    if (m) return m[0];
  }
  return null;
}

async function collect(dir: string, exts: string[], out: string[]): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === 'dist') continue;
      await collect(p, exts, out);
    } else if (exts.some((x) => e.name.endsWith(x))) {
      out.push(p);
    }
  }
}

describe('lw-chg-022-opa-graph-policy-as-data AC-5', () => {
  it('[lw-chg-022-opa-graph-policy-as-data/AC-5] client sources carry no Rego text', async () => {
    const files: string[] = [];
    await collect(clientDir, ['.ts'], files);
    const offenders: string[] = [];
    for (const f of files) {
      const hit = matches(await readFile(f, 'utf8'));
      if (hit) offenders.push(`${f} :: ${hit}`);
    }
    expect(offenders).toEqual([]);
  });

  it('[lw-chg-022-opa-graph-policy-as-data/AC-5] i18n catalogs carry no Rego text (panel output is localized by code)', async () => {
    const files: string[] = [];
    await collect(join(appDir, 'public/i18n'), ['.json'], files);
    expect(files.length).toBeGreaterThanOrEqual(3);
    const offenders: string[] = [];
    for (const f of files) {
      const hit = matches(await readFile(f, 'utf8'));
      if (hit) offenders.push(`${f} :: ${hit}`);
    }
    expect(offenders).toEqual([]);
  });

  it('[lw-chg-022-opa-graph-policy-as-data/AC-5] built client bundles carry no Rego text', async () => {
    const bundles: string[] = [];
    const wsDist = join(appDir, 'dist');
    const rootDist = join(repoRoot, 'dist');
    for (const d of [wsDist, rootDist]) {
      let entries;
      try {
        entries = await readdir(d);
      } catch {
        continue; // bundle not built yet in this checkout; verify builds before test
      }
      for (const e of entries) {
        if (e.endsWith('.js')) bundles.push(join(d, e));
      }
    }
    const offenders: string[] = [];
    for (const f of bundles) {
      const s = await stat(f);
      if (s.size > 20 * 1024 * 1024) continue;
      const hit = matches(await readFile(f, 'utf8'));
      if (hit) offenders.push(`${f} :: ${hit}`);
    }
    expect(offenders).toEqual([]);
  });
});

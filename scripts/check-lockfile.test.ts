// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkLockfile, expectedTarball, parseLockfile, stripTrailingCommas } from './check-lockfile-lib.js';

const integrityA = 'sha512-' + 'A'.repeat(86) + '==';
const integrityB = 'sha512-' + 'B'.repeat(86) + '==';

function lock(entries: Record<string, string>): string {
  const body = Object.entries(entries)
    .map(([k, v]) => `    "${k}": ${v},`)
    .join('\n');
  return `{\n  "lockfileVersion": 2,\n  "workspaces": { "": { "name": "x" }, },\n  "packages": {\n${body}\n  },\n}\n`;
}

const pkg = (name: string, version: string, integrity = integrityA, url = expectedTarball(name, version)) =>
  `["${name}@${version}", "${url}", { "dependencies": {} }, "${integrity}"]`;

describe('check-lockfile', () => {
  it('parses trailing commas without touching strings', () => {
    expect(JSON.parse(stripTrailingCommas('{"a": "x,}", "b": [1, 2,],}'))).toEqual({ a: 'x,}', b: [1, 2] });
  });

  it('accepts public registry packages and workspace members', () => {
    const text = lock({
      zod: pkg('zod', '3.24.3'),
      '@scope/tool': pkg('@scope/tool', '1.0.0'),
      '@lw/core': '["@lw/core@workspace:packages/core"]',
    });
    expect(parseLockfile(text)).toHaveLength(3);
    expect(checkLockfile(text).problems).toEqual([]);
  });

  it('rejects a package resolved from another host', () => {
    const text = lock({ zod: pkg('zod', '3.24.3', integrityA, 'https://registry.example.com/zod/-/zod-3.24.3.tgz') });
    const { problems } = checkLockfile(text);
    expect(problems.some((p) => p.includes('host not allowed'))).toBe(true);
    expect(problems.some((p) => p.includes('tarball is'))).toBe(true);
  });

  it('rejects a tarball path that does not match the package', () => {
    const text = lock({ zod: pkg('zod', '3.24.3', integrityA, expectedTarball('zod', '9.9.9')) });
    expect(checkLockfile(text).problems.some((p) => p.includes('expected'))).toBe(true);
  });

  it('rejects missing or malformed integrity', () => {
    const text = lock({ zod: pkg('zod', '3.24.3', 'sha1-abc') });
    expect(checkLockfile(text).problems.some((p) => p.includes('integrity'))).toBe(true);
  });

  it('reports added and removed packages against a base', () => {
    const base = lock({ zod: pkg('zod', '3.24.3') });
    const head = lock({ zod: pkg('zod', '3.24.3'), ws: pkg('ws', '8.18.1') });
    const { problems, diff } = checkLockfile(head, base);
    expect(problems).toEqual([]);
    expect(diff?.added).toEqual(['ws@8.18.1']);
    expect(diff?.removed).toEqual([]);
  });

  it('fails when the same version changes its integrity', () => {
    const base = lock({ zod: pkg('zod', '3.24.3', integrityA) });
    const head = lock({ zod: pkg('zod', '3.24.3', integrityB) });
    const { problems, diff } = checkLockfile(head, base);
    expect(diff?.drifted).toEqual(['zod@3.24.3']);
    expect(problems.some((p) => p.includes('same version'))).toBe(true);
  });

  it('passes for the committed bun.lock', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..');
    const report = checkLockfile(readFileSync(join(root, 'bun.lock'), 'utf8'));
    expect(report.problems).toEqual([]);
  });
});

// SPDX-License-Identifier: AGPL-3.0-only
// L-02 guard: client sources must not call native alert(/confirm(/prompt(
// (test files excluded; comments stripped before matching).
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLIENT_DIR = fileURLToPath(new URL('..', import.meta.url));

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (full.endsWith('.ts')) yield full;
  }
}

describe('L-02 no native dialogs in client code', () => {
  it('alert(/confirm(/prompt( never appear outside comments and tests', () => {
    const offenders: string[] = [];
    for (const file of walk(CLIENT_DIR)) {
      if (file.endsWith('.test.ts')) continue;
      const src = readFileSync(file, 'utf8');
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      if (/\b(alert|confirm|prompt)\(/.test(stripped)) {
        offenders.push(relative(CLIENT_DIR, file));
      }
    }
    expect(offenders).toEqual([]);
  });
});

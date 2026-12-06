#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Fill empty tarball URLs in bun.lock with the canonical public-registry URL.
 *
 * Bun 1.4.4 writes "" to mean "default registry" and, on the next `bun add`, rewrites
 * existing URLs to empty as well. This project requires an explicit
 * https://registry.npmjs.org/... URL for every package (`bun run check:lockfile`).
 *
 * Usage (after `bun add` / `bun update` / `bun remove`):
 *   bun run lockfile:fill-urls
 *
 * Safe: only replaces an empty URL; never changes a non-empty URL or an integrity field.
 * Does not write the file when a slot cannot be filled.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fillEmptyTarballUrls } from './check-lockfile-lib.js';

const root = join(import.meta.dir, '..');
const file = join(root, 'bun.lock');
const before = readFileSync(file, 'utf8');
const result = fillEmptyTarballUrls(before);
if (result.problems.length > 0) {
  console.error('fill-lockfile-urls: FAILED');
  for (const p of result.problems) console.error(`  ${p}`);
  process.exit(1);
}
if (result.text !== before) writeFileSync(file, result.text);
console.log(`fill-lockfile-urls: filled ${result.filled.length} empty tarball URL(s)`);
if (result.filled.length > 0 && result.filled.length <= 20) {
  for (const ident of result.filled) console.log(`  ${ident}`);
}

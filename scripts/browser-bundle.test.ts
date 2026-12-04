// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Regression guard: the browser client bundle must never contain a require/import
 * of a Node builtin. A `node:*` specifier in the IIFE means node-only code leaked
 * into the browser graph (it crashes at load with "Dynamic require … not supported").
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { describe, expect, it } from 'vitest';

const root = join(fileURLToPath(import.meta.url), '..', '..');

describe('browser bundle', () => {
  it('contains no node: builtin require/import', async () => {
    const result = await esbuild.build({
      entryPoints: [join(root, 'apps/workspace/src/client/main.ts')],
      bundle: true,
      format: 'iife',
      platform: 'browser',
      write: false,
      alias: { yjs: join(root, 'node_modules/yjs/dist/yjs.mjs') },
      logLevel: 'silent',
    });
    const text = result.outputFiles.map((f) => f.text).join('\n');
    // Actual node builtin specifiers (the generic esbuild __require shim message
    // does not contain a quoted "node:" specifier, so it is not matched).
    const specifiers = text.match(/["']node:[a-z/]+["']/g) ?? [];
    const requireCalls = text.match(/__require\(\s*["']node:[^"']+["']\s*\)/g) ?? [];
    expect(specifiers, `node builtins in browser bundle: ${specifiers.join(', ')}`).toEqual([]);
    expect(requireCalls).toEqual([]);
  }, 30000);
});

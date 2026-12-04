// SPDX-License-Identifier: AGPL-3.0-only
// The window.__lw e2e hook must NOT exist in the production bundle.
// `bun run verify` builds without LW_TEST_HOOK, so dist/ is the production
// artifact at test time.
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const bundlePath = join(here, '../../dist/arch-diagram-workspace.iife.js');

describe('production bundle has no __lw test hook', () => {
  it('dist/arch-diagram-workspace.iife.js does not expose window.__lw', async () => {
    const bundle = await readFile(bundlePath, 'utf8');
    // Match the bare hook property only — __lwCanvasSynced is a different,
    // always-present flag and must not trip this assertion.
    expect(bundle).not.toMatch(/[^A-Za-z0-9_$]__lw[^A-Za-z0-9_$]/);
  });
});

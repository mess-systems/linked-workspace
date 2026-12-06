// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Acceptance tests for lw-chg-018-button-icons (LW-FR-EDT-002, LW-UI-023).
 * Each scenario AC-n has a test whose title carries
 * [lw-chg-018-button-icons/AC-n]. DOM-dependent scenarios (AC-1..AC-4) are
 * covered by Playwright e2e; these unit tests cover the icon registry and
 * the NOTICE licence notice.
 */
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHANGE = 'lw-chg-018-button-icons';
const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../../../../..');

describe(`${CHANGE} acceptance scenarios`, () => {
  it(`[${CHANGE}/AC-1] top bar icon names exist in the lucide registry`, async () => {
    // The icon names used by initTopBarIcons must be valid exports of lucide.
    const lucide = await import('lucide');
    for (const name of ['Check', 'Upload', 'Download', 'ChevronDown', 'Bot'] as const) {
      expect(lucide[name]).toBeDefined();
    }
  });

  it(`[${CHANGE}/AC-2] icon module exports the new icon names`, async () => {
    const mod = await import('./icons.js');
    // prependIcon and initTopBarIcons exist.
    expect(typeof mod.initTopBarIcons).toBe('function');
    expect(typeof mod.prependIcon).toBe('function');
    expect(typeof mod.icon).toBe('function');
  });

  it(`[${CHANGE}/AC-5] NOTICE names Lucide with ISC licence and copyright`, async () => {
    const notice = await readFile(join(REPO_ROOT, 'NOTICE'), 'utf8');
    expect(notice).toContain('Lucide');
    expect(notice).toContain('ISC License');
    expect(notice).toContain('Copyright');
  });
});

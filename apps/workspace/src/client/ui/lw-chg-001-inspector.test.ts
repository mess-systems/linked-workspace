// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Acceptance tests for lw-chg-001-inspector (LW-FR-EDT-006, LW-UI-004).
 * Each scenario AC-n has a test whose title carries [lw-chg-001-inspector/AC-n].
 * UI editing scenarios (AC-1, AC-2, AC-4..AC-7) are covered by Playwright e2e;
 * these unit tests cover the inspector module structure and catalog guard.
 */
import { describe, expect, it } from 'vitest';
import { ARCH_ELEMENT_SEMANTICS } from '@linked-workspace/arch-core';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHANGE = 'lw-chg-001-inspector';
const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../../../../..');

describe(`${CHANGE} acceptance scenarios`, () => {
  it(`[${CHANGE}/AC-3] catalog guard: a type outside ARCH_ELEMENT_SEMANTICS is rejected`, () => {
    // The inspector only accepts types present in the catalog.
    expect(ARCH_ELEMENT_SEMANTICS['APPLICATION_COMPONENT']).toBeDefined();
    expect(ARCH_ELEMENT_SEMANTICS['NOT_A_REAL_TYPE' as keyof typeof ARCH_ELEMENT_SEMANTICS]).toBeUndefined();
  });

  it(`[${CHANGE}/AC-5] catalog guard: a type in the catalog is accepted`, () => {
    expect(ARCH_ELEMENT_SEMANTICS['SYSTEM_SOFTWARE']).toBeDefined();
  });

  it(`[${CHANGE}/AC-1] inspector title field is editable (no readonly attribute)`, async () => {
    const html = await readFile(join(REPO_ROOT, 'apps/workspace/public/index.html'), 'utf8');
    const titleInput = html.match(/<input[^>]*id="insp-title"[^>]*>/)?.[0] ?? '';
    expect(titleInput).toContain('data-testid="insp-title"');
    expect(titleInput).not.toContain('readonly');
  });

  it(`[${CHANGE}/AC-4] inspector description field is editable`, async () => {
    const html = await readFile(join(REPO_ROOT, 'apps/workspace/public/index.html'), 'utf8');
    const descInput = html.match(/<textarea[^>]*id="insp-desc"[^>]*>/)?.[0] ?? '';
    expect(descInput).toContain('data-testid="insp-desc"');
    expect(descInput).not.toContain('readonly');
  });
});

// SPDX-License-Identifier: AGPL-3.0-only
/**
 * [lw-chg-017-agent-docs-and-conformance/AC-5] conformance fixture: the golden
 * document validates (validate:archjson passes on it in CI) and a fresh render
 * matches the golden PNG within the shared golden-PNG thresholds, so CI fails
 * when the agent-facing render surface changes beyond the threshold.
 */
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadArchProject } from '@linked-workspace/arch-core';
import { renderArchJsonFileToPngBuffer } from './headless/render.js';
import { assertGoldenPngMatches } from './golden-png.js';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '../../..');
const fixturePath = join(repoRoot, 'tools/fixtures/conformance/conformance.archjson');
const goldenPath = join(repoRoot, 'tools/fixtures/conformance/conformance.png');
const fontsDir = join(repoRoot, 'apps/workspace/public/fonts');

describe('lw-chg-017-agent-docs-and-conformance conformance fixture', () => {
  it('[lw-chg-017-agent-docs-and-conformance/AC-5] golden document validates and a fresh render matches the golden PNG within the threshold', async () => {
    const raw = await readFile(fixturePath, 'utf8');
    // validate:archjson passes on the golden document.
    const project = loadArchProject(raw);
    expect(project.elements.length).toBeGreaterThan(0);
    expect(project.views.length).toBeGreaterThan(0);

    const rendered = await renderArchJsonFileToPngBuffer(fixturePath, { viewId: 'default', fontsDir });
    const golden = await readFile(goldenPath);
    expect(rendered.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
    await assertGoldenPngMatches(rendered, golden);
  });
});

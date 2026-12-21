// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P0.2: golden-render parity harness (ADR-022 step 0).
 *
 * Renders each fixture to PNG and stores a SHA-256 baseline. Future phases
 * that claim to be pure moves (P7 vocabulary move, P9 state split) MUST NOT
 * change the rendered output when the default profile is active.
 *
 * Baselines are stored in tools/fixtures/golden-render/. To refresh baselines
 * after an intentional rendering change, run:
 *   LW_GOLDEN_UPDATE=1 bunx vitest run packages/arch-render/src/headless/lw-chg-032-golden-parity.test.ts
 *
 * Supports AC-50 (PRF-4: new element type uses profile default rule).
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { renderArchJsonToPngBuffer } from './render.js';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '../../../..');
const GOLDEN_DIR = join(repoRoot, 'tools/fixtures/golden-render');

const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';

const FIXTURES = [
  { name: 'sample', path: 'tools/fixtures/arch-diagram/sample.archjson' },
  { name: 'minimal', path: 'tools/fixtures/arch-diagram/minimal.archjson' },
  { name: 'time-layers', path: 'tools/fixtures/arch-diagram/time-layers.archjson' },
  { name: 'medium-smoke', path: 'tools/fixtures/arch-diagram/medium-smoke.archjson' },
];

const FONTS_DIR = join(repoRoot, 'apps/workspace/public/fonts');

function pngHash(png: Buffer): string {
  return createHash('sha256').update(png).digest('hex');
}

async function goldenPath(name: string): Promise<string> {
  return join(GOLDEN_DIR, `${name}.sha256`);
}

describe(`${CHANGE} P0.2 golden-render parity`, () => {
  for (const fixture of FIXTURES) {
    it(`[${CHANGE}/AC-50] render parity: ${fixture.name}`, async () => {
      const raw = await readFile(join(repoRoot, fixture.path), 'utf8');
      const png = await renderArchJsonToPngBuffer(raw, { fontsDir: FONTS_DIR });
      const hash = pngHash(png);
      const goldPath = await goldenPath(fixture.name);

      if (process.env.LW_GOLDEN_UPDATE === '1') {
        await mkdir(GOLDEN_DIR, { recursive: true });
        await writeFile(goldPath, hash + '\n', 'utf8');
        console.log(`Updated golden: ${fixture.name} -> ${hash}`);
        return;
      }

      let expected: string;
      try {
        expected = (await readFile(goldPath, 'utf8')).trim();
      } catch {
        // First run: create the baseline
        await mkdir(GOLDEN_DIR, { recursive: true });
        await writeFile(goldPath, hash + '\n', 'utf8');
        console.log(`Created golden baseline: ${fixture.name} -> ${hash}`);
        return;
      }

      expect(hash).toBe(expected);
    });
  }
});

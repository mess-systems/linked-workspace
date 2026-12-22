// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P7.1 acceptance tests for the layer boundary (ADR-022, AC-51):
 * the boundary script fails on any import of the presentation module from
 * model or behaviour packages, and passes on the real repository tree.
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { collectBoundaryViolations } from './check-boundaries.js';

const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..');

const tmpRoots: string[] = [];
afterAll(() => {
  for (const root of tmpRoots) rmSync(root, { recursive: true, force: true });
});

function write(root: string, rel: string, content: string): void {
  const path = join(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function syntheticRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'lw-boundaries-'));
  tmpRoots.push(root);
  write(root, 'packages/arch-core/package.json', JSON.stringify({ name: '@linked-workspace/arch-core' }));
  write(root, 'packages/arch-core/src/presentation/vocabulary.ts', 'export const X = 1;\n');
  return root;
}

describe('check-boundaries (lw-chg-032 P7.1, ADR-022)', () => {
  it(`[${CHANGE}/AC-51] fails when a model module imports the presentation module`, async () => {
    const root = syntheticRoot();
    write(
      root,
      'packages/arch-core/src/schema/evil.ts',
      "import { X } from '../presentation/vocabulary.js';\nexport const y = X;\n",
    );
    const violations = await collectBoundaryViolations(root);
    expect(violations.some((v) => v.startsWith('presentation-in-model: packages/arch-core/src/schema/evil.ts'))).toBe(true);
  });

  it(`[${CHANGE}/AC-51] fails when a behaviour package imports presentation internals`, async () => {
    const root = syntheticRoot();
    write(root, 'apps/demo/package.json', JSON.stringify({ name: 'demo' }));
    write(
      root,
      'apps/demo/src/client/evil.ts',
      "import { X } from '@linked-workspace/arch-core/src/presentation/vocabulary.js';\nexport const y = X;\n",
    );
    const violations = await collectBoundaryViolations(root);
    expect(violations.some((v) => v.startsWith('presentation-in-behaviour: apps/demo/src/client/evil.ts'))).toBe(true);
  });

  it(`[${CHANGE}/AC-51] fails when arch-collab imports presentation internals`, async () => {
    const root = syntheticRoot();
    write(root, 'packages/arch-collab/package.json', JSON.stringify({ name: '@linked-workspace/arch-collab' }));
    write(
      root,
      'packages/arch-collab/src/evil.ts',
      "import { X } from '../../arch-core/src/presentation/vocabulary.js';\nexport const y = X;\n",
    );
    const violations = await collectBoundaryViolations(root);
    expect(violations.some((v) => v.startsWith('presentation-in-behaviour: packages/arch-collab/src/evil.ts'))).toBe(true);
  });

  it(`[${CHANGE}/AC-51] passes on the real repository tree`, async () => {
    const violations = await collectBoundaryViolations(repoRoot);
    expect(violations).toEqual([]);
  });
});

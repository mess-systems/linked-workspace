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

describe('check-boundaries (lw-chg-032 P7.6, ADR-022 decision 5): set_view_profile code path', () => {
  const MCP = 'apps/workspace/src/workspace/mcp.ts';

  function mcpRoot(mcpSource: string): string {
    const root = syntheticRoot();
    write(root, 'apps/workspace/package.json', JSON.stringify({ name: 'workspace' }));
    write(root, MCP, mcpSource);
    return root;
  }

  it('fails when the handler uses a proposal-module binding', async () => {
    const root = mcpRoot(
      [
        "import { createProposal } from './proposals.js';",
        "import { readModel } from './models.js';",
        'async function handleSetViewProfile(deps: unknown) {',
        '  const project = await readModel(deps);',
        '  return createProposal(project);',
        '}',
        "// tools/call routing: if (params.name === 'set_view_profile') ...",
        '',
      ].join('\n'),
    );
    const violations = await collectBoundaryViolations(root);
    expect(violations.some((v) => v.startsWith(`model-write-in-set-view-profile: ${MCP}`) && v.includes('createProposal'))).toBe(true);
  });

  it('fails when a local helper called by the handler uses a model-write binding (transitive)', async () => {
    const root = mcpRoot(
      [
        "import { applyOperations } from './canvas-ops.js';",
        'function helperMutate(project: unknown) {',
        '  return applyOperations(project);',
        '}',
        'async function handleSetViewProfile(deps: unknown) {',
        '  return helperMutate(deps);',
        '}',
        "// tools/call routing: if (params.name === 'set_view_profile') ...",
        '',
      ].join('\n'),
    );
    const violations = await collectBoundaryViolations(root);
    expect(violations.some((v) => v.startsWith(`model-write-in-set-view-profile: ${MCP}`) && v.includes('applyOperations'))).toBe(true);
  });

  it('fails when set_view_profile is wired but the handler is missing', async () => {
    const root = mcpRoot(
      ["// tools/call routing: if (params.name === 'set_view_profile') return handleSomethingElse();", ''].join('\n'),
    );
    const violations = await collectBoundaryViolations(root);
    expect(violations.some((v) => v.includes('handler was not found'))).toBe(true);
  });

  it('passes when the code path only uses file load/save and local helpers', async () => {
    const root = mcpRoot(
      [
        "import { readModel, writeModel } from './models.js';",
        "import { publish } from './events.js';",
        'function revisionHashOf(project: unknown): string {',
        "  return 'sha256:abc';",
        '}',
        'async function handleSetViewProfile(deps: unknown, project: unknown) {',
        '  const before = await readModel(deps);',
        '  await writeModel(deps, project);',
        "  publish('models.changed', { revision: revisionHashOf(project) });",
        '  return before;',
        '}',
        "// tools/call routing: if (params.name === 'set_view_profile') ...",
        '',
      ].join('\n'),
    );
    const violations = await collectBoundaryViolations(root);
    expect(violations.filter((v) => v.startsWith('model-write-in-set-view-profile'))).toEqual([]);
  });

  it('ignores model-write names that appear only in comments', async () => {
    const root = mcpRoot(
      [
        "import { revisionOfProject, createProposal } from './proposals.js';",
        'async function handleSetViewProfile(deps: unknown) {',
        '  // Deliberately NOT createProposal and NOT revisionOfProject: direct write only.',
        "  return 'ok';",
        '}',
        "// tools/call routing: if (params.name === 'set_view_profile') ...",
        '',
      ].join('\n'),
    );
    const violations = await collectBoundaryViolations(root);
    expect(violations.filter((v) => v.startsWith('model-write-in-set-view-profile'))).toEqual([]);
  });

  it('passes when the tool is not wired at all', async () => {
    const root = mcpRoot("import { readModel } from './models.js';\nexport const x = 1;\n");
    const violations = await collectBoundaryViolations(root);
    expect(violations.filter((v) => v.startsWith('model-write-in-set-view-profile'))).toEqual([]);
  });
});

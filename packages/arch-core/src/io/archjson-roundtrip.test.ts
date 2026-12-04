// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadArchProject } from '../schema/load.js';
import { parseArchProjectValue, stringifyArchProject, type ArchProject } from '../schema/arch-project.js';
import { composeTimeLayeredProject } from '../schema/compose-time-layers.js';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '../../../..');

// LW-FR-DAT-001 / LW-FR-RND-005: export → load round-trip preserves
// elements, relations, views, time layers, ids and names.
describe('LW-FR-DAT-001 / LW-FR-RND-005 round-trip', () => {
  it('fixture with time layers survives stringify → parse → compose equality', async () => {
    const fixturePath = join(repoRoot, 'tools/fixtures/arch-diagram/time-layers.archjson');
    const raw = await readFile(fixturePath, 'utf8');
    const original = loadArchProject(raw);

    const serialized = stringifyArchProject(original);
    const reloaded = loadArchProject(serialized);

    expect(reloaded.elements.map((e) => e.id).sort()).toEqual(
      original.elements.map((e) => e.id).sort(),
    );
    expect(reloaded.relations.map((r) => r.id).sort()).toEqual(
      original.relations.map((r) => r.id).sort(),
    );
    expect(reloaded.views.map((v) => v.id).sort()).toEqual(
      original.views.map((v) => v.id).sort(),
    );
    expect(reloaded.elements.map((e) => e.name).sort()).toEqual(
      original.elements.map((e) => e.name).sort(),
    );

    // Composed graph equality (baseline layer).
    const composedOriginal = composeTimeLayeredProject(original, 'base');
    const composedReloaded = composeTimeLayeredProject(reloaded, 'base');
    expect(composedReloaded.merged.elements.map((e) => e.id).sort()).toEqual(
      composedOriginal.merged.elements.map((e) => e.id).sort(),
    );
    expect(composedReloaded.merged.relations.map((r) => r.id).sort()).toEqual(
      composedOriginal.merged.relations.map((r) => r.id).sort(),
    );
  });

  it('minimal project round-trips', () => {
    const project = parseArchProjectValue({
      name: 'rt',
      elements: [{ id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' }],
      relations: [],
      views: [
        { id: 'default', name: 'D', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] },
      ],
    });
    const serialized = stringifyArchProject(project);
    const reloaded = loadArchProject(serialized);
    expect(reloaded.elements[0]!.id).toBe('a');
    expect(reloaded.elements[0]!.name).toBe('A');
    expect(reloaded.views[0]!.id).toBe('default');
  });
});

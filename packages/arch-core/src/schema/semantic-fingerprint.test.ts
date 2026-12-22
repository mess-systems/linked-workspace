// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P0.1: semantic fingerprint test (ADR-022 step 0).
 *
 * For each fixture, the L0 semantic fingerprint (elements, relations,
 * time-layer deltas) MUST be byte-equal across parse/stringify round-trips
 * and MUST NOT change when only presentation or layout data changes.
 *
 * Supports AC-47 (PRF-1: profile switch preserves semantics) and
 * AC-49 (PRF-3: theme/edge style changes write nothing semantic).
 */
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseArchProject, stringifyArchProject } from '../arch-project.js';
import { semanticFingerprint } from './semantic-fingerprint.js';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '../../../..');

const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';

const FIXTURES = [
  'tools/fixtures/arch-diagram/sample.archjson',
  'tools/fixtures/arch-diagram/minimal.archjson',
  'tools/fixtures/arch-diagram/time-layers.archjson',
  'tools/fixtures/arch-diagram/medium-smoke.archjson',
  'tools/fixtures/workspace/archjson/mess-systems.archjson',
  'tools/fixtures/demo-workspace/archjson/serverless-web-app.archjson',
  'tools/fixtures/conformance/conformance.archjson',
];

async function loadFixture(relPath: string) {
  const raw = await readFile(join(repoRoot, relPath), 'utf8');
  return parseArchProject(raw);
}

describe(`${CHANGE} P0.1 semantic fingerprint`, () => {
  for (const fixture of FIXTURES) {
    it(`[${CHANGE}/AC-47] fingerprint is stable across round-trip: ${fixture}`, async () => {
      const project = await loadFixture(fixture);
      const fp1 = semanticFingerprint(project);

      // Round-trip: stringify then re-parse
      const serialized = stringifyArchProject(project);
      const reparsed = parseArchProject(serialized);
      const fp2 = semanticFingerprint(reparsed);

      expect(fp2).toBe(fp1);
    });

    it(`[${CHANGE}/AC-49] fingerprint ignores presentation and layout changes: ${fixture}`, async () => {
      const project = await loadFixture(fixture);
      const fp1 = semanticFingerprint(project);

      // Mutate only presentation/layout fields (L1/L2), not semantic (L0)
      const mutated = JSON.parse(JSON.stringify(project)) as typeof project;

      // Change presentation defaults
      mutated.presentationDefaults = { fill: '#ff0000', stroke: '#00ff00' };
      mutated.aspectPresentation = {
        technology: { kind: 'cylinder', fill: '#0000ff' },
      };

      // Change view-level presentation and layout
      for (const view of mutated.views) {
        view.edgeRouting = view.edgeRouting === 'orthogonal' ? 'straight' : 'orthogonal';
        view.presentationDefaults = { fill: '#123456' };
        for (const vn of view.viewNodes) {
          vn.x = (vn.x ?? 0) + 100;
          vn.y = (vn.y ?? 0) + 100;
          vn.fill = '#abcdef';
          vn.stroke = '#fedcba';
          vn.kind = 'hexagon';
        }
        for (const ve of view.viewEdges) {
          ve.flow = 'async';
          ve.dashed = true;
          ve.routing = 'straight';
        }
      }

      // Change time-layer view patches (L1 layout)
      for (const tl of mutated.timeLayers ?? []) {
        tl.viewPatches = { default: { viewNodePatches: [] } };
        tl.visible = false;
      }

      const fp2 = semanticFingerprint(mutated);
      expect(fp2).toBe(fp1);
    });
  }

  it(`[${CHANGE}/AC-47] fingerprint detects semantic changes`, async () => {
    const project = await loadFixture('tools/fixtures/arch-diagram/minimal.archjson');
    const fp1 = semanticFingerprint(project);

    // Change a semantic field (element name)
    const mutated = JSON.parse(JSON.stringify(project)) as typeof project;
    mutated.elements[0]!.name = 'Renamed Element';

    const fp2 = semanticFingerprint(mutated);
    expect(fp2).not.toBe(fp1);
  });

  it(`[${CHANGE}/AC-47] fingerprint detects relation changes`, async () => {
    const project = await loadFixture('tools/fixtures/arch-diagram/sample.archjson');
    const fp1 = semanticFingerprint(project);

    // Change a semantic field (relation label)
    const mutated = JSON.parse(JSON.stringify(project)) as typeof project;
    if (mutated.relations.length > 0) {
      mutated.relations[0]!.label = 'new label';
    } else {
      mutated.relations.push({
        id: 'r-new',
        type: 'ACCESS',
        source: mutated.elements[0]!.id,
        target: mutated.elements[0]!.id,
      });
    }

    const fp2 = semanticFingerprint(mutated);
    expect(fp2).not.toBe(fp1);
  });
});

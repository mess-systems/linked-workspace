// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P7.3 render-level acceptance tests for the presentation profile:
 * AC-48 (a style change never changes the semantic type) and AC-50 (a new
 * element type is drawn through the profile default rule without renderer
 * changes).
 */
import { describe, expect, it } from 'vitest';
import { parseArchProjectValue, semanticFingerprint, type ArchProject } from '@linked-workspace/arch-core';
import { resolveRenderModelForView } from './render-view.js';

const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';

function project(profileId?: string): ArchProject {
  return parseArchProjectValue({
    name: 'profile-render',
    elements: [
      { id: 'app', type: 'APPLICATION_COMPONENT', name: 'App' },
      { id: 'db', type: 'SYSTEM_SOFTWARE', name: 'Catalog DB' },
    ],
    relations: [{ id: 'r1', type: 'ACCESS', source: 'app', target: 'db', label: 'SQL' }],
    views: [
      {
        id: 'default',
        name: 'Default View',
        ...(profileId !== undefined ? { profileId } : {}),
        viewNodes: [
          { elementId: 'app', x: 100, y: 100 },
          { elementId: 'db', x: 400, y: 100 },
        ],
        viewEdges: [{ relationId: 'r1' }],
      },
    ],
  });
}

describe('presentation profile render (lw-chg-032 P7.3)', () => {
  it(`[${CHANGE}/AC-48] a profile switch changes only style, never the semantic type`, () => {
    const brand = project('brand');
    const plain = project('plain');
    const brandView = resolveRenderModelForView(brand, brand.views[0]!);
    const plainView = resolveRenderModelForView(plain, plain.views[0]!);

    // Same nodes, same semantic identity; only presentation fields differ.
    expect(plainView.nodes.map((n) => n.id)).toEqual(brandView.nodes.map((n) => n.id));
    expect(plainView.nodes.map((n) => n.type)).toEqual(brandView.nodes.map((n) => n.type));
    expect(plainView.nodes.map((n) => n.title)).toEqual(brandView.nodes.map((n) => n.title));
    expect(plainView.edges.map((e) => e.id)).toEqual(brandView.edges.map((e) => e.id));
    expect(plainView.nodes.find((n) => n.id === 'app')!.type).toBe('APPLICATION_COMPONENT');

    // The style actually changed (plain is monochrome), so the switch is real.
    const brandApp = brandView.nodes.find((n) => n.id === 'app')!;
    const plainApp = plainView.nodes.find((n) => n.id === 'app')!;
    expect(plainApp.strokeColor).toBe('#424A53');
    expect(brandApp.strokeColor).not.toBe(plainApp.strokeColor);

    // The semantic model is byte-identical (inspector and exports read L0).
    expect(semanticFingerprint(plain)).toBe(semanticFingerprint(brand));
  });

  it(`[${CHANGE}/AC-50] a new element type is drawn through the profile default rule without renderer changes`, () => {
    // A file profile with a type-keyed rule for a type the built-ins do not mention.
    const custom = parseArchProjectValue({
      ...project(),
      presentationProfiles: [
        {
          id: 'custom',
          name: 'Custom',
          nodes: {
            types: { SYSTEM_SOFTWARE: { kind: 'cylinder', stroke: '#123456' } },
            default: { kind: 'rect', stroke: '#654321', icon: null },
          },
        },
      ],
      views: project().views.map((v) => ({ ...v, profileId: 'custom' })),
    });
    const view = resolveRenderModelForView(custom, custom.views[0]!);
    const db = view.nodes.find((n) => n.id === 'db')!;
    const app = view.nodes.find((n) => n.id === 'app')!;
    // Type-keyed rule wins for SYSTEM_SOFTWARE...
    expect(db.kind).toBe('cylinder');
    expect(db.strokeColor).toBe('#123456');
    // ...and the profile default rule draws the type without a rule (APPLICATION_COMPONENT).
    expect(app.kind).toBe('rect');
    expect(app.strokeColor).toBe('#654321');
  });
});

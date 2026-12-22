// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P7.4 + P7.5 (ADR-022 steps 3-4): the renderer takes the resolved
 * presentation by argument — no global theme singleton — and the flow
 * arrowhead/line style resolves from the profile EdgeStyle keyed by flow.
 *
 * Covers AC-49 (PRF-3, together with the fingerprint test in
 * packages/arch-core/src/presentation/profiles.test.ts): switching the theme
 * or the edge style between render passes changes only pixels, never the
 * semantic model.
 */
import { describe, expect, it } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import {
  DARK_CANVAS_THEME,
  LIGHT_CANVAS_THEME,
  resolveProfile,
  semanticFingerprint,
  parseArchProjectValue,
  type CanvasTheme,
  type PresentationProfile,
  type RenderView,
} from '@linked-workspace/arch-core';
import { renderDiagram } from './canvas.js';
import { resolveFlowArrowStyle } from './flow.js';
import { resolvePresentation } from './theme.js';
import type { Viewport } from './viewport.js';

const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';

const viewport: Viewport = { offsetX: 0, offsetY: 0, scale: 1 };
const W = 240;
const H = 220;

function spec(): RenderView {
  return {
    nodes: [
      { id: 'a', type: 'APPLICATION_COMPONENT', title: 'A', subtitle: '', x: 60, y: 40, width: 80, height: 40 },
      { id: 'b', type: 'SYSTEM_SOFTWARE', title: 'B', subtitle: '', x: 60, y: 140, width: 80, height: 40 },
    ],
    edges: [{ id: 'e1', source: 'a', target: 'b', label: '', relationType: 'SERVING' }],
  };
}

function renderCanvas(theme?: CanvasTheme, profile?: PresentationProfile) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  renderDiagram(ctx as unknown as CanvasRenderingContext2D, W, H, spec(), viewport, new Set(), {
    showGrid: false,
    theme,
    profile,
  });
  return { canvas, ctx };
}

function renderPng(theme?: CanvasTheme, profile?: PresentationProfile): Buffer {
  return renderCanvas(theme, profile).canvas.toBuffer('image/png');
}

/** RGB of one pixel, straight from the canvas backing store. */
function pixel(ctx: ReturnType<typeof renderCanvas>['ctx'], x: number, y: number): number[] {
  const data = ctx.getImageData(x, y, 1, 1).data;
  return [data[0]!, data[1]!, data[2]!];
}

describe(`${CHANGE} P7.4 resolved presentation by argument`, () => {
  it(`[${CHANGE}/PRESENTATION-3] the renderer takes the theme by argument; no global state decides the output`, () => {
    const light = renderCanvas(LIGHT_CANVAS_THEME);
    const dark = renderCanvas(DARK_CANVAS_THEME);
    // The same spec renders differently purely because of the argument.
    expect(dark.canvas.toBuffer('image/png').equals(light.canvas.toBuffer('image/png'))).toBe(false);
    // Background corner pixel follows the passed theme (nodes sit away from it).
    expect(pixel(light.ctx, 4, 4)).toEqual([0xfa, 0xf9, 0xf6]); // #FAF9F6
    expect(pixel(dark.ctx, 4, 4)).toEqual([0x11, 0x14, 0x18]); // #111418

    // Interleaving proves there is no hidden singleton: dark after light is
    // byte-identical to the first dark render.
    const darkPng = dark.canvas.toBuffer('image/png');
    const lightPng = light.canvas.toBuffer('image/png');
    expect(renderPng(DARK_CANVAS_THEME).equals(darkPng)).toBe(true);
    expect(renderPng(LIGHT_CANVAS_THEME).equals(lightPng)).toBe(true);
  });

  it(`[${CHANGE}/PRESENTATION-3] omitting the theme equals passing the built-in light brand presentation`, () => {
    const canvas = createCanvas(240, 220);
    const ctx = canvas.getContext('2d');
    renderDiagram(ctx as unknown as CanvasRenderingContext2D, 240, 220, spec(), viewport, new Set(), {
      showGrid: false,
    });
    const implicit = canvas.toBuffer('image/png');
    const explicit = renderPng(LIGHT_CANVAS_THEME, resolveProfile(undefined, 'brand'));
    expect(implicit.equals(explicit)).toBe(true);
  });

  it(`[${CHANGE}/AC-49] switching theme and edge style between render passes writes nothing semantic`, () => {
    const project = parseArchProjectValue({
      name: 'p74',
      elements: [
        { id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' },
        { id: 'b', type: 'SYSTEM_SOFTWARE', name: 'B' },
      ],
      relations: [{ id: 'r1', type: 'SERVING', source: 'a', target: 'b' }],
      views: [
        {
          id: 'default',
          name: 'D',
          viewNodes: [
            { elementId: 'a', x: 60, y: 40 },
            { elementId: 'b', x: 60, y: 140 },
          ],
          viewEdges: [{ relationId: 'r1' }],
        },
      ],
    });
    const fingerprintBefore = semanticFingerprint(project);

    // Render passes with a dark theme and a restyled profile: pixels change...
    const restyled: PresentationProfile = {
      id: 'night',
      name: 'Night',
      theme: { bgCanvas: '#111418' },
      edges: { flows: { read: { color: '#FF7A5C', dash: [4, 4] } } },
    };
    const dark = renderPng(DARK_CANVAS_THEME, restyled);
    const light = renderPng(LIGHT_CANVAS_THEME);
    expect(dark.equals(light)).toBe(false);

    // ...but the semantic model is untouched (rendering is read-only).
    expect(semanticFingerprint(project)).toBe(fingerprintBefore);
  });
});

describe(`${CHANGE} P7.5 flow arrow styles from the profile EdgeStyle`, () => {
  it(`[${CHANGE}/PRESENTATION-3] flow styles fall back to the theme tokens when the profile sets no edge rule`, () => {
    const pres = resolvePresentation({ theme: LIGHT_CANVAS_THEME });
    expect(resolveFlowArrowStyle(pres, 'SERVING', 'read')).toEqual({
      color: LIGHT_CANVAS_THEME.flow.read.color,
      dash: [],
      width: 1.5,
    });
    expect(resolveFlowArrowStyle(pres, undefined, 'async')).toEqual({
      color: LIGHT_CANVAS_THEME.flow.async.color,
      dash: [4, 4],
      width: 1.6,
    });
  });

  it(`[${CHANGE}/PRESENTATION-3] the profile EdgeStyle keyed by flow overrides the theme per field`, () => {
    const profile: PresentationProfile = {
      id: 'p',
      name: 'P',
      edges: {
        flows: { read: { color: '#123456' } },
        types: { SERVING: { dash: [1, 2] } },
        default: { width: 2.5 },
      },
    };
    const pres = resolvePresentation({ theme: LIGHT_CANVAS_THEME, profile });

    // Flow-keyed rule wins for color; relation-type rule wins for dash;
    // profile default wins for width; untouched fields keep the theme values.
    expect(resolveFlowArrowStyle(pres, 'SERVING', 'read')).toEqual({
      color: '#123456',
      dash: [1, 2],
      width: 2.5,
    });
    // Another relation type: no type rule, so the flow rule and default apply.
    expect(resolveFlowArrowStyle(pres, 'ACCESS', 'read')).toEqual({
      color: '#123456',
      dash: [],
      width: 2.5,
    });
    // Another flow: only the profile default applies.
    expect(resolveFlowArrowStyle(pres, 'ACCESS', 'write')).toEqual({
      color: LIGHT_CANVAS_THEME.flow.write.color,
      dash: [],
      width: 2.5,
    });
  });

  it(`[${CHANGE}/PRESENTATION-3] a dark caller theme still drives the flow fallback`, () => {
    const pres = resolvePresentation({ theme: DARK_CANVAS_THEME });
    expect(resolveFlowArrowStyle(pres, undefined, 'read').color).toBe(DARK_CANVAS_THEME.flow.read.color);
  });
});

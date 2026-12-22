// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';
import { registerRepositoryFonts } from '../headless/render.js';
import { drawNode } from './nodes.js';
import {
  DARK_CANVAS_THEME,
  LIGHT_CANVAS_THEME,
  contrastRatio,
  resolvePresentation,
} from './theme.js';
import type { RenderNode } from '@linked-workspace/arch-core';
import type { Viewport } from './viewport.js';

const AA_NORMAL = 4.5;

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const fontsDir = join(repoRoot, 'apps/workspace/public/fonts');

describe('canvas theme contrast (WCAG AA)', () => {
  it('light: title and description meet AA on layer fills', () => {
    for (const layer of Object.values(LIGHT_CANVAS_THEME.layer)) {
      expect(contrastRatio(LIGHT_CANVAS_THEME.labelOnNode, layer.fill)).toBeGreaterThanOrEqual(AA_NORMAL);
      expect(contrastRatio(LIGHT_CANVAS_THEME.labelMuted, layer.fill)).toBeGreaterThanOrEqual(AA_NORMAL);
    }
  });

  it('dark: title and description meet AA on layer fills', () => {
    for (const layer of Object.values(DARK_CANVAS_THEME.layer)) {
      expect(contrastRatio(DARK_CANVAS_THEME.labelOnNode, layer.fill)).toBeGreaterThanOrEqual(AA_NORMAL);
      expect(contrastRatio(DARK_CANVAS_THEME.labelMuted, layer.fill)).toBeGreaterThanOrEqual(AA_NORMAL);
    }
  });

  it('edge label colours meet AA on surface in both themes', () => {
    expect(
      contrastRatio(LIGHT_CANVAS_THEME.labelMuted, LIGHT_CANVAS_THEME.bgSurface),
    ).toBeGreaterThanOrEqual(AA_NORMAL);
    expect(
      contrastRatio(DARK_CANVAS_THEME.labelMuted, DARK_CANVAS_THEME.bgSurface),
    ).toBeGreaterThanOrEqual(AA_NORMAL);
  });
});

describe('drawNode dark theme', () => {
  it('renders a node with dark surface fill (not paper white)', async () => {
    // Same path as the golden/headless renderer: private aliases from the
    // repository fonts, no dependence on system fallbacks (AC-14 / LW-NFR-TST-006).
    await registerRepositoryFonts(fontsDir);
    // lw-chg-032 P7.4: the theme arrives by argument (resolved presentation),
    // no global singleton is set.
    const pres = resolvePresentation({ theme: DARK_CANVAS_THEME });
    const canvas = createCanvas(240, 140);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = DARK_CANVAS_THEME.bgCanvas;
    ctx.fillRect(0, 0, 240, 140);

    const node: RenderNode = {
      id: 'n1',
      type: 'APPLICATION_COMPONENT',
      title: 'linked-workspace',
      subtitle:
        'Collaborative canvas, model and wiki for architecture models with a long description that must wrap.',
      x: 20,
      y: 20,
      width: 180,
      height: 80,
      // Stock light default — must be treated as themeable
      bodyFill: '#FFFFFF',
      strokeColor: '#0B5CAD',
    };
    const viewport: Viewport = { scale: 1, offsetX: 0, offsetY: 0 };
    drawNode(ctx, node, viewport, false, pres, 'full');

    // Sample near the top-left padding (away from glyphs) — expect dark surface
    const { data } = ctx.getImageData(28, 28, 1, 1);
    const [r, g, b] = [data[0]!, data[1]!, data[2]!];
    // #1A1E24 ≈ 26,30,36 — allow anti-alias / shape variance
    expect(r).toBeLessThan(80);
    expect(g).toBeLessThan(80);
    expect(b).toBeLessThan(90);
    expect(r + g + b).toBeLessThan(200);

    // Scan title band for a light glyph pixel (ink-100 on dark fill)
    const band = ctx.getImageData(32, 28, 140, 28).data;
    let maxLum = 0;
    for (let i = 0; i < band.length; i += 4) {
      const lum = (band[i]! + band[i + 1]! + band[i + 2]!) / 3;
      if (lum > maxLum) maxLum = lum;
    }
    expect(maxLum).toBeGreaterThan(140);
  });
});

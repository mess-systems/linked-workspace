// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-020-canvas-type-icons, headless export: an element whose properties
 * match a pack entry renders the pack SVG in the PNG (AC-2); without a match
 * the render is byte-identical to no packs (AC-3). The fixture pack is test
 * data under tools/fixtures/icon-packs (AC-4), never shipped in public/.
 * Tests carry [lw-chg-020-canvas-type-icons/AC-n].
 */
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { iconPackManifestSchema, type LoadedIconPack } from '@linked-workspace/arch-core';
import { renderArchJsonToPngBuffer } from './render.js';

const CHANGE = 'lw-chg-020-canvas-type-icons';
const PACK_DIR = join(fileURLToPath(new URL('.', import.meta.url)), '../../../../tools/fixtures/icon-packs/fixture-vendor');
const REPO_FONTS = join(fileURLToPath(new URL('.', import.meta.url)), '../../../../apps/workspace/public/fonts');

async function fixturePack(): Promise<LoadedIconPack> {
  const manifest = iconPackManifestSchema.parse(JSON.parse(await readFile(join(PACK_DIR, 'manifest.json'), 'utf8')));
  const assets: Record<string, string> = {};
  for (const e of manifest.entries) assets[e.asset] = await readFile(join(PACK_DIR, e.asset), 'utf8');
  return { manifest, dir: PACK_DIR, assets };
}

function model(provider?: string): string {
  return JSON.stringify({
    name: 'icons',
    elements: [
      {
        id: 'vm',
        type: 'NODE',
        name: 'VM',
        ...(provider !== undefined ? { properties: { provider, kind: 'compute' } } : {}),
      },
    ],
    relations: [],
    views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'vm', x: 40, y: 40 }], viewEdges: [] }],
  });
}

async function countColor(png: Buffer, rgb: [number, number, number]): Promise<number> {
  const img = await loadImage(png);
  const c = createCanvas(img.width, img.height);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, img.width, img.height).data;
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] === rgb[0] && data[i + 1] === rgb[1] && data[i + 2] === rgb[2]) n += 1;
  }
  return n;
}

describe(`${CHANGE} headless icon packs`, () => {
  it(`[${CHANGE}/AC-2] a matching element draws the pack SVG into the PNG export`, async () => {
    const pack = await fixturePack();
    const withPack = await renderArchJsonToPngBuffer(model('fixturecloud'), { fontsDir: REPO_FONTS, iconPacks: [pack] });
    // The fixture compute.svg is a #d946ef square: the icon must be visible.
    expect(await countColor(withPack, [0xd9, 0x46, 0xef])).toBeGreaterThan(50);
  });

  it(`[${CHANGE}/AC-3] without a matching pack the PNG is byte-identical to no packs (fallback unchanged)`, async () => {
    const pack = await fixturePack();
    // Same model text both ways: only the pack list changes.
    const unmatched = model('othercloud');
    const plain = await renderArchJsonToPngBuffer(unmatched, { fontsDir: REPO_FONTS });
    const noMatch = await renderArchJsonToPngBuffer(unmatched, { fontsDir: REPO_FONTS, iconPacks: [pack] });
    expect(noMatch.equals(plain)).toBe(true);
    const matched = model('fixturecloud');
    const without = await renderArchJsonToPngBuffer(matched, { fontsDir: REPO_FONTS });
    const withPack = await renderArchJsonToPngBuffer(matched, { fontsDir: REPO_FONTS, iconPacks: [pack] });
    expect(withPack.equals(without)).toBe(false);
  });
});

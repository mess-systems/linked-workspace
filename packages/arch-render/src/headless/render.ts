// SPDX-License-Identifier: AGPL-3.0-only
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { renderDiagram } from '../editor/canvas.js';
import type { PackIconContext, PackIconImages } from '../editor/icon-packs.js';
import { computeDiagramExportLayout } from '../editor/export.js';
import { resolveRenderModel } from '../editor/render-view.js';
import { resolveRenderModelWithTimeLayers } from '../editor/time-layer-resolve.js';
import type { LoadedIconPack, RenderView } from '@linked-workspace/arch-core';
import { findView, loadArchProject, resolveProfile } from '@linked-workspace/arch-core';

/** Optional render-time selectors. `viewId` chooses one view of an `ArchProject`. */
export type HeadlessRenderOptions = {
  viewId?: string;
  /**
   * lw-chg-003 (LW-NFR-TST-006): directory with the repository font files and
   * fonts-manifest.json (apps/workspace/public/fonts). When set, every file is
   * registered under its PRIVATE alias from the manifest, so rendering does not
   * depend on system fonts and cannot be shadowed by them.
   */
  fontsDir?: string;
  /** Composes `timeLayers` up to this id; omit or `'base'` for canonical present state. */
  timeLayerId?: 'base' | string;
  /** Layer ids to skip when composing (hidden layers). */
  skipTimeLayerIds?: ReadonlySet<string>;
  /**
   * lw-chg-020: validated icon packs; matching elements draw the pack SVG
   * instead of the shape/type icon (AC-2), with the same fallback (AC-3).
   */
  iconPacks?: LoadedIconPack[];
};

/**
 * Renders an `.archjson` string to PNG bytes using **@napi-rs/canvas**,
 * resolving the requested `viewId` (defaulting to `'default'` or the first view)
 * and optional **`timeLayerId`** when the project defines **`timeLayers`**.
 */
export async function renderArchJsonToPngBuffer(
  archJson: string,
  options?: HeadlessRenderOptions,
): Promise<Buffer> {
  await registerRepositoryFonts(options?.fontsDir);
  const project = loadArchProject(archJson);
  const tl = options?.timeLayerId;
  const spec: RenderView =
    tl !== undefined &&
    tl !== 'base' &&
    project.timeLayers &&
    project.timeLayers.length > 0
      ? resolveRenderModelWithTimeLayers(project, options?.viewId, tl, {
          skipLayerIds: options?.skipTimeLayerIds,
        })
      : resolveRenderModel(project, options?.viewId);
  const layout = computeDiagramExportLayout(spec);
  const canvas = createCanvas(layout.width, layout.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not get 2d context from @napi-rs/canvas');
  }

  // lw-chg-020 AC-2: decode pack SVGs once and hand them to the renderer.
  let packIcons: PackIconContext | undefined;
  if (options?.iconPacks && options.iconPacks.length > 0) {
    const images: PackIconImages = new Map();
    for (const pack of options.iconPacks) {
      for (const [asset, svg] of Object.entries(pack.assets)) {
        try {
          images.set(`${pack.manifest.id}/${asset}`, await loadImage(Buffer.from(svg, 'utf8')));
        } catch {
          /* a broken asset falls back to the shape/type icon for that entry */
        }
      }
    }
    packIcons = { packs: options.iconPacks, images };
  }
  // lw-chg-032 P7.4/P7.5: the view's presentation profile travels with the
  // render call (edge flow styles resolve through it); the theme defaults to
  // the profile tokens over the built-in light defaults.
  let profileId: string | undefined;
  try {
    profileId = findView(project, options?.viewId).profileId;
  } catch {
    /* unknown view id: fall back to the default profile */
  }
  const profile = resolveProfile(project.presentationProfiles, profileId);
  renderDiagram(
    ctx as unknown as CanvasRenderingContext2D,
    layout.width,
    layout.height,
    spec,
    layout.viewport,
    new Set(),
    { showGrid: false, packIcons, profile },
  );

  return canvas.toBuffer('image/png');
}

export async function renderArchJsonFileToPngBuffer(
  archJsonPath: string,
  options?: HeadlessRenderOptions,
): Promise<Buffer> {
  const raw = await readFile(archJsonPath, { encoding: 'utf8' });
  return renderArchJsonToPngBuffer(raw, options);
}

let fontsRegisteredFor: string | null = null;

/**
 * Register repository fonts under their private aliases (once per dir).
 * lw-chg-021 AC-1: prefer fonts-manifest.headless.json, whose faces merge every
 * unicode subset of a family/weight. @napi-rs/canvas resolves a family to the first
 * registered face, so per-subset registration rendered Latin as tofu whenever a
 * Cyrillic subset came first in the browser manifest.
 */
export async function registerRepositoryFonts(fontsDir?: string): Promise<void> {
  if (!fontsDir || fontsRegisteredFor === fontsDir) return;
  const headless = join(fontsDir, 'fonts-manifest.headless.json');
  const manifestPath = existsSync(headless) ? headless : join(fontsDir, 'fonts-manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
    file: string;
    family: string;
    weight: number;
  }[];
  for (const entry of manifest) {
    GlobalFonts.registerFromPath(join(fontsDir, entry.file), entry.family);
  }
  fontsRegisteredFor = fontsDir;
}

export { loadIconPacks, packSummaries, type IconPackLoadResult } from './icon-packs.js';

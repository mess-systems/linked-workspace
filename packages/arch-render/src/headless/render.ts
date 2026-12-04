// SPDX-License-Identifier: AGPL-3.0-only
import { readFile } from 'node:fs/promises';
import { createCanvas } from '@napi-rs/canvas';
import { renderDiagram } from '../editor/canvas.js';
import { computeDiagramExportLayout } from '../editor/export.js';
import { resolveRenderModel } from '../editor/render-view.js';
import { resolveRenderModelWithTimeLayers } from '../editor/time-layer-resolve.js';
import type { RenderView } from '@linked-workspace/arch-core';
import { loadArchProject } from '@linked-workspace/arch-core';

/** Optional render-time selectors. `viewId` chooses one view of an `ArchProject`. */
export type HeadlessRenderOptions = {
  viewId?: string;
  /** Composes `timeLayers` up to this id; omit or `'base'` for canonical present state. */
  timeLayerId?: 'base' | string;
  /** Layer ids to skip when composing (hidden layers). */
  skipTimeLayerIds?: ReadonlySet<string>;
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

  renderDiagram(
    ctx as unknown as CanvasRenderingContext2D,
    layout.width,
    layout.height,
    spec,
    layout.viewport,
    new Set(),
    { showGrid: false },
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

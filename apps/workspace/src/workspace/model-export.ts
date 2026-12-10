// SPDX-License-Identifier: AGPL-3.0-only
/**
 * HTTP export of a model (lw-chg-012-one-write-path, AC-5): the same
 * archjson / Markdown / PNG paths the editor Export menu uses.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stringifyArchProject, type LoadedIconPack } from '@linked-workspace/arch-core';
import { renderArchProjectToMarkdown } from '@linked-workspace/arch-export';
import { renderArchJsonToPngBuffer } from '@linked-workspace/arch-render/headless';
import { makeError, type WorkspaceError } from './errors.js';
import { readModel } from './models.js';

export type ExportFormat = 'archjson' | 'markdown' | 'png';

export type ModelExportOk = {
  ok: true;
  contentType: string;
  body: Buffer | string;
  filename: string;
};

export type ModelExportErr = {
  ok: false;
  status: number;
  error: WorkspaceError;
};

export type ModelExportResult = ModelExportOk | ModelExportErr;

const here = fileURLToPath(new URL('.', import.meta.url));
const defaultFontsDir = join(here, '../../public/fonts');

/**
 * Build an export payload for one model. `view` selects the PNG / single-view
 * Markdown target; omitted means the first view.
 */
export async function buildModelExport(
  archjsonDir: string,
  modelId: string,
  format: ExportFormat,
  view?: string | null,
  fontsDir: string = defaultFontsDir,
  iconPacks?: LoadedIconPack[],
): Promise<ModelExportResult> {
  const project = await readModel(archjsonDir, modelId);
  if (!project) {
    return {
      ok: false,
      status: 404,
      error: makeError('MODEL_NOT_FOUND', 'Model not found', {
        hint: 'List models with GET /api/models.',
      }),
    };
  }
  const viewId = view && view.trim() ? view.trim() : project.views[0]?.id;
  if (format === 'archjson') {
    const body = stringifyArchProject(project);
    return {
      ok: true,
      contentType: 'application/json; charset=utf-8',
      body,
      filename: `${modelId}.archjson`,
    };
  }
  if (format === 'markdown') {
    const viewName =
      project.views.find((v) => v.id === viewId)?.name ?? viewId ?? project.name;
    const body = renderArchProjectToMarkdown(project, {
      baseTitle: `${project.name}: ${viewName}`,
      viewId: viewId ?? undefined,
    });
    return {
      ok: true,
      contentType: 'text/markdown; charset=utf-8',
      body,
      filename: `${modelId}.md`,
    };
  }
  if (format === 'png') {
    const raw = stringifyArchProject(project);
    const body = await renderArchJsonToPngBuffer(raw, {
      viewId: viewId ?? undefined,
      fontsDir,
      iconPacks,
    });
    return {
      ok: true,
      contentType: 'image/png',
      body,
      filename: `${modelId}.png`,
    };
  }
  return {
    ok: false,
    status: 400,
    error: makeError('VALIDATION_FAILED', `Unknown export format`, {
      hint: 'Use format=archjson, format=markdown or format=png.',
    }),
  };
}

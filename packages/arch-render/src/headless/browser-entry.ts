// SPDX-License-Identifier: AGPL-3.0-only
import { renderDiagramExport } from '../editor/export.js';
import { resolveRenderModel } from '../editor/render-view.js';
import { loadArchProject } from '@linked-workspace/arch-core';

export const EXPORT_CANVAS_ID = 'arch-diagram-export-canvas';

function ensureBody(): HTMLElement {
  let body = document.body;
  if (!body) {
    body = document.createElement('body');
    document.documentElement.appendChild(body);
  }
  return body;
}

/** Parse JSON, render export layout, and attach canvas to `document.body` for CDP screenshot. */
export function mountExportCanvas(json: string): void {
  const spec = resolveRenderModel(loadArchProject(json));
  const { canvas } = renderDiagramExport(spec);
  canvas.id = EXPORT_CANVAS_ID;
  canvas.style.display = 'block';
  const body = ensureBody();
  body.style.margin = '0';
  body.style.background = '#FAF9F6';
  body.replaceChildren(canvas);
}

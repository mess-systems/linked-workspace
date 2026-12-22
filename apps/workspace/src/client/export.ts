// SPDX-License-Identifier: AGPL-3.0-only
/** Diagram export actions (PNG, SVG, .archjson, Markdown, Mermaid). */
import { Context as SvgContext } from 'svgcanvas';
import { archProjectFromYDoc } from '@linked-workspace/arch-collab';
import { revalidateSpec, stringifyArchProject, type RenderView } from '@linked-workspace/arch-core';
import { computeDiagramExportLayout, renderDiagram, renderDiagramExport, resolveLiveCanvasTheme } from '@linked-workspace/arch-render';
import {
  prependDiagramImageAfterTitle,
  renderArchProjectToMarkdown,
  renderDiagramMarkdown,
} from '@linked-workspace/arch-export';
import { renderMermaidFlowchart } from '@linked-workspace/arch-export';
import type { CollabContext } from './context.js';
import { toastApi } from './ui/toast.js';
import { humanizeError } from './ui/dialogs.js';
import { tr } from './i18n.js';

export function exportBasenameStem(collab: CollabContext): string {
  const fromProject = (collab.ui.projectName || '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  if (fromProject.length > 0 && fromProject !== 'untitled') {
    return fromProject.replace(/\.(archjson|md)$/i, '');
  }
  const room = collab.getRoomName()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  const base = room || 'diagram';
  return base.replace(/\.(archjson|md)$/i, '');
}

export function archjsonDownloadFilename(collab: CollabContext): string {
  return `${exportBasenameStem(collab)}.archjson`;
}

export function markdownDownloadFilename(collab: CollabContext): string {
  return `${exportBasenameStem(collab)}.md`;
}

export function downloadText(text: string, mime: string, filename: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportPng(collab: CollabContext): void {
  const { ui } = collab;
  if (!ui.spec.nodes.length) return;
  const { canvas: ec } = renderDiagramExport(ui.spec, { showLegend: ui.showLegend });
  ec.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportBasenameStem(collab)}.png`;
    a.click();
    URL.revokeObjectURL(url);
  });
}

export function exportSvg(collab: CollabContext): void {
  const { ui } = collab;
  if (!ui.spec.nodes.length) return;
  try {
    const layout = computeDiagramExportLayout(ui.spec);
    const svgCtx = new SvgContext(layout.width, layout.height);
    renderDiagram(
      svgCtx as unknown as CanvasRenderingContext2D,
      layout.width,
      layout.height,
      ui.spec,
      layout.viewport,
      new Set(),
      { showGrid: false, showLegend: ui.showLegend, theme: resolveLiveCanvasTheme() },
    );
    downloadText(
      svgCtx.getSerializedSvg(true),
      'image/svg+xml;charset=utf-8',
      `${exportBasenameStem(collab)}.svg`,
    );
  } catch (err) {
    toastApi.error(humanizeError(err));
  }
}

export function mermaidFromActiveView(collab: CollabContext): string {
  const { ui, ydoc } = collab;
  let frames: { id: string; label: string; memberElementIds: string[] }[] = [];
  try {
    const proj = archProjectFromYDoc(ydoc);
    const v = proj.views.find((x) => x.id === ui.activeViewId);
    frames = (v?.compositeSymbols ?? [])
      .filter((cs) => (cs.layoutMode ?? 'bundle') === 'frame')
      .map((cs) => ({
        id: cs.id,
        label: cs.domainLabel,
        memberElementIds: [...cs.memberElementIds],
      }));
  } catch {
    frames = [];
  }
  return renderMermaidFlowchart(ui.spec, { frames });
}

export function exportMermaid(collab: CollabContext): void {
  if (!collab.ui.spec.nodes.length) return;
  downloadText(mermaidFromActiveView(collab), 'text/plain;charset=utf-8', `${exportBasenameStem(collab)}.mmd`);
}

export function exportArchjson(collab: CollabContext): void {
  try {
    const project = archProjectFromYDoc(collab.ydoc);
    const text = stringifyArchProject(project);
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = archjsonDownloadFilename(collab);
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    toastApi.error(humanizeError(err));
  }
}

/** Markdown export — two explicit menu items: active view / all views. */
export function exportMarkdown(collab: CollabContext, allViews: boolean): void {
  const { ui, ydoc } = collab;
  void (async () => {
    const baseTitle = `Architecture diagram (${ui.projectName || collab.getRoomName()})`;

    let text: string;
    if (allViews) {
      try {
        const project = archProjectFromYDoc(ydoc);
        text = renderArchProjectToMarkdown(project, { baseTitle });
      } catch (err) {
        toastApi.error(err instanceof Error ? humanizeError(err) : tr('toast.error.invalidProject'));
        return;
      }
    } else {
      let validated: RenderView;
      try {
        validated = revalidateSpec(ui.spec);
      } catch (err) {
        toastApi.error(err instanceof Error ? humanizeError(err) : tr('toast.error.invalidDiagram'));
        return;
      }
      text = renderDiagramMarkdown(validated, { title: baseTitle });
      if (validated.nodes.length > 0) {
        const { canvas: ec } = renderDiagramExport(validated);
        const pngBlob = await new Promise<Blob | null>((resolve) => {
          ec.toBlob((b) => resolve(b), 'image/png');
        });
        if (pngBlob) {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(String(r.result));
            r.onerror = () => reject(r.error ?? new Error('Failed to read PNG blob'));
            r.readAsDataURL(pngBlob);
          });
          text = prependDiagramImageAfterTitle(text, dataUrl);
        }
      }
    }

    const mdBlob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(mdBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = markdownDownloadFilename(collab);
    a.click();
    URL.revokeObjectURL(url);
  })();
}

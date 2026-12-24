// SPDX-License-Identifier: AGPL-3.0-only
import { archProjectFromYDoc } from '@linked-workspace/arch-collab';
import { impactGraph, whereUsed, type ArchProject } from '@linked-workspace/arch-core';
import {
  computeDiagramExportLayout, NODE_HEIGHT, NODE_WIDTH, renderDiagram, resolveLiveCanvasTheme,
  resolveRenderModelForView,
} from '@linked-workspace/arch-render';
import type { CollabContext } from '../context.js';
import { tr } from '../i18n.js';
import { relationLabel } from '../type-labels.js';

function button(label: string, testid: string, run: () => void) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn';
  b.textContent = label;
  b.dataset.testid = testid;
  b.onclick = run;
  return b;
}

function dialog(title: string) {
  const box = document.createElement('dialog');
  box.className = 'graph-dialog';
  box.dataset.testid = 'graph-dialog';
  box.setAttribute('aria-label', title);
  const heading = document.createElement('strong');
  heading.textContent = title;
  box.append(button(tr('graph.close'), 'graph-close', () => box.close()), heading);
  box.onclose = () => box.remove();
  box.onkeydown = e => e.stopPropagation();
  document.body.append(box);
  return box;
}

function focusElement(c: CollabContext, viewId: string, id: string) {
  c.selectView(viewId);
  const { ui, canvas } = c;
  const node = ui.spec.nodes.find(n => (n.archElementId ?? n.id) === id);
  if (!node) return;
  ui.selected.clear();
  ui.selected.add(node.id);
  c.openDock('inspector');
  ui.scale = Math.max(1, ui.scale);
  ui.offsetX = canvas.clientWidth / 2 - (node.x + (node.width ?? NODE_WIDTH) / 2) * ui.scale;
  ui.offsetY = canvas.clientHeight / 2 - (node.y + (node.height ?? NODE_HEIGHT) / 2) * ui.scale;
  ui.dirty = true;
}

export function findElement(c: CollabContext) {
  const project = archProjectFromYDoc(c.ydoc);
  const box = dialog(tr('shortcut.find-element'));
  const search = document.createElement('input');
  search.type = 'search';
  search.dataset.testid = 'graph-search';
  search.setAttribute('aria-label', tr('shortcut.find-element'));
  const results = document.createElement('div');
  function refresh() {
    results.replaceChildren();
    const q = search.value.trim().toLowerCase();
    for (const el of project.elements) {
      if (!(el.name + ' ' + el.id).toLowerCase().includes(q)) continue;
      const views = whereUsed(project, el.id);
      const view = views.find(v => v.id === c.ui.activeViewId) ?? views[0];
      if (!view) continue;
      results.append(button(el.name + ' · ' + view.name, 'find-' + el.id, () => {
        box.close();
        focusElement(c, view.id, el.id);
      }));
    }
    if (!results.childElementCount) results.textContent = tr('graph.empty');
  }
  search.oninput = refresh;
  search.onkeydown = e => { if (e.key === 'Enter') results.querySelector('button')?.click(); };
  box.append(search, results);
  refresh();
  box.showModal();
  search.focus();
}

function showGraph(project: ArchProject, id: string, full: boolean) {
  const box = dialog(tr(full ? 'graph.impact' : 'graph.neighborhood'));
  const depth = document.createElement('input');
  depth.type = 'number';
  depth.min = '1';
  depth.value = '1';
  depth.dataset.testid = 'graph-depth';
  const filters = new Map<string, HTMLInputElement>();
  const output = document.createElement('div');
  output.className = 'graph-output';
  function draw() {
    const types = new Set([...filters].filter(([, input]) => input.checked).map(([type]) => type));
    const graph = impactGraph(project, id, full ? Infinity : Math.max(1, depth.valueAsNumber || 1),
      'both', full ? undefined : types);
    const spec = resolveRenderModelForView(project, graph.view);
    const layout = computeDiagramExportLayout(spec);
    const canvas = document.createElement('canvas');
    canvas.dataset.testid = 'graph-canvas';
    const ratio = Math.min(window.devicePixelRatio, 8192 / Math.max(layout.width, layout.height));
    canvas.width = Math.ceil(layout.width * ratio);
    canvas.height = Math.ceil(layout.height * ratio);
    canvas.style.width = layout.width + 'px';
    canvas.style.height = layout.height + 'px';
    const ctx = canvas.getContext('2d')!;
    ctx.scale(ratio, ratio);
    renderDiagram(ctx, layout.width, layout.height, spec, layout.viewport, new Set([id]),
      { showGrid: false, showLegend: false, theme: resolveLiveCanvasTheme() });
    const names = new Map(project.elements.map(e => [e.id, e.name]));
    const list = document.createElement('ul');
    for (const r of graph.relations) {
      const li = document.createElement('li');
      li.textContent = [names.get(r.source), relationLabel(r.type), names.get(r.target)].join(' → ');
      list.append(li);
    }
    output.replaceChildren(canvas, list);
  }
  if (!full) {
    const controls = document.createElement('div');
    const label = document.createElement('label');
    label.append(tr('graph.depth'), depth);
    depth.oninput = draw;
    controls.append(label);
    for (const type of new Set(project.relations.map(r => r.type))) {
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = true;
      input.dataset.testid = 'filter-' + type;
      input.onchange = draw;
      filters.set(type, input);
      const label = document.createElement('label');
      label.append(input, relationLabel(type));
      controls.append(label);
    }
    box.append(controls);
  }
  box.append(output);
  box.showModal();
  draw();
}

export function graphControls(c: CollabContext, id: string, project: ArchProject) {
  const controls = document.createElement('section');
  controls.dataset.testid = 'graph-controls';
  const title = document.createElement('strong');
  title.textContent = tr('graph.views');
  controls.append(title);
  for (const v of whereUsed(project, id)) {
    controls.append(button(v.name, 'jump-' + v.id, () => focusElement(c, v.id, id)));
  }
  controls.append(
    button(tr('graph.neighborhood'), 'graph-neighborhood', () => showGraph(archProjectFromYDoc(c.ydoc), id, false)),
    button(tr('graph.impact'), 'graph-impact', () => showGraph(archProjectFromYDoc(c.ydoc), id, true)),
  );
  return controls;
}

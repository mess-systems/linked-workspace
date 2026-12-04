// SPDX-License-Identifier: AGPL-3.0-only
/** Copy / paste / duplicate over the local selection (clipboard history). */
import {
  appendElementAddInTimeLayer,
  appendRelationAddInTimeLayer,
  archProjectFromYDoc,
  getActiveTimeLayerId,
  renderViewFromYDoc,
  yWriteEdge,
  yWriteElement,
  yWriteViewNode,
} from '@linked-workspace/arch-collab';
import { composeTimeLayeredProject, type ArchElement, type ArchProject, type ArchRelation } from '@linked-workspace/arch-core';
import { parseSyntheticCompositeDiagramId } from '@linked-workspace/arch-render';
import type { ClipboardPayload, CollabContext, CopiedNodeSeed } from './context.js';
import { toastApi } from './ui/toast.js';
import { humanizeError } from './ui/dialogs.js';

export function freshId(prefix: 'el' | 'rel'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function copySelection(collab: CollabContext): boolean {
  const { ui, ydoc } = collab;
  const semIds: string[] = [];
  for (const id of ui.selected) {
    const n = ui.spec.nodes.find((x) => x.id === id);
    if (!n || n.type === 'GROUPING' || parseSyntheticCompositeDiagramId(n.id) !== null) continue;
    semIds.push(n.archElementId ?? n.id);
  }
  if (semIds.length === 0) return false;
  let project: ArchProject;
  try {
    project = archProjectFromYDoc(ydoc);
  } catch {
    return false;
  }
  const activeTl = getActiveTimeLayerId(ydoc);
  const merged =
    activeTl !== 'base' && (project.timeLayers?.length ?? 0) > 0
      ? composeTimeLayeredProject(project, activeTl).merged
      : project;
  const inSet = new Set(semIds);
  const elements: ArchElement[] = [];
  const seeds = new Map<string, CopiedNodeSeed>();
  for (const semId of semIds) {
    const el = merged.elements.find((e) => e.id === semId);
    if (!el) continue;
    elements.push(JSON.parse(JSON.stringify(el)) as ArchElement);
    const specNode = ui.spec.nodes.find(
      (n) => (n.archElementId ?? n.id) === semId && n.type !== 'GROUPING',
    );
    const vn = merged.views
      .find((v) => v.id === ui.activeViewId)
      ?.viewNodes.find((v) => v.elementId === semId);
    const seed: CopiedNodeSeed = {
      x: specNode?.x ?? vn?.x ?? 0,
      y: specNode?.y ?? vn?.y ?? 0,
    };
    const width = specNode?.width ?? vn?.width;
    const height = specNode?.height ?? vn?.height;
    if (width !== undefined) seed.width = width;
    if (height !== undefined) seed.height = height;
    if (vn?.kind !== undefined) seed.kind = vn.kind;
    if (vn?.fill !== undefined) seed.fill = vn.fill;
    if (vn?.stroke !== undefined) seed.stroke = vn.stroke;
    if (vn?.icon !== undefined) seed.icon = vn.icon;
    if (vn?.fontSize !== undefined) seed.fontSize = vn.fontSize;
    seeds.set(semId, seed);
  }
  if (elements.length === 0) return false;
  const relations = merged.relations
    .filter((r) => inSet.has(r.source) && inSet.has(r.target))
    .map((r) => JSON.parse(JSON.stringify(r)) as ArchRelation);
  collab.clipboard = { elements, seeds, relations };
  collab.pasteGeneration = 0;
  return true;
}

export function pasteClipboard(collab: CollabContext): void {
  const { ui, ydoc } = collab;
  const clipboard = collab.clipboard;
  if (!clipboard || clipboard.elements.length === 0) return;
  if (!collab.requireWriteAccess()) return;
  if (!collab.canEditCanvas()) return;
  const activeTl = getActiveTimeLayerId(ydoc);
  collab.pasteGeneration += 1;
  const offset = 24 * collab.pasteGeneration;
  const idMap = new Map<string, string>();
  for (const el of clipboard.elements) idMap.set(el.id, freshId('el'));
  try {
    for (const el of clipboard.elements) {
      const newId = idMap.get(el.id)!;
      const seed = clipboard.seeds.get(el.id) ?? { x: 0, y: 0 };
      if (activeTl === 'base') {
        yWriteElement(ydoc, { ...el, id: newId });
        yWriteViewNode(ydoc, { elementId: newId, ...seed, x: seed.x + offset, y: seed.y + offset }, ui.activeViewId);
      } else {
        appendElementAddInTimeLayer(ydoc, activeTl, { ...el, id: newId }, ui.activeViewId, {
          ...seed,
          x: seed.x + offset,
          y: seed.y + offset,
        });
      }
    }
    for (const rel of clipboard.relations) {
      const newRel = {
        ...rel,
        id: freshId('rel'),
        source: idMap.get(rel.source)!,
        target: idMap.get(rel.target)!,
      };
      if (activeTl === 'base') {
        yWriteEdge(ydoc, { id: newRel.id, source: newRel.source, target: newRel.target, label: newRel.label ?? '', relationType: newRel.type });
      } else {
        appendRelationAddInTimeLayer(ydoc, activeTl, newRel);
      }
    }
  } catch (err) {
    toastApi.error(humanizeError(err));
    return;
  }
  try {
    const spec = renderViewFromYDoc(ydoc);
    const newIds = new Set(idMap.values());
    ui.selected.clear();
    for (const n of spec.nodes) {
      if (n.archElementId && newIds.has(n.archElementId)) ui.selected.add(n.id);
    }
  } catch {
    /* selection refresh is best-effort */
  }
  ui.dirty = true;
}

export function duplicateSelection(collab: CollabContext): void {
  const savedClipboard = collab.clipboard;
  const savedGeneration = collab.pasteGeneration;
  if (!copySelection(collab)) return;
  pasteClipboard(collab);
  collab.clipboard = savedClipboard;
  collab.pasteGeneration = savedGeneration;
}

/** Attach clipboard actions to the shared context. */
export function installHistory(collab: CollabContext): void {
  collab.copySelection = () => copySelection(collab);
  collab.pasteClipboard = () => pasteClipboard(collab);
  collab.duplicateSelection = () => duplicateSelection(collab);
}

export type { ClipboardPayload };

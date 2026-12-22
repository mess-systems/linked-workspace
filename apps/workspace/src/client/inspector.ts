// SPDX-License-Identifier: AGPL-3.0-only
/** Element / relation inspector popups (edit, connect, edge) and their state. */
import {
  appendRelationDeprecateInTimeLayer,
  archProjectFromYDoc,
  getActiveTimeLayerId,
  isSliceOnlyRelation,
  relationsMap,
  removeSliceOnlyRelationFromTimeLayer,
  yDeleteViewEdgesAcrossViews,
} from '@linked-workspace/arch-collab';
import {
  composeTimeLayeredProject,
  type ArchRelationType,
  type EdgeFlow,
  type RenderEdge,
  type RenderNode,
} from '@linked-workspace/arch-core';
import {
  lineageMapsForActiveLayer,
  parseSyntheticCompositeDiagramId,
  resolveFlow,
  resolveFlowArrowStyle,
  resolveLiveCanvasTheme,
  resolvePresentation,
  type ResolvedPresentation,
} from '@linked-workspace/arch-render';
import type { CollabContext } from './context.js';
import { toastApi } from './ui/toast.js';
import { confirmDialog, humanizeError } from './ui/dialogs.js';
import { tr } from './i18n.js';

/* ------------------------------------------------------------------ */
/* Dirty tracking for edit/edge popups (B-02): Escape, the header     */
/* close button and click-outside ask before discarding edits.         */
/* ------------------------------------------------------------------ */

const EDIT_POPUP_FIELDS = [
  'edit-title',
  'edit-description',
  'edit-tags',
  'edit-type',
  'edit-kind',
  'edit-fill',
  'edit-stroke',
  'edit-properties',
];
const EDGE_POPUP_FIELDS = ['edge-relation-type', 'edge-flow', 'edge-label', 'edge-properties'];

const popupSnapshots: Partial<Record<'edit-popup' | 'edge-popup', Record<string, string>>> = {};

function fieldValue(id: string): string {
  const el = document.getElementById(id);
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement
    ? el.value
    : '';
}

function snapshotPopup(popupId: 'edit-popup' | 'edge-popup'): void {
  const fields = popupId === 'edit-popup' ? EDIT_POPUP_FIELDS : EDGE_POPUP_FIELDS;
  const snap: Record<string, string> = {};
  for (const f of fields) snap[f] = fieldValue(f);
  popupSnapshots[popupId] = snap;
}

export function isPopupDirty(popupId: 'edit-popup' | 'edge-popup'): boolean {
  const snap = popupSnapshots[popupId];
  if (!snap) return false;
  const fields = popupId === 'edit-popup' ? EDIT_POPUP_FIELDS : EDGE_POPUP_FIELDS;
  return fields.some((f) => fieldValue(f) !== snap[f]);
}

function closePopupNow(collab: CollabContext, popupId: 'edit-popup' | 'edge-popup'): void {
  if (popupId === 'edit-popup') {
    const pop = document.getElementById('edit-popup');
    if (pop) pop.style.display = 'none';
    collab.ui.editingCompositeContext = null;
    collab.ui.editingNodeId = null;
  } else {
    collab.closeEdgePopup();
  }
}

/**
 * Close an edit/edge popup the way the user asked (Escape, header close
 * button, click outside). A dirty form first asks via confirmDialog:
 * Cancel keeps the popup and the typed input, Confirm closes without
 * applying. A clean form closes immediately and focus returns to canvas.
 */
export function requestClosePopup(
  collab: CollabContext,
  popupId: 'edit-popup' | 'edge-popup',
  opts?: { focusCanvas?: boolean },
): void {
  const pop = document.getElementById(popupId);
  if (!pop || getComputedStyle(pop).display === 'none') return;
  const close = (): void => {
    closePopupNow(collab, popupId);
    if (opts?.focusCanvas) {
      (document.activeElement as HTMLElement | null)?.blur?.();
      (document.getElementById('canvas') as HTMLElement | null)?.focus?.();
    }
  };
  if (!isPopupDirty(popupId)) {
    close();
    return;
  }
  void confirmDialog({
    titleKey: 'popup.dirty.title',
    bodyKey: 'popup.dirty.body',
    confirmKey: 'popup.dirty.discard',
    cancelKey: 'dialog.cancel',
    danger: true,
  }).then((ok) => {
    if (ok) close();
  });
}

/**
 * Show a popup and clamp its position so the whole box (including the sticky
 * action row) stays inside the window viewport (A1). Coordinates are viewport
 * coordinates (clientX/clientY), matching the absolute positioning of .popup.
 */
export function showPopupClamped(pop: HTMLElement, x: number, y: number): void {
  const margin = 8;
  pop.style.display = 'block';
  pop.style.left = '0px';
  pop.style.top = '0px';
  const w = pop.offsetWidth;
  const h = pop.offsetHeight;
  const maxX = Math.max(margin, window.innerWidth - w - margin);
  const maxY = Math.max(margin, window.innerHeight - h - margin);
  pop.style.left = `${Math.min(Math.max(margin, x), maxX)}px`;
  pop.style.top = `${Math.min(Math.max(margin, y), maxY)}px`;
  // A5: move focus into the popup so Escape/keys are handled there and the
  // first field is ready for typing.
  const first = pop.querySelector('input, textarea, select') as HTMLElement | null;
  first?.focus();
}

export function applyEditPopupReadonlyState(collab: CollabContext): void {
  const { ui } = collab;
  const ro = !ui.canWrite;
  for (const id of ['edit-title', 'edit-description', 'edit-tags', 'edit-properties', 'edit-fill', 'edit-stroke']) {
    const el = document.getElementById(id);
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      el.readOnly = ro;
    }
  }
  const typ = document.getElementById('edit-type') as HTMLSelectElement | null;
  const kind = document.getElementById('edit-kind') as HTMLSelectElement | null;
  if (typ) typ.disabled = ro || !!ui.editingCompositeContext;
  if (kind) kind.disabled = ro || !!ui.editingCompositeContext;
  const save = document.getElementById('edit-save');
  const del = document.getElementById('edit-delete');
  if (save) save.style.display = ro ? 'none' : 'block';
  if (del) del.style.display = ro ? 'none' : 'block';
}

export function openEditPopup(collab: CollabContext, node: RenderNode, screenX: number, screenY: number): void {
  const { ui, ydoc } = collab;
  ui.editingCompositeContext = null;
  const parsedGrouping =
    node.type === 'GROUPING' ? parseSyntheticCompositeDiagramId(node.id) : null;
  if (node.type === 'GROUPING' && parsedGrouping?.mode === 'frame') {
    const project = archProjectFromYDoc(ydoc);
    const view = project.views.find((v) => v.id === ui.activeViewId);
    const cs = view?.compositeSymbols?.find((c) => c.id === parsedGrouping.compositeId);
    ui.editingCompositeContext = {
      viewId: parsedGrouping.viewId,
      compositeId: parsedGrouping.compositeId,
    };
    ui.editingNodeId = node.id;
    (document.getElementById('edit-title') as HTMLInputElement).value = cs?.domainLabel ?? node.title;
    (document.getElementById('edit-description') as HTMLTextAreaElement).value =
      cs?.documentation ?? '';
    (document.getElementById('edit-tags') as HTMLInputElement).value = '';
    collab.prepareEditTypeSelectForCurrent('GROUPING');
    const kindSel = document.getElementById('edit-kind') as HTMLSelectElement;
    if (kindSel) kindSel.value = cs?.kind ?? '';
    (document.getElementById('edit-fill') as HTMLInputElement).value = cs?.fill ?? '';
    (document.getElementById('edit-stroke') as HTMLInputElement).value = cs?.stroke ?? '';
    (document.getElementById('edit-properties') as HTMLTextAreaElement).value = JSON.stringify(
      {
        stroke: cs?.stroke ?? resolveLiveCanvasTheme().borderStrong,
        fill: cs?.fill ?? 'rgba(30,41,59,0.45)',
      },
      null,
      2,
    );
    const originEl = document.getElementById('edit-origin');
    if (originEl) originEl.textContent = tr('inspector.originGrouping');
    const pop = document.getElementById('edit-popup');
    if (pop) {
      showPopupClamped(pop, screenX, screenY);
    }
    snapshotPopup('edit-popup');
    applyEditPopupReadonlyState(collab);
    return;
  }

  const project = archProjectFromYDoc(ydoc);
  const activeTl = getActiveTimeLayerId(ydoc);
  const merged =
    activeTl !== 'base' && (project.timeLayers?.length ?? 0) > 0
      ? composeTimeLayeredProject(project, activeTl).merged
      : project;
  const semId = node.archElementId ?? node.id;
  const element = merged.elements.find((e) => e.id === semId);

  (document.getElementById('edit-title') as HTMLInputElement).value = node.title;
  (document.getElementById('edit-description') as HTMLTextAreaElement).value = node.subtitle;
  (document.getElementById('edit-tags') as HTMLInputElement).value =
    element?.tags?.join(', ') ?? '';
  collab.prepareEditTypeSelectForCurrent(node.type);
  const kindSel = document.getElementById('edit-kind') as HTMLSelectElement;
  const view = merged.views.find((v) => v.id === ui.activeViewId);
  const vn = view?.viewNodes.find((n) => n.elementId === semId);
  kindSel.value = vn?.kind ?? '';
  (document.getElementById('edit-fill') as HTMLInputElement).value = vn?.fill ?? '';
  (document.getElementById('edit-stroke') as HTMLInputElement).value = vn?.stroke ?? '';
  (document.getElementById('edit-properties') as HTMLTextAreaElement).value = JSON.stringify(
    node.properties ?? {},
    null,
    2,
  );
  const originEl = document.getElementById('edit-origin');
  if (originEl) {
    try {
      const { elementLineage } = lineageMapsForActiveLayer(project, activeTl);
      const lin = elementLineage.get(semId);
      const kind = lin?.kind ?? 'unknown';
      originEl.textContent =
        activeTl === 'base'
          ? `${tr('inspector.origin')} · ${kind}`
          : tr('inspector.originLayer', { layer: activeTl, kind });
    } catch {
      originEl.textContent = '';
    }
  }
  const pop = document.getElementById('edit-popup');
  if (pop) {
    showPopupClamped(pop, screenX, screenY);
  }
  snapshotPopup('edit-popup');
  applyEditPopupReadonlyState(collab);
}

/**
 * lw-chg-032 P7.4/P7.5: presentation for the connect/edge popup flow previews.
 * The popups carry no view context, so the preview resolves against the
 * built-in default profile plus the live document theme; the canvas itself
 * resolves through the active view's profile.
 */
function previewPresentation(): ResolvedPresentation {
  return resolvePresentation({ theme: resolveLiveCanvasTheme() });
}

export function updateConnectFlowPreview(): void {
  const relSel = document.getElementById('connect-relation-type') as HTMLSelectElement | null;
  const flowSel = document.getElementById('connect-flow') as HTMLSelectElement | null;
  const line = document.getElementById('connect-flow-preview-line');
  const arrow = document.getElementById('connect-flow-preview-arrow');
  const lbl = document.getElementById('connect-flow-preview-label');
  if (!relSel || !flowSel || !line || !arrow || !lbl) return;
  const rt = relSel.value as ArchRelationType;
  const explicit = flowSel.value as EdgeFlow | '';
  const flow: EdgeFlow = resolveFlow({
    flow: explicit === '' ? undefined : (explicit as EdgeFlow),
    relationType: rt,
  });
  const style = resolveFlowArrowStyle(previewPresentation(), rt, flow);
  line.setAttribute('stroke', style.color);
  line.setAttribute('stroke-width', String(style.width * 1.5));
  line.setAttribute('stroke-dasharray', style.dash.length ? style.dash.join(',') : '');
  arrow.setAttribute('fill', style.color);
  lbl.textContent = flow;
}

export function openConnectPopup(collab: CollabContext, screenX: number, screenY: number): void {
  if (!collab.canEditCanvas()) {
    toastApi.info(tr('toast.info.noWriteAccess'));
    return;
  }
  const relSel = document.getElementById('connect-relation-type') as HTMLSelectElement;
  const flowSel = document.getElementById('connect-flow') as HTMLSelectElement;
  const labelInput = document.getElementById('connect-label') as HTMLInputElement;
  const propsInput = document.getElementById('connect-properties') as HTMLTextAreaElement;
  relSel.value = 'SERVING';
  flowSel.value = '';
  labelInput.value = '';
  propsInput.value = '{}';
  updateConnectFlowPreview();
  const pop = document.getElementById('connect-popup');
  if (pop) {
    showPopupClamped(pop, screenX, screenY);
  }
}

export function updateEdgeFlowPreview(): void {
  const relSel = document.getElementById('edge-relation-type') as HTMLSelectElement | null;
  const flowSel = document.getElementById('edge-flow') as HTMLSelectElement | null;
  const line = document.getElementById('edge-flow-preview-line');
  const arrow = document.getElementById('edge-flow-preview-arrow');
  const lbl = document.getElementById('edge-flow-preview-label');
  if (!relSel || !flowSel || !line || !arrow || !lbl) return;
  const rt = relSel.value as ArchRelationType;
  const explicit = flowSel.value as EdgeFlow | '';
  const flow: EdgeFlow = resolveFlow({
    flow: explicit === '' ? undefined : (explicit as EdgeFlow),
    relationType: rt,
  });
  const style = resolveFlowArrowStyle(previewPresentation(), rt, flow);
  line.setAttribute('stroke', style.color);
  line.setAttribute('stroke-width', String(style.width * 1.5));
  line.setAttribute('stroke-dasharray', style.dash.length ? style.dash.join(',') : '');
  arrow.setAttribute('fill', style.color);
  lbl.textContent = flow;
}

export function applyEdgePopupReadonlyState(
  collab: CollabContext,
  opts: { baseReadonly: boolean; inheritedReadonly: boolean },
): void {
  const { ui } = collab;
  const semanticRo = opts.baseReadonly || opts.inheritedReadonly;
  const flowRo = opts.baseReadonly || !ui.canWrite;
  const relSel = document.getElementById('edge-relation-type') as HTMLSelectElement | null;
  const flowSel = document.getElementById('edge-flow') as HTMLSelectElement | null;
  const label = document.getElementById('edge-label') as HTMLInputElement | null;
  const props = document.getElementById('edge-properties') as HTMLTextAreaElement | null;
  if (relSel) relSel.disabled = semanticRo;
  if (flowSel) flowSel.disabled = flowRo;
  if (label) label.readOnly = semanticRo;
  if (props) props.readOnly = semanticRo;
  const save = document.getElementById('edge-save');
  const del = document.getElementById('edge-delete');
  const hideSave = opts.baseReadonly || (!collab.canEditCanvas() && !ui.canWrite);
  if (save) save.style.display = hideSave ? 'none' : 'block';
  if (del) del.style.display = hideSave || !collab.canEditCanvas() ? 'none' : 'block';
}

export function openEdgePopup(collab: CollabContext, edge: RenderEdge, screenX: number, screenY: number): void {
  const { ui, ydoc } = collab;
  ui.editingEdgeId = edge.id;
  ui.selected.clear();
  ui.selected.add(edge.id);
  const relSel = document.getElementById('edge-relation-type') as HTMLSelectElement;
  const flowSel = document.getElementById('edge-flow') as HTMLSelectElement;
  const labelInput = document.getElementById('edge-label') as HTMLInputElement;
  const propsInput = document.getElementById('edge-properties') as HTMLTextAreaElement;
  relSel.value = edge.relationType ?? 'SERVING';
  flowSel.value = edge.flow ?? '';
  labelInput.value = edge.label ?? '';
  propsInput.value = JSON.stringify(edge.properties ?? {}, null, 2);
  updateEdgeFlowPreview();

  const activeTl = getActiveTimeLayerId(ydoc);
  const relId = edge.archRelationId ?? edge.id;
  const baseReadonly = !ui.canWrite;
  const sliceOnly = !baseReadonly && isSliceOnlyRelation(ydoc, activeTl, relId);
  const inheritedReadonly = !baseReadonly && !sliceOnly && activeTl !== 'base';

  const originEl = document.getElementById('edge-origin');
  if (originEl) {
    if (baseReadonly) {
      originEl.textContent = tr('edge.originReadonly');
    } else if (activeTl === 'base') {
      originEl.textContent = tr('edge.originBaseline');
    } else if (inheritedReadonly) {
      originEl.textContent = tr('edge.originInherited');
    } else {
      originEl.textContent = tr('edge.originLayer', { layer: activeTl });
    }
  }

  applyEdgePopupReadonlyState(collab, { baseReadonly, inheritedReadonly });
  const pop = document.getElementById('edge-popup');
  if (pop) {
    showPopupClamped(pop, screenX, screenY);
  }
  snapshotPopup('edge-popup');
}

export function closeEdgePopup(collab: CollabContext): void {
  const pop = document.getElementById('edge-popup');
  if (pop) pop.style.display = 'none';
  collab.ui.editingEdgeId = null;
}

export function deleteEdgeById(collab: CollabContext, edgeId: string): void {
  const { ui, ydoc } = collab;
  if (!collab.canEditCanvas()) return;
  const ed = ui.spec.edges.find((x) => x.id === edgeId);
  if (!ed) return;
  const relId = ed.archRelationId ?? edgeId;
  const activeTl = getActiveTimeLayerId(ydoc);
  try {
    if (isSliceOnlyRelation(ydoc, activeTl, relId)) {
      removeSliceOnlyRelationFromTimeLayer(ydoc, activeTl, relId);
    } else if (relationsMap(ydoc).has(relId)) {
      appendRelationDeprecateInTimeLayer(ydoc, activeTl, relId);
    } else {
      // Orphaned viewEdge / stale selection — drop layout rows only.
      yDeleteViewEdgesAcrossViews(ydoc, relId);
    }
  } catch (err) {
    toastApi.error(humanizeError(err));
    return;
  }
  ui.selected.delete(edgeId);
  if (ui.routeEdit?.edgeId === edgeId) collab.exitRouteEdit();
  closeEdgePopup(collab);
  ui.dirty = true;
}

/** Attach inspector actions to the shared context. */
export function installInspector(collab: CollabContext): void {
  collab.applyEditPopupReadonlyState = () => applyEditPopupReadonlyState(collab);
  collab.openEditPopup = (node, x, y) => openEditPopup(collab, node, x, y);
  collab.updateConnectFlowPreview = updateConnectFlowPreview;
  collab.openConnectPopup = (x, y) => openConnectPopup(collab, x, y);
  collab.updateEdgeFlowPreview = updateEdgeFlowPreview;
  collab.applyEdgePopupReadonlyState = (opts) => applyEdgePopupReadonlyState(collab, opts);
  collab.openEdgePopup = (edge, x, y) => openEdgePopup(collab, edge, x, y);
  collab.closeEdgePopup = () => closeEdgePopup(collab);
  collab.deleteEdgeById = (id) => deleteEdgeById(collab, id);
}

// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P5 (design D): inline edge label editor. An absolutely positioned
 * input over the canvas at the shared label rectangle (edgeLabelRect, the same
 * rectangle the renderer draws). Enter or blur saves through the same write
 * path as the edge dialog (yPatchRelation / patchRelationAddInTimeLayer, one
 * undo step); Escape cancels; IME composition is respected; an empty value
 * removes the label. Read-only relations (inherited baseline in a time layer,
 * read-only session) never open the editor: the read-only edge dialog opens
 * instead and shows the reason (AC-31).
 */
import type { RenderEdge } from '@linked-workspace/arch-core';
import {
  computeEdgePath,
  duplicateOffsetMap,
  edgeLabelRect,
  FONT_MONO,
  type EdgeLabelMeasure,
} from '@linked-workspace/arch-render';
import {
  getActiveTimeLayerId,
  isSliceOnlyRelation,
  patchRelationAddInTimeLayer,
  yPatchRelation,
} from '@linked-workspace/arch-collab';
import type { CollabContext } from './context.js';
import { tr } from './i18n.js';
import { toastApi } from './ui/toast.js';
import { humanizeError } from './ui/dialogs.js';

export const EDGE_LABEL_EDITOR_TESTID = 'edge-label-editor';
const INPUT_ID = 'edge-label-editor';

let measureCtx: CanvasRenderingContext2D | null = null;
let sharedMeasure: EdgeLabelMeasure | null = null;

/**
 * Label text measurement in screen px, matching the font drawEdge uses
 * (`10 * scale` px FONT_MONO). Measured on an offscreen context so the main
 * canvas state is never touched.
 */
export function edgeLabelMeasure(): EdgeLabelMeasure {
  if (!sharedMeasure) {
    sharedMeasure = (text: string, scale: number): number => {
      if (!measureCtx) {
        measureCtx = document.createElement('canvas').getContext('2d');
      }
      if (!measureCtx || typeof measureCtx.measureText !== 'function') {
        return text.length * 6 * scale;
      }
      measureCtx.font = `${10 * scale}px ${FONT_MONO}`;
      return measureCtx.measureText(text).width;
    };
  }
  return sharedMeasure;
}

/** True when the relation behind the edge must not open the inline editor. */
export function edgeLabelEditBlocked(collab: CollabContext, edge: RenderEdge): boolean {
  const { ui, ydoc } = collab;
  if (!ui.canWrite || !collab.canEditCanvas()) return true;
  const activeTl = getActiveTimeLayerId(ydoc);
  if (activeTl === 'base') return false;
  const relId = edge.archRelationId ?? edge.id;
  // A relation created in this layer is editable; an inherited baseline one is not.
  return !isSliceOnlyRelation(ydoc, activeTl, relId);
}

type OpenEditor = { edgeId: string; input: HTMLInputElement };
let openEditor: OpenEditor | null = null;

function viewportOf(collab: CollabContext): { offsetX: number; offsetY: number; scale: number } {
  const { ui } = collab;
  return { offsetX: ui.offsetX, offsetY: ui.offsetY, scale: ui.scale };
}

/** Client coordinates of the label rectangle center (for dialog positioning). */
function labelClientPoint(collab: CollabContext, edge: RenderEdge): { x: number; y: number } | null {
  const canvas = document.getElementById('canvas') as HTMLCanvasElement | null;
  const { ui } = collab;
  const src = ui.spec.nodes.find((n) => n.id === edge.source);
  const tgt = ui.spec.nodes.find((n) => n.id === edge.target);
  if (!canvas || !src || !tgt) return null;
  const viewport = viewportOf(collab);
  const offsets = duplicateOffsetMap(ui.spec.edges);
  const path = computeEdgePath(edge, src, tgt, viewport, offsets.get(edge.id) ?? 0);
  if (!path) return null;
  const rect = edgeLabelRect(edge, path, viewport, edgeLabelMeasure(), ui.spec.nodes);
  const canvasRect = canvas.getBoundingClientRect();
  return {
    x: canvasRect.left + rect.x + rect.w / 2,
    y: canvasRect.top + rect.y + rect.h / 2,
  };
}

/** Save through the same write path as the edge dialog; one transaction, one undo step. */
function saveLabel(collab: CollabContext, edge: RenderEdge, rawValue: string): void {
  const { ydoc } = collab;
  const value = rawValue.trim();
  if (value === (edge.label ?? '')) return;
  const relId = edge.archRelationId ?? edge.id;
  const activeTl = getActiveTimeLayerId(ydoc);
  const label = value.length > 0 ? value : null;
  try {
    if (activeTl === 'base') {
      yPatchRelation(ydoc, relId, { label });
    } else if (isSliceOnlyRelation(ydoc, activeTl, relId)) {
      patchRelationAddInTimeLayer(ydoc, activeTl, relId, { label });
    }
    // Inherited baseline relation in a time layer: read-only, guarded at open.
  } catch (err) {
    toastApi.error(humanizeError(err));
  }
}

function closeEditor(collab: CollabContext): void {
  if (!openEditor) return;
  const { input } = openEditor;
  openEditor = null;
  input.remove();
  collab.ui.dirty = true;
}

function openEditorAt(collab: CollabContext, edge: RenderEdge): void {
  closeEditor(collab);
  const canvas = document.getElementById('canvas') as HTMLCanvasElement | null;
  const container = document.getElementById('canvas-container');
  const { ui } = collab;
  const src = ui.spec.nodes.find((n) => n.id === edge.source);
  const tgt = ui.spec.nodes.find((n) => n.id === edge.target);
  if (!canvas || !container || !src || !tgt) return;
  const viewport = viewportOf(collab);
  const offsets = duplicateOffsetMap(ui.spec.edges);
  const path = computeEdgePath(edge, src, tgt, viewport, offsets.get(edge.id) ?? 0);
  if (!path) return;
  const rect = edgeLabelRect(edge, path, viewport, edgeLabelMeasure(), ui.spec.nodes);
  const canvasRect = canvas.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  const scale = ui.scale;
  // Scaled with zoom (AC-32), with a floor so the field stays usable when the
  // label itself is below the level-of-detail gate.
  const fontPx = Math.max(10 * scale, 9);

  const input = document.createElement('input');
  input.id = INPUT_ID;
  input.type = 'text';
  input.value = edge.label ?? '';
  input.dataset.testid = EDGE_LABEL_EDITOR_TESTID;
  input.setAttribute('aria-label', tr('edge.labelEditorAria'));
  // Centered on the label rectangle so the field sits on the label at any zoom.
  const w = Math.max(rect.w, 48);
  const h = Math.max(rect.h, fontPx + 8);
  const cx = canvasRect.left - containerRect.left + rect.x + rect.w / 2;
  const cy = canvasRect.top - containerRect.top + rect.y + rect.h / 2;
  input.style.left = `${cx - w / 2}px`;
  input.style.top = `${cy - h / 2}px`;
  input.style.width = `${w}px`;
  input.style.height = `${h}px`;
  input.style.fontSize = `${fontPx}px`;

  let done = false;
  let composing = false;
  const finish = (save: boolean): void => {
    if (done) return;
    done = true;
    const value = input.value;
    openEditor = null;
    input.remove();
    if (save) saveLabel(collab, edge, value);
    ui.dirty = true;
  };
  input.addEventListener('keydown', (e) => {
    // Keep canvas shortcuts away while typing in the field.
    e.stopPropagation();
    if (e.code === 'Escape') {
      e.preventDefault();
      finish(false);
      return;
    }
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      if (composing || e.isComposing) return; // IME composition in progress
      e.preventDefault();
      finish(true);
    }
  });
  input.addEventListener('compositionstart', () => {
    composing = true;
  });
  input.addEventListener('compositionend', () => {
    composing = false;
  });
  input.addEventListener('blur', () => finish(true));

  container.appendChild(input);
  openEditor = { edgeId: edge.id, input };
  input.focus();
  input.select();
  ui.dirty = true;
}

export function installEdgeLabelEditor(collab: CollabContext): void {
  collab.openEdgeLabelEditor = (edge) => openEditorAt(collab, edge);
  collab.closeEdgeLabelEditor = () => closeEditor(collab);
  collab.openEdgeLabelEditorOrDialog = (edge, clientX, clientY) => {
    if (edgeLabelEditBlocked(collab, edge)) {
      // AC-31: no editor for read-only relations; the dialog shows the reason.
      const pt =
        clientX !== undefined && clientY !== undefined
          ? { x: clientX, y: clientY }
          : labelClientPoint(collab, edge);
      if (pt) collab.openEdgePopup(edge, pt.x, pt.y);
      return;
    }
    openEditorAt(collab, edge);
  };
}

// SPDX-License-Identifier: AGPL-3.0-only
/** Compile-time flag: true only in test builds (LW_TEST_HOOK=1). Defined by esbuild. */
declare const __LW_TEST_HOOK__: boolean;
import * as Y from 'yjs';
import { Context as SvgContext } from 'svgcanvas';
import { layoutBoxes } from '../workspace/elk-layout.js';
import {
  DISPLAY_NAME_EDIT_EVENT,
  USER_COLORS,
  getDisplayColor,
  getDisplayName,
  onDisplayColorChange,
  onDisplayNameChange,
  setDisplayColor,
  setDisplayName,
} from './display-name.js';
import { shortcutHelpHtml } from './ui/shortcuts.js';
import { createAgentState, createUiState, type CollabContext, type WriteAffordance } from './context.js';
import { reconcileLocalView, selectViewLocal } from './local-view.js';
import { countProposalChanges, filterProposalToChanges, formatDraftBanner } from './draft-banner.js';
import { tr, trPlural } from './i18n.js';
import { aspectLabel, relationLabel, typeLabel } from './type-labels.js';
import { RoomConnection, clearLocalAwareness } from './safe-provider.js';
import { installDock } from './dock.js';
import { installInspectorPanel, renderInspectorPanel } from './ui/inspector-panel.js';
import { installSettings } from './settings.js';
import { installCommandPalette } from './ui/command-palette.js';
import { matchShortcut } from './ui/shortcuts.js';
import { applyPatchToSelection, type SelectionPatchTarget } from './ui/multi-edit.js';
import { runCommand } from './ui/commands.js';
import { icon as makeIcon } from './ui/icons.js';
import { installAgent } from './agent.js';
import { ARCHIMATE_NEW_TYPES, ASPECT_LABELS, ASPECT_ORDER } from './aspects.js';
import { installLibrary } from './library.js';
import { installViewbar } from './viewbar.js';
import { installTimeline } from './timeline.js';
import { exportArchjson, exportMarkdown, exportMermaid, exportPng, exportSvg } from './export.js';
import { installHistory } from './history.js';
import { installInspector, isPopupDirty, requestClosePopup } from './inspector.js';
import { edgeLabelMeasure, installEdgeLabelEditor } from './edge-label-editor.js';
import { openConfirmModal, openTextModal } from './modals.js';
import { resolveLiveCanvasTheme } from '@linked-workspace/arch-render';

import type {
  ArchElement,
  ArchProject,
  ArchRelation,
  ViewNode,
} from '@linked-workspace/arch-core';
import { composeTimeLayeredProject, diffProjects } from '@linked-workspace/arch-core';
import { stringifyArchProject } from '@linked-workspace/arch-core';
import type {
  RenderEdge,
  RenderNode,
  RenderView,
} from '@linked-workspace/arch-core';
import {
  ARCH_ASPECTS,
  ARCH_ELEMENT_SEMANTICS,
  ARCH_RELATION_TYPES,
  CATALOG_TYPES,
  DEFAULT_ASPECT_PRESENTATION,
  NODE_KINDS,
  type ArchAspect,
  type ArchElementType,
  type ArchRelationType,
  type EdgeFlow,
  type NodeKind,
} from '@linked-workspace/arch-core';
import { loadArchProject } from '@linked-workspace/arch-core';
import { prependDiagramImageAfterTitle } from '@linked-workspace/arch-export';
import {
  renderArchProjectToMarkdown,
  renderDiagramMarkdown,
} from '@linked-workspace/arch-export';
import { renderMermaidFlowchart } from '@linked-workspace/arch-export';
import { NODE_HEIGHT, NODE_WIDTH } from '@linked-workspace/arch-render';
import { renderDiagram } from '@linked-workspace/arch-render';
import type { PackIconContext } from '@linked-workspace/arch-render';
import { loadPackIconContext } from './icon-packs.js';
import { resolvePackIcon } from '@linked-workspace/arch-core';
import {
  computeDiagramExportLayout,
  renderDiagramExport,
} from '@linked-workspace/arch-render';
import { resolveProfile, type PresentationProfile } from '@linked-workspace/arch-core';
import {
  addEdge,
  computeEdgePath,
  currentRouteAnchors,
  duplicateOffsetMap,
  edgeLabelRect,
  facingHandleIds,
  fullRoutePoints,
  getNodeCenter,
  handlesForNode,
  handleWorldPoint,
  hitTestHandleAtWorld,
  hitTestSegmentMidIndex,
  hitTestWaypointIndex,
  insertWaypointAtSegment,
  insertWaypointOnRoute,
  isRouteStale,
  removeWaypoint,
  replaceWaypoint,
  screenToWorld,
  seedWaypointsFromStraight,
  segmentMidpoints,
  snapNodePosition,
  snapNodeResize,
  snapWaypoint,
  updateNode,
  worldToScreen,
} from '@linked-workspace/arch-render';
import {
  hitTestEdgeAtWorld,
  hitTestEdgeLabelAtWorld,
  hitTestNodeAtWorld,
} from '@linked-workspace/arch-render';
import { connectPreviewEndpoints } from '@linked-workspace/arch-render';
import {
  hitTestQuickAddAtWorld,
  hitTestResizeCornerAtWorld,
  quickAddCenterWorld,
  quickAddNodeOriginWorld,
  resizeCornerCentersWorld,
  type ResizeCorner,
} from '@linked-workspace/arch-render';
import { emptyRenderView, revalidateSpec } from '@linked-workspace/arch-core';
import {
  appendElementAddInTimeLayer,
  appendElementDeprecateInTimeLayer,
  appendRelationAddInTimeLayer,
  appendRelationDeprecateInTimeLayer,
  applyFrameCompositeMoveInTimeLayer,
  archProjectFromYDoc,
  clearActiveView,
  createFrameCompositeFromSelection,
  createTimeLayerInYDoc,
  createView,
  deleteTimeLayerFromYDoc,
  deleteView,
  deleteViewCompositeSymbol,
  diagramRenderPayloadFromYDoc,
  renderViewFromYDoc,
  removeElementFromAllFrameComposites,
  ensureDocShape,
  forkInheritedElementInTimeLayer,
  getActiveTimeLayerId,
  getProjectName,
  setViewEdgeRouting,
  isSliceOnlyRelation,
  listViews,
  META_ORIGIN,
  metaMap,
  patchRelationAddInTimeLayer,
  patchViewCompositeSymbol,
  promoteFrameCompositeToDomainBundle,
  removeSliceOnlyElementFromTimeLayer,
  syncFrameCompositeMembershipFromRenderedSpec,
  setCompositeCollapsed,
  yPatchViewNodeDimensions,
  removeSliceOnlyRelationFromTimeLayer,
  renameView,
  replaceProjectInYDoc,
  revertBaselineElementOverridesInTimeLayer,
  setActiveTimeLayerId,
  setCompareMode,
  setProjectName,
  setTimeLayerVisibleInYDoc,
  subscribeDiagram,
  subscribeProjectName,
  subscribeTimeLayers,
  subscribeViews,
  upsertElementPatchInTimeLayer,
  upsertViewNodePatchInTimeLayer,
  yBatchPatchNodePositions,
  yDeleteEdge,
  yDeleteNode,
  yDeleteViewEdge,
  yDeleteViewEdgesAcrossViews,
  yDeleteViewNode,
  yPatchRelation,
  yPatchViewEdgeRoute,
  yWriteEdge,
  yWriteElement,
  yWriteViewNode,
} from '@linked-workspace/arch-collab';
import { parseSyntheticCompositeDiagramId, resolveRenderModel } from '@linked-workspace/arch-render';
import { cidrHighlightFor } from './cidr-highlight.js';
import { sizeCanvasForDisplay, watchCanvasDisplay } from './canvas-dpr.js';
import { nextZoomStep } from '@linked-workspace/arch-render';
import { installCanvasFontLoading } from './canvas-fonts.js';
import { summarizeTimeLayerCompare } from '@linked-workspace/arch-collab';
import { lineageMapsForActiveLayer } from '@linked-workspace/arch-render';
import { defaultCollabWsBaseUrl } from '@linked-workspace/arch-collab';
import { parsePropertiesObject, parseTags } from '@linked-workspace/arch-collab';
import {
  elementsMap,
  relationsMap,
  timeLayersMap,
  viewsRoot,
} from '@linked-workspace/arch-collab';
import { parseAgentSseLine } from '@linked-workspace/arch-agent';
import { toastApi } from './ui/toast.js';
import { confirmDialog, humanizeError } from './ui/dialogs.js';

/**
 * lw-chg-032 P3 (design C.2): the last relation type used for a connection in
 * this page session. The next Connect completion reuses it; the first
 * connection of a session falls back to the first type valid for the pair.
 */
let lastConnectRelationType: ArchRelationType | null = null;

/**
 * lw-chg-032 P3 (design C.3): the DOM event that opened a popup. The
 * document-level click-outside listener skips that event so a popup opened by
 * a canvas handler is not closed by the same gesture.
 */
let popupOpeningEvent: Event | null = null;

/** Bbox for a new frame group from the **current** rendered spec (time-slice positions), not Base viewNodes. */
function frameRectForGroupFromRenderView(
  spec: RenderView,
  memberElementIds: readonly string[],
  padding: number,
  memberCompositeIds?: readonly string[],
): { x: number; y: number; width: number; height: number } | undefined {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const sem of memberElementIds) {
    const n = spec.nodes.find((x) => x.archElementId === sem && x.type !== 'GROUPING');
    if (!n) continue;
    const w = n.width ?? NODE_WIDTH;
    const h = n.height ?? NODE_HEIGHT;
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + w);
    maxY = Math.max(maxY, n.y + h);
  }
  for (const cid of memberCompositeIds ?? []) {
    const n = spec.nodes.find((x) => {
      const syn = parseSyntheticCompositeDiagramId(x.id);
      return syn?.mode === 'frame' && syn.compositeId === cid;
    });
    if (!n) continue;
    const w = n.width ?? NODE_WIDTH;
    const h = n.height ?? NODE_HEIGHT;
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + w);
    maxY = Math.max(maxY, n.y + h);
  }
  if (!Number.isFinite(minX)) return undefined;
  return {
    x: minX - padding,
    y: minY - padding,
    width: Math.max(120, maxX - minX + padding * 2),
    height: Math.max(80, maxY - minY + padding * 2),
  };
}

/** Hit the collapse/expand chevron on a GROUPING frame title strip. */
function hitTestFrameCollapseChevron(
  node: RenderNode,
  worldX: number,
  worldY: number,
  viewportScale: number,
): boolean {
  if (node.type !== 'GROUPING') return false;
  const r = 16 / Math.max(viewportScale, 0.001);
  const cx = node.x + 14;
  const cy = node.y + 14;
  return worldX >= cx - r / 2 && worldX <= cx + r / 2 && worldY >= cy - r / 2 && worldY <= cy + r / 2;
}

/** Collect element + nested-frame members for a new group, excluding elements inside selected frames. */
function collectGroupSelectionMembers(
  project: ArchProject,
  viewId: string,
  spec: RenderView,
  selectedIds: Iterable<string>,
): { memberIds: string[]; memberCompositeIds: string[] } {
  const composites = project.views.find((v) => v.id === viewId)?.compositeSymbols ?? [];
  const byId = new Map(composites.map((c) => [c.id, c]));
  const selectedFrameIds = new Set<string>();
  for (const id of selectedIds) {
    const n = spec.nodes.find((x) => x.id === id);
    if (n?.type !== 'GROUPING') continue;
    const syn = parseSyntheticCompositeDiagramId(n.id);
    if (syn?.mode === 'frame') selectedFrameIds.add(syn.compositeId);
  }
  const insideSelectedFrames = new Set<string>();
  const visitFrame = (compositeId: string): void => {
    const cs = byId.get(compositeId);
    if (!cs) return;
    for (const e of cs.memberElementIds) insideSelectedFrames.add(e);
    for (const cid of cs.memberCompositeIds ?? []) visitFrame(cid);
  };
  for (const fid of selectedFrameIds) visitFrame(fid);

  const memberCompositeIds = [...selectedFrameIds];
  const memberIds: string[] = [];
  for (const id of selectedIds) {
    const n = spec.nodes.find((x) => x.id === id);
    if (!n || n.type === 'GROUPING') continue;
    const sem = n.archElementId;
    if (sem && !insideSelectedFrames.has(sem)) memberIds.push(sem);
  }
  return { memberIds, memberCompositeIds };
}

type WhoAmIResponse = {
  principal: {
    type: string;
    id: string;
    role: string;
    authenticated: boolean;
  };
  session: {
    room: string;
    canJoin: boolean;
    canWrite: boolean;
    mode: 'readwrite' | 'readonly';
    writeAffordance?: WriteAffordance;
  };
};

// A8: preset swatches come from theme tokens (fall back to the raw hex if a
// token is missing or not a plain hex).
function styleSwatches(): string[] {
  const cs = getComputedStyle(document.documentElement);
  const tok = (name: string, fallback: string): string => {
    const v = cs.getPropertyValue(name).trim();
    return /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback;
  };
  return [
    tok('--ms-amber-700', '#8A5A12'),
    tok('--ms-link-600', '#0B5CAD'),
    tok('--ms-green-600', '#2E7D5B'),
    tok('--ms-ink-600', '#424A53'),
    tok('--ms-signal-500', '#E5482D'),
    tok('--ms-ink-400', '#818B98'),
    tok('--ms-ink-500', '#59636E'),
  ];
}

function drawHandleDots(
  c2: CanvasRenderingContext2D,
  node: RenderNode,
  viewport: { offsetX: number; offsetY: number; scale: number },
): void {
  const ps = 4 * viewport.scale;
  c2.fillStyle = resolveLiveCanvasTheme().handle;
  c2.strokeStyle = resolveLiveCanvasTheme().bgSurface;
  c2.lineWidth = Math.max(1, 1 * viewport.scale);
  for (const def of handlesForNode(node)) {
    const p = handleWorldPoint(node, def.id);
    const s = worldToScreen(viewport, p.x, p.y);
    c2.beginPath();
    c2.arc(s.x, s.y, ps, 0, Math.PI * 2);
    c2.fill();
    c2.stroke();
  }
}

export function mountCollabFromDocument(): void {
  const canvasEl = document.getElementById('canvas');
  if (!(canvasEl instanceof HTMLCanvasElement)) return;
  const canvas = canvasEl;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const c = ctx;

  function rectsOverlap(
    ax: number,
    ay: number,
    aw: number,
    ah: number,
    bx: number,
    by: number,
    bw: number,
    bh: number,
  ): boolean {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  function collectNodesInMarquee(
    spec: RenderView,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
  ): string[] {
    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1);
    const maxY = Math.max(y0, y1);
    const mw = maxX - minX;
    const mh = maxY - minY;
    const out: string[] = [];
    for (const n of spec.nodes) {
      const nw = n.width ?? NODE_WIDTH;
      const nh = n.height ?? NODE_HEIGHT;
      if (rectsOverlap(minX, minY, mw, mh, n.x, n.y, nw, nh)) out.push(n.id);
    }
    return out;
  }

  const ydoc = new Y.Doc();
  ensureDocShape(ydoc);

  /**
   * Undo/redo over local edits only. All local writes go through
   * `ydoc.transact(fn)` (origin `null`, the UndoManager default tracked
   * origin), while remote updates arrive with the provider as origin — so
   * undo never reverts another user's work. `meta` (active view/layer,
   * project name) is deliberately untracked.
   */
  const undoManager = new Y.UndoManager(
    [elementsMap(ydoc), relationsMap(ydoc), viewsRoot(ydoc), timeLayersMap(ydoc)],
    { captureTimeout: 400 },
  );

  const params = new URLSearchParams(location.search);
  const wsOverride = params.get('ws')?.trim() ?? '';
  const wsUrl = wsOverride || defaultCollabWsBaseUrl();
  const conn = new RoomConnection(wsUrl, ydoc);

  const ui = createUiState();

  /** Shared context handed to client modules; `provider` is read live via getter. */
  const collab = {
    canvas,
    ydoc,
    undoManager,
    ui,
    wsUrl,
    get provider() {
      return conn.provider;
    },
    // lw-chg-026: spec revision the minimap last painted (AC-4 e2e assertion).
    get minimapRevision() {
      // eslint-disable-next-line @typescript-eslint/no-use-before-define -- read only when e2e reads it, after the let in the minimap block initializes
      return minimapRevision;
    },
    clipboard: null,
    pasteGeneration: 0,
    getRoomName,
    requestPersistToDisk,
    applySelectionPatch,
    applySelectionTypeForSelection,
    applySelectionElementPatch,
    applySelectionRelationPatch,
    openColorPalette,
    viewport,
    requireWriteAccess,
    canEditCanvas,
    prepareEditTypeSelectForCurrent,
    exitRouteEdit,
    fitView,
    selectView,
    applyWriteAccessUi,
    syncCanvasTopToToolbar,
    agent: createAgentState(),
  } as CollabContext;
  installHistory(collab);
  installInspector(collab);
  installEdgeLabelEditor(collab);
  installAgent(collab);
  installLibrary(collab);
  installViewbar(collab);
  installTimeline(collab);
  installDock(collab);
  installInspectorPanel(collab);
  installSettings(collab);
  const palette = installCommandPalette();

  function viewport() {
    return { offsetX: ui.offsetX, offsetY: ui.offsetY, scale: ui.scale };
  }

  /**
   * Map pointer position to canvas **backing-store** pixels. When CSS layout size
   * differs from `canvas.width`/`canvas.height` (DPR, zoom, delayed resize), using
   * raw `clientX - rect.left` skews hit-tests and the marquee vs drawn content.
   */
  function canvasPointerFromEvent(ev: { clientX: number; clientY: number }): { sx: number; sy: number } {
    // lw-chg-003: drawing happens in CSS pixels (ctx transform carries the dpr),
    // so pointer mapping is plain CSS offset within the element rect.
    const rect = canvas.getBoundingClientRect();
    return {
      sx: ev.clientX - rect.left,
      sy: ev.clientY - rect.top,
    };
  }

  /** CSS size of the main canvas; the backing store is css * dpr. */
  let canvasCssW = 0;
  let canvasCssH = 0;
  let lastSeenDpr = 0;
  // lw-chg-020: icon-pack context loaded once per page load (packs are data;
  // adding a pack needs a restart, AC-4).
  let packIconContext: PackIconContext | null = null;

  function resizeCanvas(contentBox?: { width: number; height: number }): void {
    const size = sizeCanvasForDisplay(canvas, c, contentBox);
    canvasCssW = size.cssWidth;
    canvasCssH = size.cssHeight;
    sizeMinimapForDisplay();
    ui.dirty = true;
  }

  function sizeMinimapForDisplay(): void {
    // minimapEl is declared further down (before loop()); the first
    // resizeCanvas() call happens before that declaration, so guard the TDZ.
    let el: HTMLCanvasElement | null = null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-use-before-define -- minimapEl is guarded by try/catch in this function (see comment above)
      el = minimapEl;
    } catch {
      return;
    }
    if (!el) return;
    const mctx = el.getContext('2d');
    if (!mctx) return;
    sizeCanvasForDisplay(el, mctx);
  }

  function syncCanvasTopToToolbar(): void {
    // Variant B has no toolbar row — the tool island floats on the canvas.
    const canvasCont = document.getElementById('canvas-container');
    if (canvasCont) canvasCont.style.top = '0px';
  }

  document.addEventListener('linked-workspace:theme-changed', () => {
    // lw-chg-032 P7.4: no theme singleton to sync anymore — the render loop
    // resolves the theme from the document CSS tokens on every pass.
    ui.dirty = true;
  });
  // LW-FR-WIK-002: wiki `[[el:id]]` deep-link selects the element on the canvas.
  window.addEventListener('lw:select-element', (ev) => {
    const detail = (ev as CustomEvent<{ elementId: string }>).detail;
    if (!detail?.elementId) return;
    ui.selected.clear();
    ui.selected.add(detail.elementId);
    ui.dirty = true;
    // Flash the library so the user sees where the element lives.
    ui.libraryOpen = true;
    ui.librarySearch = detail.elementId;
  });
  // Local view switch from a `#model/<room>/<view>` link — no shared-doc write.
  window.addEventListener('lw:select-view', (ev) => {
    const detail = (ev as CustomEvent<{ viewId: string; modelId?: string }>).detail;
    if (!detail?.viewId) return;
    if (detail.modelId && detail.modelId !== getRoomName()) return;
    selectView(detail.viewId);
  });
  // LW-FR-DAT-002/REV-004: after a rollback the canvas re-reads the model from
  // disk without a page reload.
  window.addEventListener('lw:model-restored', () => {
    void (async () => {
      try {
        const room = getRoomName();
        const res = await fetch(`/api/models/${encodeURIComponent(room)}`);
        if (!res.ok) return;
        const project = (await res.json()) as ArchProject;
        replaceProjectInYDoc(ydoc, project);
        ui.dirty = true;
      } catch (err) {
        console.error('[arch] model restore reload failed', err);
      }
    })();
  });
  window.addEventListener('resize', () => {
    resizeCanvas();
    syncCanvasTopToToolbar();
  });
  // Toolbar rows wrap on narrow windows and grow when time layers / compare
  // output appear, so track its actual height (window resize is not enough).
  {
    const toolbarEl = document.getElementById('toolbar');
    if (toolbarEl && typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => {
        syncCanvasTopToToolbar();
        resizeCanvas();
      }).observe(toolbarEl);
    }
  }
  resizeCanvas();
  lastSeenDpr = window.devicePixelRatio || 1;
  syncCanvasTopToToolbar();
  // lw-chg-003 / AC-3: redraw at the new resolution when the window moves to
  // another display or the browser zoom changes (ratio watch), and when the
  // canvas element itself changes size (content-box watch).
  watchCanvasDisplay(canvas, (contentBox) => resizeCanvas(contentBox));
  // lw-chg-003 / AC-13: load the brand faces the view needs, redraw on settle.
  installCanvasFontLoading(() => ui.spec, () => {
    ui.dirty = true;
  });

  // The saved/dirty flag lives in the shared Yjs meta map, so every client in
  // the room shows the same Save state (A4). Absent key means "saved".
  // Writes to the flag itself use the SAVE_FLAG_ORIGIN transaction origin so
  // the local-edit handler below does not immediately flip them back.
  const SAVE_FLAG_ORIGIN = 'lw:save-flag';
  const meta = metaMap(ydoc) as Y.Map<unknown>;
  let modelSaved = meta.get('modelSaved') !== false;
  let savePhase: 'idle' | 'saving' | 'failed' = 'idle';
  // lw-chg-025 AC-3/AC-4: divergence from the last server revision (declared
  // above every function that can read it).
  let lastServerProject: ArchProject | null = null;
  let divergence: { count: number; ids: string[] } = { count: 0, ids: [] };
  let divergenceTimer: number | null = null;
  let refreshSaveIcon = (): void => {};
  const setSavedFlag = (saved: boolean): void => {
    ydoc.transact(() => {
      meta.set('modelSaved', saved);
    }, SAVE_FLAG_ORIGIN);
  };
  meta.observe(() => {
    modelSaved = meta.get('modelSaved') !== false;
    updateSaveUi();
  });
  // The shell's Save button persists to disk itself; on success it fires this
  // event so the shared flag (and thus every client's Save UI) turns Saved.
  window.addEventListener('lw:model-save-start', () => {
    savePhase = 'saving';
    refreshSaveIcon();
  });
  window.addEventListener('lw:model-saved', () => {
    savePhase = 'idle';
    setSavedFlag(true);
    // lw-chg-025 AC-3: the shell's Save button persists via its own route, so
    // re-fetch the server revision as the new divergence baseline.
    void refreshServerBaseline();
  });
  window.addEventListener('lw:model-save-failed', () => {
    savePhase = 'failed';
    refreshSaveIcon();
  });

  // Local edits (plain transact / undo manager) mark the model unsaved;
  // remote sync from the provider and our own flag writes do not. Writes that
  // happen before the first sync (housekeeping/skeleton) do not count either.
  let syncedOnce = false;
  ydoc.on('update', (_u, origin) => {
    if (origin === SAVE_FLAG_ORIGIN || origin === META_ORIGIN || !syncedOnce) return;
    if (origin === null || origin === undoManager) {
      if (savePhase !== 'saving') savePhase = 'idle';
      if (meta.get('modelSaved') !== false) setSavedFlag(false);
      else refreshSaveIcon();
    }
  });

  // Re-localize the Save label when the UI language changes.
  document.addEventListener('linked-workspace:lang-changed', () => {
    updateSaveUi();
    updateBadge();
    // L-12: dropdowns/selects render labels via tr() — rebuild them when the
    // catalog (re)loads, otherwise they keep pre-catalog fallback text.
    buildAddNodeDropdown();
    buildEditTypeSelect();
    buildConnectRelationSelect();
    buildEdgeRelationSelect();
    buildSelTypeSelect();
  });

  function updateSaveUi(): void {
    const label = document.getElementById('save-label');
    const dot = document.getElementById('save-dot');
    let text: string;
    if (savePhase === 'failed') text = tr('save.failed');
    else if (savePhase === 'saving') text = tr('save.saving');
    else if (modelSaved) text = tr('status.saved');
    else if (divergence.count > 0) text = trPlural('save.unsaved', divergence.count, { count: divergence.count });
    else text = tr('save.button');
    if (label) label.textContent = text;
    if (dot) dot.hidden = modelSaved || savePhase !== 'idle';
    // lw-chg-025 AC-2: a blocked Save carries the localized reason as its tooltip.
    const saveBtnEl = document.getElementById('btn-save');
    if (saveBtnEl) {
      if (!targetWriteAllowed()) saveBtnEl.title = tr('save.blocked', { reason: denialReasonText() });
      else saveBtnEl.title = tr('save.title');
    }
    // lw-chg-018: the save icon follows the state (LW-UI-023). Replace the svg
    // only when the icon name changes, so a saved model paints check first.
    const saveBtn = document.getElementById('btn-save');
    if (saveBtn) {
      const name = savePhase === 'saving' ? 'loader-circle' : savePhase === 'failed' ? 'circle-alert' : modelSaved ? 'check' : 'save';
      const old = saveBtn.querySelector('svg.lw-icon');
      if (old?.getAttribute('data-icon') !== name) {
        const el = makeIcon(name, 16);
        if (old) old.replaceWith(el);
        else saveBtn.insertBefore(el, saveBtn.firstChild);
      }
    }
    renderSaveChangesPanel();
  }
  refreshSaveIcon = updateSaveUi;
  updateSaveUi();

  /** lw-chg-025 AC-3/AC-4: changed-items panel. Default closed — the chip
   *  label alone signals unsaved state; the chevron toggle (a normal
   *  menu-wrap menu) opens the list, so it never fights other toolbar menus. */
  function renderSaveChangesPanel(): void {
    const wrap = document.getElementById('save-changes-wrap');
    const panel = document.getElementById('save-changes');
    if (!wrap || !panel) return;
    const showToggle = savePhase === 'idle' && !modelSaved && divergence.count > 0;
    wrap.hidden = !showToggle;
    if (!showToggle) {
      panel.hidden = true;
      document.getElementById('btn-save-changes')?.setAttribute('aria-expanded', 'false');
      return;
    }
    const list = document.getElementById('save-changes-list');
    const countEl = document.getElementById('save-changes-count');
    if (!list || !countEl) return;
    countEl.textContent = trPlural('save.unsaved', divergence.count, { count: divergence.count });
    list.innerHTML = '';
    for (const id of divergence.ids.slice(0, 50)) {
      const li = document.createElement('li');
      li.textContent = id;
      li.dataset.testid = `save-change-${id}`;
      list.appendChild(li);
    }
  }

  document.getElementById('btn-discard')?.addEventListener('click', () => void discardUnsaved());
  {
    const changesBtn = document.getElementById('btn-save-changes');
    if (changesBtn) changesBtn.appendChild(makeIcon('chevron-down', 14));
  }


  /** Group/Promote are always visible; disabled when the action does not apply. */
  function updateGroupPromoteUi(): void {
    const canEdit = canEditCanvas();
    const hasSelection = ui.selected.size > 0;
    let isGroup = false;
    if (ui.selected.size === 1) {
      const only = [...ui.selected][0]!;
      const n = ui.spec.nodes.find((x) => x.id === only);
      isGroup = n?.type === 'GROUPING' || parseSyntheticCompositeDiagramId(only) !== null;
    }
    for (const id of ['btn-create-group', 'btn-sel-group']) {
      const b = document.getElementById(id) as HTMLButtonElement | null;
      if (b) b.disabled = !canEdit || !hasSelection;
    }
    for (const id of ['btn-promote-grouping', 'btn-sel-promote']) {
      const b = document.getElementById(id) as HTMLButtonElement | null;
      if (b) b.disabled = !canEdit || !isGroup;
    }
  }

  /** Draft banner: visible while an agent proposal is not applied. */
  function updateDraftBanner(): void {
    const banner = document.getElementById('draft-banner');
    const text = document.getElementById('draft-banner-text');
    if (!banner || !text) return;
    const proposal = collab.agent.proposalSpec;
    if (!proposal) {
      banner.hidden = true;
      return;
    }
    const n = countProposalChanges(ui.spec, proposal);
    banner.hidden = false;
    text.textContent = formatDraftBanner(n, tr('draft.banner'));
  }

  function updateBadge(): void {
    const el = document.getElementById('badge');
    if (el) {
      el.textContent = tr('badge.counts', { nodes: ui.spec.nodes.length, edges: ui.spec.edges.length, views: ui.viewList.length });
    }
    const summary = document.getElementById('view-summary');
    if (summary) {
      summary.textContent = '';
    }
    updateSaveUi();
    updateGroupPromoteUi();
    updateDraftBanner();
  }

  function getRoomName(): string {
    const input = document.getElementById('room-input') as HTMLInputElement | null;
    return (input?.value ?? 'arch-diagram-default').trim() || 'arch-diagram-default';
  }

  /** Flush Yjs room state to `.archjson` immediately (composites are not always in LevelDB yet). */
  function requestPersistToDisk(): void {
    savePhase = 'saving';
    refreshSaveIcon();
    setSavedFlag(false);
    const room = getRoomName();
    let project: ArchProject;
    try {
      project = archProjectFromYDoc(ydoc);
    } catch (err) {
      console.error('[collab] persist skipped: invalid project', err);
      return;
    }
    void fetch(`/api/models/${encodeURIComponent(room)}/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // lw-chg-025 AC-1: the server derives layerKind from this target layer.
      body: JSON.stringify({ project, layer: getActiveTimeLayerId(ydoc) }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const detail = await res.text().catch(() => '');
          console.error('[collab] persist failed', res.status, detail);
          savePhase = 'failed';
          refreshSaveIcon();
          // lw-chg-025 AC-5: a policy denial shows an actionable toast, never a dead-end.
          if (res.status === 403) {
            let reasonCode: string | undefined;
            try {
              const body = JSON.parse(detail) as { details?: { reasonCode?: string } };
              reasonCode = body.details?.reasonCode;
            } catch { /* keep undefined */ }
            showSaveDeniedToast(reasonCode);
          }
        } else {
          savePhase = 'idle';
          setSavedFlag(true);
          // lw-chg-025 AC-3: the saved project is the new server revision baseline.
          try {
            const body = (await res.json()) as { project?: ArchProject };
            if (body.project) lastServerProject = body.project;
          } catch { /* keep previous baseline */ }
          divergence = { count: 0, ids: [] };
          refreshSaveIcon();
          renderSaveChangesPanel();
        }
      })
      .catch((err) => {
        console.error('[collab] persist failed', err);
        savePhase = 'failed';
        refreshSaveIcon();
      });
  }

  /** lw-chg-025 AC-5: localized reason + target layer + Retry / Discard / Switch-layer. */
  function showSaveDeniedToast(reasonCode: string | undefined): void {
    const layer = getActiveTimeLayerId(ydoc);
    const reason = reasonCode && tr(`reason.${reasonCode}`) !== `reason.${reasonCode}` ? tr(`reason.${reasonCode}`) : tr('readonly.reason');
    toastApi.errorWithActions(tr('save.failedReason', { reason, layer }), [
      { label: tr('save.retry'), testid: 'toast-retry', onClick: () => requestPersistToDisk() },
      { label: tr('save.discard'), testid: 'toast-discard', onClick: () => void discardUnsaved() },
      { label: tr('save.switchLayer'), testid: 'toast-switch-layer', onClick: () => switchToWritableLayer() },
    ]);
  }

  /** lw-chg-025 AC-5: Switch-layer moves to a writable override layer when one exists. */
  function switchToWritableLayer(): void {
    const writable = ui.timeLayers.find((tl) => tl.id !== 'base');
    if (writable) {
      setActiveTimeLayerId(ydoc, writable.id);
      void refreshWhoAmI(getRoomName());
    } else {
      document.getElementById('btn-time-layer-new')?.click();
    }
  }

  function forEachAwarenessState(fn: (raw: unknown, clientId: number) => void): void {
    if (!conn.provider) return;
    try {
      const states = conn.provider.awareness.getStates() as Map<number, unknown> | null | undefined;
      if (states && typeof states.forEach === 'function') {
        states.forEach(fn);
      }
    } catch {
      /* awareness unavailable while reconnecting */
    }
  }

  function connectCollab(room: string): void {
    const prev = conn.provider;
    // Switching models in one session: the Y.Doc is per-client and shared by
    // all rooms, so an in-place switch would merge two rooms into one doc
    // (map-key deletes would also corrupt the new room). Reload instead —
    // after reload the mount connects straight to the room in the hash.
    if (prev !== null && conn.room !== room) {
      // B-04: always point the hash at the new room before reloading,
      // otherwise the reload reconnects to the room in the old hash.
      const hash = `#model/${encodeURIComponent(room)}`;
      if (location.hash !== hash) history.replaceState(null, '', hash);
      const input = document.getElementById('room-input') as HTMLInputElement | null;
      if (input) input.value = room;
      location.reload();
      return;
    }
    const p = conn.connect(room);
    // Same room already connected — no-op: no second provider, no second Awareness.
    if (!p || p === prev) return;
    undoManager.clear();
    p.awareness.setLocalState({
      user: { name: getDisplayName(), color: getDisplayColor() },
      cursor: null,
    });

    p.on('synced', () => {
      syncedOnce = true;
      // lw-chg-025/026: the baseline may have arrived before the first sync;
      // recompute divergence now that the doc is complete.
      reconcileRoomSaveState();
      scheduleDivergenceUi();
      // LW-FR-WIK-002: canvas finished initial sync — deep-links can select now.
      (window as unknown as { __lwCanvasSynced?: boolean }).__lwCanvasSynced = true;
      window.dispatchEvent(new CustomEvent('lw:canvas-synced'));
      // The room's shared meta carries the saved/dirty flag (A4); the meta
      // observer above already refreshed the Save UI from the synced state.
    });

    p.on('status', (payload: unknown) => {
      // eslint-disable-next-line @typescript-eslint/no-use-before-define -- lastConnStatus is read only from a callback that runs after its declaration
      lastConnStatus = (payload as { status: string }).status;
      renderConnStatus();
    });

    p.on('connection-close', (payload: unknown) => {
      const closeEvent = Array.isArray(payload) ? payload[0] : payload;
      const code =
        closeEvent && typeof closeEvent === 'object' && 'code' in closeEvent
          ? Number((closeEvent as { code?: unknown }).code)
          : NaN;
      const reason =
        closeEvent && typeof closeEvent === 'object' && 'reason' in closeEvent
          ? String((closeEvent as { reason?: unknown }).reason ?? '')
          : '';

      // Prevent infinite reconnect loops for explicit authz rejections.
      if (Number.isFinite(code) && code === 4403) {
        (p as unknown as { shouldConnect: boolean }).shouldConnect = false;
        const dot = document.getElementById('collab-status');
        const lbl = document.getElementById('collab-label');
        if (dot && lbl) {
          dot.classList.remove('connected');
          lbl.textContent = reason ? `forbidden: ${reason}` : 'forbidden';
        }
      }
    });

    p.awareness.on('change', (): void => {
      ui.dirty = true;
      renderAwarenessUsers();
    });
    renderAwarenessUsers();
  }

  /** Baseline architecture from Y.Doc (not composed with a slice). */
  function isDiagramBaseLayer(): boolean {
    return getActiveTimeLayerId(ydoc) === 'base';
  }

  /** Canvas mutations (drag, delete, add, connect). Baseline is editable; slices write deltas. */
  function canEditCanvas(): boolean {
    return targetWriteAllowed();
  }

  /** lw-chg-025 AC-2: Save and editing are gated by the current target layer's affordance. */
  function targetWriteAllowed(): boolean {
    return ui.canWrite && (ui.writeAffordance?.allowed ?? true);
  }

  function targetReasonCode(): string | undefined {
    return ui.writeAffordance !== null && !ui.writeAffordance.allowed ? ui.writeAffordance.reasonCode : undefined;
  }

  /** Localized denial reason for the current target; falls back to the generic read-only text. */
  function denialReasonText(): string {
    const code = targetReasonCode();
    if (code) return tr(`reason.${code}`) !== `reason.${code}` ? tr(`reason.${code}`) : tr('readonly.reason');
    return tr('readonly.reason');
  }

  function recomputeDivergence(): void {
    // Never diff a half-synced doc: before the first sync the ydoc may be
    // empty, which would phantom-count every server item as changed.
    if (!lastServerProject || !syncedOnce) return;
    let current: ArchProject;
    try {
      current = archProjectFromYDoc(ydoc);
    } catch {
      return;
    }
    const d = diffProjects(lastServerProject, current);
    const count =
      d.added.elements + d.added.relations + d.added.views +
      d.changed.elements + d.changed.relations + d.changed.views +
      d.removed.elements + d.removed.relations + d.removed.views;
    const ids: string[] = [];
    const collect = (a: { id: string }[] | undefined, b: { id: string }[] | undefined, label: string) => {
      const bMap = new Map((b ?? []).map((x) => [x.id, JSON.stringify(x)]));
      for (const [id, body] of new Map((a ?? []).map((x) => [x.id, JSON.stringify(x)]))) {
        if (!bMap.has(id)) ids.push(`${label}:${id}`);
        else if (bMap.get(id) !== body) ids.push(`${label}:${id}`);
      }
      for (const id of bMap.keys()) if (!(a ?? []).some((x) => x.id === id)) ids.push(`${label}:${id}`);
    };
    collect(lastServerProject.elements, current.elements, 'element');
    collect(lastServerProject.relations, current.relations, 'relation');
    collect(lastServerProject.views, current.views, 'view');
    divergence = { count, ids };
    updateSaveUi();
    renderSaveChangesPanel();
  }

  function scheduleDivergenceUi(): void {
    if (divergenceTimer !== null) window.clearTimeout(divergenceTimer);
    divergenceTimer = window.setTimeout(() => {
      divergenceTimer = null;
      recomputeDivergence();
    }, 300);
  }

  /** lw-chg-025 AC-3/AC-4: load the last server revision as the diff baseline. */
  async function refreshServerBaseline(): Promise<void> {
    const room = getRoomName();
    try {
      const res = await fetch(`/api/models/${encodeURIComponent(room)}`);
      if (res.ok) {
        lastServerProject = (await res.json()) as ArchProject;
        reconcileRoomSaveState();
      }
    } catch { /* baseline filled on first save */ }
  }

  /** lw-chg-026 AC-1/AC-2: on room open, recompute baseline + divergence + the
   *  shared saved flag atomically once both the sync and the baseline are in,
   *  so the chip, chevron and Save label always agree for THIS room. */
  function reconcileRoomSaveState(): void {
    if (!syncedOnce || !lastServerProject) return;
    recomputeDivergence();
    const saved = divergence.count === 0;
    if ((meta.get('modelSaved') !== false) !== saved) setSavedFlag(saved);
    updateSaveUi();
  }

  /** lw-chg-025 AC-4: discard unsaved local edits by resyncing to the server revision. */
  async function discardUnsaved(): Promise<void> {
    const room = getRoomName();
    try {
      const res = await fetch(`/api/models/${encodeURIComponent(room)}`);
      if (!res.ok) return;
      const project = (await res.json()) as ArchProject;
      ydoc.transact(() => replaceProjectInYDoc(ydoc, project));
      lastServerProject = project;
      setSavedFlag(true);
      savePhase = 'idle';
      divergence = { count: 0, ids: [] };
      refreshSaveIcon();
      renderSaveChangesPanel();
      applyWriteAccessUi();
    } catch {
      /* keep local state; the next sync retries */
    }
  }

  function singleSelectedNode(): RenderNode | null {
    if (ui.selected.size !== 1) return null;
    const id = ui.selected.values().next().value as string | undefined;
    if (!id) return null;
    return ui.spec.nodes.find((n) => n.id === id) ?? null;
  }

  function isSemanticElementNode(node: RenderNode): boolean {
    return node.type !== 'GROUPING' && parseSyntheticCompositeDiagramId(node.id) === null;
  }

  function selectionChromeNode(): RenderNode | null {
    if (ui.mode !== 'select' || !ui.canWrite) return null;
    const n = singleSelectedNode();
    if (!n || n.timeLayerVisual === 'deprecated') return null;
    const syn = parseSyntheticCompositeDiagramId(n.id);
    if (syn) return n;
    if (!canEditCanvas()) return null;
    return n;
  }

  function singleSelectedEdge(): RenderEdge | null {
    if (ui.selected.size !== 1) return null;
    const id = [...ui.selected][0];
    if (!id) return null;
    return ui.spec.edges.find((e) => e.id === id) ?? null;
  }

  function edgeEndpoints(edge: RenderEdge): { src: RenderNode; tgt: RenderNode } | null {
    const src = ui.spec.nodes.find((n) => n.id === edge.source);
    const tgt = ui.spec.nodes.find((n) => n.id === edge.target);
    if (!src || !tgt) return null;
    return { src, tgt };
  }

  function persistEdgeRoute(
    edge: RenderEdge,
    patch: {
      routing?: RenderEdge['routing'] | null;
      routingMode?: RenderEdge['routingMode'] | null;
      waypoints?: RenderEdge['waypoints'] | null;
      routeAnchors?: RenderEdge['routeAnchors'] | null;
      sourceHandle?: string | null;
      targetHandle?: string | null;
      flow?: RenderEdge['flow'] | null;
    },
  ): void {
    if (!canEditCanvas()) return;
    try {
      yPatchViewEdgeRoute(ydoc, edge.archRelationId ?? edge.id, patch, ui.activeViewId);
    } catch (err) {
      console.error('[collab] patch edge route', err);
    }
  }

  /** lw-chg-032 P3: clear every pending connect field (cancel and Escape). */
  function clearConnectState(): void {
    ui.connectSource = null;
    ui.connectSourceHandle = null;
    ui.connectPreview = null;
    ui.pendingConnectSrc = null;
    ui.pendingConnectTgt = null;
    ui.pendingConnectSrcHandle = null;
    ui.pendingConnectTgtHandle = null;
  }

  /**
   * lw-chg-032 P3 (design C.2): is `type` valid for the element pair per the
   * catalog type rules? Types without a catalog entry carry no rules.
   */
  function relationTypeAllowedForPair(
    type: ArchRelationType,
    srcType: string,
    tgtType: string,
  ): boolean {
    const srcMeta = CATALOG_TYPES[srcType];
    const tgtMeta = CATALOG_TYPES[tgtType];
    const srcOk =
      !srcMeta ||
      srcMeta.allowedRelations.some((r) => r.type === type && r.direction !== 'in');
    const tgtOk =
      !tgtMeta ||
      tgtMeta.allowedRelations.some((r) => r.type === type && r.direction !== 'out');
    return srcOk && tgtOk;
  }

  /** First relation type in ARCH_RELATION_TYPES valid for the pair, else null. */
  function defaultRelationTypeForPair(srcType: string, tgtType: string): ArchRelationType | null {
    for (const type of Object.keys(ARCH_RELATION_TYPES) as ArchRelationType[]) {
      if (relationTypeAllowedForPair(type, srcType, tgtType)) return type;
    }
    return null;
  }

  /**
   * lw-chg-032 P3 (design C.2): complete a connection immediately — create the
   * relation with the last used relation type of the session (default: the
   * first type valid for the pair), then focus the inline label editor on the
   * new edge. One undo step. No four-field dialog.
   */
  function completeConnection(
    srcId: string,
    tgtId: string,
    srcHandle: string | null,
    tgtHandle: string | null,
  ): void {
    const srcNode = ui.spec.nodes.find((n) => n.id === srcId);
    const tgtNode = ui.spec.nodes.find((n) => n.id === tgtId);
    if (!srcNode || !tgtNode) {
      clearConnectState();
      return;
    }
    let relationType = lastConnectRelationType;
    if (!relationType) {
      relationType = defaultRelationTypeForPair(srcNode.type, tgtNode.type);
      if (!relationType) {
        toastApi.info(tr('connect.noValidType'));
        clearConnectState();
        ui.dirty = true;
        return;
      }
    }
    const activeTl = getActiveTimeLayerId(ydoc);
    let newEdgeId: string;
    try {
      if (activeTl === 'base') {
        const next = revalidateSpec(
          addEdge(ui.spec, srcId, tgtId, '', undefined, {
            sourceHandle: srcHandle ?? undefined,
            targetHandle: tgtHandle ?? undefined,
          }),
        );
        const fresh = next.edges[next.edges.length - 1]!;
        const edge: RenderEdge = {
          id: fresh.id,
          source: fresh.source,
          target: fresh.target,
          label: '',
          relationType,
        };
        if (srcHandle) edge.sourceHandle = srcHandle;
        if (tgtHandle) edge.targetHandle = tgtHandle;
        yWriteEdge(ydoc, edge, ui.activeViewId);
        newEdgeId = fresh.id;
      } else {
        const relId = `rel_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
        const relation: ArchRelation = {
          id: relId,
          type: relationType,
          source: srcNode.archElementId ?? srcNode.id,
          target: tgtNode.archElementId ?? tgtNode.id,
        };
        // One outer transaction: relation add + route patch = one undo step.
        ydoc.transact(() => {
          appendRelationAddInTimeLayer(ydoc, activeTl, relation);
          const routePatch: { sourceHandle?: string | null; targetHandle?: string | null } = {};
          if (srcHandle) routePatch.sourceHandle = srcHandle;
          if (tgtHandle) routePatch.targetHandle = tgtHandle;
          if (Object.keys(routePatch).length > 0) {
            yPatchViewEdgeRoute(ydoc, relId, routePatch, ui.activeViewId);
          }
        });
        newEdgeId = relId;
      }
      lastConnectRelationType = relationType;
    } catch (err) {
      toastApi.error(humanizeError(err));
      clearConnectState();
      ui.dirty = true;
      return;
    }
    clearConnectState();
    // The ydoc update observer has already refreshed ui.spec synchronously.
    const newEdge = ui.spec.edges.find(
      (e) => e.id === newEdgeId || e.archRelationId === newEdgeId,
    );
    if (newEdge) {
      ui.selected.clear();
      ui.selected.add(newEdge.id);
      // AC-19: the inline label editor gets focus at once (design D.7: even
      // when the label would otherwise be hidden by level of detail).
      collab.openEdgeLabelEditor(newEdge);
    }
    ui.dirty = true;
  }

  function enterRouteEdit(edge: RenderEdge): void {
    if (!canEditCanvas()) return;
    const ends = edgeEndpoints(edge);
    if (!ends) return;
    let waypoints = edge.waypoints ? edge.waypoints.map((p) => ({ x: p.x, y: p.y })) : [];
    if (edge.routingMode !== 'manual' || waypoints.length === 0) {
      waypoints = seedWaypointsFromStraight(
        ends.src,
        ends.tgt,
        edge.sourceHandle,
        edge.targetHandle,
      );
    }
    persistEdgeRoute(edge, {
      routingMode: 'manual',
      waypoints,
      routeAnchors: currentRouteAnchors(ends.src, ends.tgt, edge.sourceHandle, edge.targetHandle),
    });
    ui.selected.clear();
    ui.selected.add(edge.id);
    ui.routeEdit = { edgeId: edge.id, dragWaypoint: null };
    ui.dirty = true;
  }

  function exitRouteEdit(): void {
    if (ui.routeEdit) {
      ui.routeEdit = null;
      ui.guides = null;
      ui.dirty = true;
    }
  }

  /**
   * lw-chg-032 P6 (design B): one-click reset of a manually bent edge.
   * Straighten clears waypoints and anchors, sets the per-edge style override
   * to `straight` and resets both handles to the facing sides; Elbow clears
   * and sets `orthogonal` (dropped on write when it equals the view default).
   * One Yjs transaction, so one undo step.
   */
  function resetEdgeRoute(edge: RenderEdge, routing: 'straight' | 'orthogonal'): void {
    if (!canEditCanvas()) return;
    const ends = edgeEndpoints(edge);
    if (!ends) return;
    const patch: {
      routing: RenderEdge['routing'];
      routingMode: null;
      waypoints: null;
      routeAnchors: null;
      sourceHandle?: string | null;
      targetHandle?: string | null;
    } = { routing, routingMode: null, waypoints: null, routeAnchors: null };
    if (routing === 'straight') {
      const facing = facingHandleIds(ends.src, ends.tgt);
      patch.sourceHandle = facing.sourceHandle;
      patch.targetHandle = facing.targetHandle;
    }
    persistEdgeRoute(edge, patch);
    exitRouteEdit();
  }

  function drawRouteEditChrome(
    ctx: CanvasRenderingContext2D,
    vp: ReturnType<typeof viewport>,
  ): void {
    // lw-chg-032 P6 (design B): waypoint handles appear only for the selected
    // edge; the midpoint plus-circles only while Edit path mode is active.
    const chromeEdge = ui.routeEdit
      ? ui.spec.edges.find((e) => e.id === ui.routeEdit!.edgeId)
      : singleSelectedEdge();
    if (!chromeEdge) return;
    const edge = chromeEdge;
    const ends = edgeEndpoints(edge);
    if (!ends) return;
    const wps = edge.routingMode === 'manual' ? (edge.waypoints ?? []) : [];
    if (wps.length === 0 && ui.routeEdit?.edgeId !== edge.id) return;
    const pts = fullRoutePoints(ends.src, ends.tgt, wps, edge.sourceHandle, edge.targetHandle);
    const mids = segmentMidpoints(pts);
    const wr = Math.max(5, 5 * vp.scale);
    const theme = resolveLiveCanvasTheme();
    ctx.save();
    ctx.strokeStyle = theme.handle;
    ctx.fillStyle = theme.bgSurface;
    ctx.lineWidth = Math.max(1.25, 1.25 * vp.scale);
    for (const p of wps) {
      const s = worldToScreen(vp, p.x, p.y);
      ctx.fillStyle = theme.handle;
      ctx.fillRect(s.x - wr, s.y - wr, wr * 2, wr * 2);
      ctx.strokeStyle = theme.bgSurface;
      ctx.strokeRect(s.x - wr, s.y - wr, wr * 2, wr * 2);
    }
    if (ui.routeEdit?.edgeId !== edge.id) {
      ctx.restore();
      return;
    }
    for (const m of mids) {
      const s = worldToScreen(vp, m.x, m.y);
      const r = Math.max(6, 6 * vp.scale);
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fillStyle = theme.handle;
      ctx.fill();
      ctx.strokeStyle = theme.bgSurface;
      ctx.lineWidth = Math.max(1.5, 1.5 * vp.scale);
      ctx.stroke();
      ctx.strokeStyle = theme.textPrimary;
      ctx.lineWidth = Math.max(1.75, 1.75 * vp.scale);
      ctx.lineCap = 'round';
      const arm = r * 0.45;
      ctx.beginPath();
      ctx.moveTo(s.x - arm, s.y);
      ctx.lineTo(s.x + arm, s.y);
      ctx.moveTo(s.x, s.y - arm);
      ctx.lineTo(s.x, s.y + arm);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * lw-chg-002 / LW-UI-021: single registry of write actions (design decision).
   * In read-only mode every one is disabled at 40% opacity with the reason as
   * its tooltip; the accessible name (aria-label / data-i18n) is unchanged.
   */
  const WRITE_ACTION_IDS = [
    'btn-save',
    'btn-add-node',
    'btn-clear',
    'btn-import',
    'btn-agent',
    'btn-view-new',
    'btn-view-rename',
    'btn-view-delete',
    'btn-connect',
    'btn-time-layer-new',
    'btn-undo',
    'btn-redo',
    'project-badge',
  ];

  /** Set or restore the reason tooltip on a write action. */
  function setReadOnlyReason(el: HTMLElement, readOnly: boolean): void {
    if (readOnly) {
      if (el.dataset.origTitle === undefined) el.dataset.origTitle = el.getAttribute('title') ?? '';
      el.title = denialReasonText();
    } else if (el.dataset.origTitle !== undefined) {
      el.title = el.dataset.origTitle;
      delete el.dataset.origTitle;
    }
  }

  function applyWriteAccessUi(): void {
    const toggles = [
      'btn-save',
      'btn-add-node',
      'btn-clear',
      'btn-import',
      'btn-agent',
      'btn-view-new',
      'btn-view-rename',
      'btn-view-delete',
      'project-badge',
    ];
    // Group/Promote have their own selection-aware disabled state.
    updateGroupPromoteUi();
    for (const id of toggles) {
      const el = document.getElementById(id);
      if (!el) continue;
      const disabled = !targetWriteAllowed();
      if (el instanceof HTMLButtonElement) {
        el.disabled = disabled;
      }
      // LW-UI-021: disabled write actions sit at 40% opacity.
      el.style.opacity = disabled ? '0.4' : '1';
      const restingCursor = 'pointer';
      el.style.cursor = disabled ? 'not-allowed' : restingCursor;
      setReadOnlyReason(el, disabled);
      if (id === 'project-badge') {
        el.classList.toggle('clickable', !disabled);
      }
    }

    // Status bar names the mode (AC-3, LW-UI-021): eye icon + localized text.
    const roBadge = document.getElementById('collab-readonly');
    if (roBadge) roBadge.hidden = targetWriteAllowed();

    // Context menu: every entry is a write action; in read-only mode each item
    // is disabled and carries the reason as its tooltip (AC-2).
    document.querySelectorAll('#context-menu button').forEach((b) => {
      const el = b as HTMLButtonElement;
      el.disabled = !ui.canWrite;
      el.style.opacity = ui.canWrite ? '1' : '0.4';
      setReadOnlyReason(el, !ui.canWrite);
    });

    // View dropdown is always interactive: the active view is per-client
    // local state, so read-only sessions can still browse views locally.
    const viewSelect = document.getElementById('view-select') as HTMLSelectElement | null;
    if (viewSelect) {
      viewSelect.disabled = false;
      viewSelect.style.opacity = '1';
    }

    // Disable the DELETE view button when there's only one view.
    const delBtn = document.getElementById('btn-view-delete');
    if (delBtn instanceof HTMLButtonElement) {
      delBtn.disabled = !ui.canWrite || ui.viewList.length <= 1;
      delBtn.style.opacity = delBtn.disabled ? '0.4' : '1';
      delBtn.style.cursor = delBtn.disabled ? 'not-allowed' : 'pointer';
      setReadOnlyReason(delBtn, !ui.canWrite);
    }

    // The LIBRARY button stays enabled (browsing is read-only friendly); the
    // per-item add buttons are gated through requireWriteAccess() and a CSS
    // class on the list (re-rendered on subscribe).
    const list = document.getElementById('library-list');
    if (list) list.classList.toggle('readonly', !canEditCanvas());

    const connectBtn = document.getElementById('btn-connect') as HTMLButtonElement | null;
    if (connectBtn) {
      connectBtn.disabled = !canEditCanvas();
      connectBtn.style.opacity = connectBtn.disabled ? '0.4' : '1';
      connectBtn.style.cursor = connectBtn.disabled ? 'not-allowed' : 'pointer';
      setReadOnlyReason(connectBtn, !ui.canWrite);
    }

    const tlNew = document.getElementById('btn-time-layer-new') as HTMLButtonElement | null;
    if (tlNew) {
      tlNew.disabled = !ui.canWrite;
      tlNew.style.opacity = tlNew.disabled ? '0.4' : '1';
      tlNew.style.cursor = tlNew.disabled ? 'not-allowed' : 'pointer';
      setReadOnlyReason(tlNew, !ui.canWrite);
    }
    const cmpSel = document.getElementById('compare-mode-select') as HTMLSelectElement | null;
    if (cmpSel) {
      cmpSel.disabled = false;
      cmpSel.style.opacity = '1';
    }

    if (!canEditCanvas() && ui.mode === 'connect') {
      ui.mode = 'select';
      document.getElementById('btn-select')?.classList.add('active');
      document.getElementById('btn-connect')?.classList.remove('active');
      ui.connectSource = null;
      ui.connectPreview = null;
    }

    updateUndoRedoUi();
  }

  function updateUndoRedoUi(): void {
    const u = document.getElementById('btn-undo') as HTMLButtonElement | null;
    const r = document.getElementById('btn-redo') as HTMLButtonElement | null;
    if (u) {
      u.disabled = !ui.canWrite || !undoManager.canUndo();
      u.style.opacity = ui.canWrite ? '1' : '0.4';
      setReadOnlyReason(u, !ui.canWrite);
    }
    if (r) {
      r.disabled = !ui.canWrite || !undoManager.canRedo();
      r.style.opacity = ui.canWrite ? '1' : '0.4';
      setReadOnlyReason(r, !ui.canWrite);
    }
  }

  undoManager.on('stack-item-added', updateUndoRedoUi);
  undoManager.on('stack-item-popped', updateUndoRedoUi);
  undoManager.on('stack-cleared', updateUndoRedoUi);

  function runUndo(): void {
    if (!ui.canWrite) return;
    undoManager.undo();
    ui.dirty = true;
    updateUndoRedoUi();
  }

  function runRedo(): void {
    if (!ui.canWrite) return;
    undoManager.redo();
    ui.dirty = true;
    updateUndoRedoUi();
  }

  function requireWriteAccess(): boolean {
    if (targetWriteAllowed()) return true;
    // lw-chg-002/025: a blocked write action says why (localized reason toast).
    toastApi.info(denialReasonText());
    return false;
  }

  let lastRoleBadge: { type: string; role: string; mode: string } | null = null;
  let lastConnStatus: string | null = null;

  function renderConnStatus(): void {
    const dot = document.getElementById('collab-status');
    const lbl = document.getElementById('collab-label');
    if (!dot || !lbl || lastConnStatus === null) return;
    if (lastConnStatus === 'connected') {
      dot.classList.add('connected');
      lbl.textContent = tr('status.connected');
    } else {
      dot.classList.remove('connected');
      lbl.textContent = lastConnStatus === 'offline' ? tr('status.offline') : lastConnStatus;
    }
  }

  function updateRoleBadge(type: string, role: string, mode: string): void {
    lastRoleBadge = { type, role, mode };
    const roleEl = document.getElementById('collab-role');
    const modeEl = document.getElementById('collab-mode');
    if (roleEl) roleEl.textContent = `${type === 'unknown' ? tr('status.unknown') : type}:${role === 'unknown' ? tr('status.unknown') : role}`;
    if (modeEl) modeEl.textContent = mode === 'unknown' ? tr('status.unknown') : mode;
  }

  // L-12: WS/whoami events can fire before the i18n catalog loads — re-render
  // the localized status strings once the catalog is ready / language changes.
  document.addEventListener('linked-workspace:lang-changed', () => {
    renderConnStatus();
    if (lastRoleBadge) updateRoleBadge(lastRoleBadge.type, lastRoleBadge.role, lastRoleBadge.mode);
  });

  async function refreshWhoAmI(room: string): Promise<void> {
    // lw-chg-025 AC-2: ask the write affordance for the current target layer.
    const layer = getActiveTimeLayerId(ydoc);
    const target = `/whoami/${encodeURIComponent(room)}?layer=${encodeURIComponent(layer)}`;
    try {
      const res = await fetch(target);
      if (!res.ok) {
        ui.canWrite = false;
        applyWriteAccessUi();
        updateRoleBadge('unknown', 'unknown', 'unknown');
        return;
      }
      const payload = (await res.json()) as WhoAmIResponse;
      ui.canWrite = payload.session.canWrite;
      ui.writeAffordance = payload.session.writeAffordance ?? null;
      // Test hook only (compiled out of production bundles): ?readonly=1 simulates
      // a read-only session in e2e (LW-UI-021); the server policy still decides.
      if (__LW_TEST_HOOK__ && new URLSearchParams(location.search).get('readonly') === '1') {
        ui.canWrite = false;
      }
      applyWriteAccessUi();
      updateRoleBadge(payload.principal.type, payload.principal.role, payload.session.mode);
    } catch {
      ui.canWrite = false;
      applyWriteAccessUi();
      updateRoleBadge('unknown', 'unknown', 'unknown');
    }
  }

  function publishIdentity(): void {
    conn.provider?.awareness.setLocalStateField('user', {
      name: getDisplayName(),
      color: getDisplayColor(),
    });
  }

  function paintIdentityChip(): void {
    const colorBtn = document.getElementById('btn-display-color');
    if (colorBtn) colorBtn.style.background = getDisplayColor();
    const nameBtn = document.getElementById('btn-display-name');
    if (nameBtn) nameBtn.textContent = getDisplayName();
    const custom = document.getElementById('input-display-color') as HTMLInputElement | null;
    if (custom) custom.value = getDisplayColor();
    document.querySelectorAll('#color-swatches .color-swatch').forEach((el) => {
      el.classList.toggle('selected', (el as HTMLElement).dataset.color === getDisplayColor());
    });
  }

  function renderAwarenessUsers(): void {
    const container = document.getElementById('collab-users');
    if (!container || !conn.provider) return;
    container.innerHTML = '';
    forEachAwarenessState((raw, clientId) => {
      const aState = raw as { user?: { name: string; color: string } };
      if (!aState.user || clientId === ydoc.clientID) return;
      const el = document.createElement('div');
      el.className = 'user-dot';
      el.style.background = aState.user.color;
      el.title = aState.user.name;
      el.textContent = aState.user.name[0] ?? '?';
      container.appendChild(el);
    });
  }

  function wireIdentity(): void {
    const nameBtn = document.getElementById('btn-display-name');
    const nameInput = document.getElementById('input-display-name') as HTMLInputElement | null;
    const colorBtn = document.getElementById('btn-display-color');
    const palette = document.getElementById('color-palette');
    const swatches = document.getElementById('color-swatches');
    const custom = document.getElementById('input-display-color') as HTMLInputElement | null;
    if (!nameBtn || !nameInput || !colorBtn || !palette || !swatches) return;

    swatches.innerHTML = '';
    for (const color of USER_COLORS) {
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = 'color-swatch';
      swatch.dataset.color = color;
      swatch.style.background = color;
      swatch.title = color;
      swatch.setAttribute('aria-label', `Color ${color}`);
      swatch.addEventListener('click', () => {
        setDisplayColor(color);
        palette.hidden = true;
      });
      swatches.appendChild(swatch);
    }

    let editing = false;
    const startEdit = (): void => {
      if (editing) return;
      editing = true;
      palette.hidden = true;
      nameInput.value = getDisplayName();
      nameBtn.hidden = true;
      nameInput.hidden = false;
      nameInput.focus();
      nameInput.select();
    };
    const finishEdit = (commit: boolean): void => {
      if (!editing) return;
      editing = false;
      if (commit) setDisplayName(nameInput.value);
      nameInput.hidden = true;
      nameBtn.hidden = false;
      paintIdentityChip();
    };

    let ignoreSyntheticClick = false;
    const armClickGuard = (): void => {
      ignoreSyntheticClick = true;
      window.setTimeout(() => {
        ignoreSyntheticClick = false;
      }, 0);
    };

    nameBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      armClickGuard();
      startEdit();
    });
    nameBtn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (ignoreSyntheticClick) return;
      startEdit();
    });
    window.addEventListener(DISPLAY_NAME_EDIT_EVENT, startEdit);
    nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        finishEdit(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finishEdit(false);
      }
    });
    nameInput.addEventListener('blur', () => {
      window.setTimeout(() => finishEdit(true), 0);
    });

    let lastPaletteToggleAt = 0;
    const togglePalette = (): void => {
      const now = Date.now();
      if (now - lastPaletteToggleAt < 250) return;
      lastPaletteToggleAt = now;
      palette.hidden = !palette.hidden;
      paintIdentityChip();
    };
    colorBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      togglePalette();
    });
    colorBtn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      togglePalette();
    });
    custom?.addEventListener('input', () => {
      setDisplayColor(custom.value);
    });
    document.addEventListener(
      'pointerdown',
      (ev) => {
        if (palette.hidden) return;
        const identity = document.getElementById('collab-identity');
        if (identity?.contains(ev.target as Node)) return;
        palette.hidden = true;
      },
      true,
    );

    paintIdentityChip();
    onDisplayNameChange(() => {
      paintIdentityChip();
      publishIdentity();
    });
    onDisplayColorChange(() => {
      paintIdentityChip();
      publishIdentity();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Dynamic dropdowns: +NODE, edit-popup type, connect-popup relation. */
  /* ------------------------------------------------------------------ */

  function buildAddNodeDropdown(): void {
    const dd = document.getElementById('node-type-dropdown');
    if (!dd) return;
    dd.innerHTML = '';
    // B-08 (Figma frame 13): search filter on top of the type list.
    const search = document.createElement('input');
    search.type = 'text';
    search.id = 'node-type-search';
    search.className = 'nodelist-search';
    search.setAttribute('data-i18n-placeholder', 'nodelist.search');
    search.placeholder = tr('nodelist.search');
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      // Filter items, then show a group label only if it has a visible item.
      const sections: { label: HTMLElement; items: HTMLElement[] }[] = [];
      let current: { label: HTMLElement; items: HTMLElement[] } | null = null;
      for (const el of Array.from(dd.children)) {
        const h = el as HTMLElement;
        if (h.classList.contains('dropdown-group-label')) {
          current = { label: h, items: [] };
          sections.push(current);
        } else if (h.classList.contains('dropdown-item') && current) {
          const show = !q || (h.textContent?.toLowerCase() ?? '').includes(q);
          h.style.display = show ? '' : 'none';
          current.items.push(h);
        }
      }
      for (const sec of sections) {
        sec.label.style.display = sec.items.some((i) => i.style.display !== 'none') ? '' : 'none';
      }
    });
    dd.appendChild(search);
    const grouped = new Map<ArchAspect, ArchElementType[]>();
    for (const t of ARCHIMATE_NEW_TYPES) {
      const aspect = ARCH_ELEMENT_SEMANTICS[t].aspect;
      const list = grouped.get(aspect) ?? [];
      list.push(t);
      grouped.set(aspect, list);
    }
    for (const aspect of ASPECT_ORDER) {
      const items = grouped.get(aspect);
      if (!items || items.length === 0) continue;
      const groupLabel = document.createElement('div');
      groupLabel.className = 'dropdown-group-label';
      groupLabel.textContent = aspectLabel(aspect);
      dd.appendChild(groupLabel);
      for (const t of items) {
        const def = ARCH_ELEMENT_SEMANTICS[t];
        const stroke = DEFAULT_ASPECT_PRESENTATION[def.aspect].stroke;
        const kind = DEFAULT_ASPECT_PRESENTATION[def.aspect].kind;
        const item = document.createElement('div');
        item.className = 'dropdown-item';
        item.dataset.type = t;
        const dot = document.createElement('span');
        dot.className = 'dot';
        dot.style.background = stroke;
        const label = document.createElement('span');
        label.textContent = typeLabel(t);
        const tag = document.createElement('span');
        tag.className = 'kind-tag';
        tag.textContent = kind;
        item.appendChild(dot);
        item.appendChild(label);
        item.appendChild(tag);
        item.addEventListener('click', () => {
          if (!requireWriteAccess() || !canEditCanvas()) return;
          createNodeOfType(t);
          dd.style.display = 'none';
        });
        dd.appendChild(item);
      }
    }
  }

  function buildEditTypeSelect(): void {
    const sel = document.getElementById('edit-type') as HTMLSelectElement | null;
    if (!sel) return;
    sel.innerHTML = '';
    for (const aspect of ASPECT_ORDER) {
      const types = ARCHIMATE_NEW_TYPES.filter((t) => ARCH_ELEMENT_SEMANTICS[t].aspect === aspect);
      if (types.length === 0) continue;
      const grp = document.createElement('optgroup');
      grp.label = aspectLabel(aspect);
      for (const t of types) {
        const opt = document.createElement('option');
        opt.value = t;
        opt.textContent = typeLabel(t);
        grp.appendChild(opt);
      }
      sel.appendChild(grp);
    }
  }

  function buildConnectRelationSelect(): void {
    const sel = document.getElementById('connect-relation-type') as HTMLSelectElement | null;
    if (!sel) return;
    sel.innerHTML = '';
    for (const t of Object.keys(ARCH_RELATION_TYPES) as ArchRelationType[]) {
      const opt = document.createElement('option');
      opt.value = t;
      opt.textContent = `${t} — ${relationLabel(t)}`;
      sel.appendChild(opt);
    }
    sel.value = 'SERVING';
  }

  function buildEdgeRelationSelect(): void {
    const sel = document.getElementById('edge-relation-type') as HTMLSelectElement | null;
    if (!sel) return;
    sel.innerHTML = '';
    for (const t of Object.keys(ARCH_RELATION_TYPES) as ArchRelationType[]) {
      const opt = document.createElement('option');
      opt.value = t;
      opt.textContent = `${t} — ${relationLabel(t)}`;
      sel.appendChild(opt);
    }
  }

  buildAddNodeDropdown();
  buildEditTypeSelect();
  buildConnectRelationSelect();
  buildEdgeRelationSelect();
  bindSelectionToolbar();

  function prepareEditTypeSelectForCurrent(currentType: ArchElementType): void {
    const sel = document.getElementById('edit-type') as HTMLSelectElement | null;
    if (!sel) return;
    sel.value = currentType;
  }

  /* ------------------------------------------------------------------ */
  /* Node creation                                                      */
  /* ------------------------------------------------------------------ */

  function createNodeOfType(type: ArchElementType): void {
    const w = screenToWorld(viewport(), canvasCssW / 2, canvasCssH / 2);
    const activeTl = getActiveTimeLayerId(ydoc);
    const id = `el_${Math.random().toString(36).slice(2, 10)}`;
    const element: ArchElement = {
      id,
      type,
      name: tr('default.newNode'),
    };
    try {
      if (activeTl === 'base') {
        yWriteElement(ydoc, element);
        yWriteViewNode(ydoc, { elementId: id, x: w.x, y: w.y }, ui.activeViewId);
      } else {
        appendElementAddInTimeLayer(ydoc, activeTl, element, ui.activeViewId, {
          elementId: id,
          x: w.x,
          y: w.y,
        });
      }
    } catch (err) {
      toastApi.error(humanizeError(err));
      return;
    }
    let spec: RenderView;
    try {
      spec = renderViewFromYDoc(ydoc, ui.activeViewId);
    } catch {
      return;
    }
    const node = spec.nodes.find((n) => (n.archElementId ?? n.id) === id);
    if (node) {
      ui.editingNodeId = node.id;
      collab.openEditPopup(node, canvasCssW / 2, canvasCssH / 2);
    }
  }

  function createConnectedNode(source: RenderNode): void {
    const activeTl = getActiveTimeLayerId(ydoc);
    const origin = quickAddNodeOriginWorld(source);
    const id = `el_${Math.random().toString(36).slice(2, 10)}`;
    const type = (source.type in ARCH_ELEMENT_SEMANTICS ? source.type : 'APPLICATION_COMPONENT') as ArchElementType;
    const element: ArchElement = { id, type, name: tr('default.newNode') };
    const seed: Partial<ViewNode> & { x: number; y: number } = { x: origin.x, y: origin.y };
    if (source.kind !== undefined) seed.kind = source.kind;
    if (source.bodyFill !== undefined) seed.fill = source.bodyFill;
    if (source.strokeColor !== undefined) seed.stroke = source.strokeColor;
    if (source.fontSize !== undefined) seed.fontSize = source.fontSize;
    if (source.width !== undefined) seed.width = source.width;
    if (source.height !== undefined) seed.height = source.height;
    try {
      const relId = `rel_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      const sourceElementId = source.archElementId ?? source.id;
      if (activeTl === 'base') {
        yWriteElement(ydoc, element);
        yWriteViewNode(ydoc, { elementId: id, ...seed }, ui.activeViewId);
        yWriteEdge(ydoc, { id: relId, source: sourceElementId, target: id, label: '', relationType: 'SERVING' }, ui.activeViewId);
      } else {
        appendElementAddInTimeLayer(ydoc, activeTl, element, ui.activeViewId, seed);
        appendRelationAddInTimeLayer(ydoc, activeTl, {
          id: relId,
          type: 'SERVING',
          source: sourceElementId,
          target: id,
        });
      }
    } catch (err) {
      toastApi.error(humanizeError(err));
      return;
    }
    let spec: RenderView;
    try {
      spec = renderViewFromYDoc(ydoc, ui.activeViewId);
    } catch {
      return;
    }
    const node = spec.nodes.find((n) => (n.archElementId ?? n.id) === id);
    ui.selected.clear();
    if (node) ui.selected.add(node.id);
    ui.dirty = true;
  }

  /* ------------------------------------------------------------------ */
  /* Floating selection toolbar                                         */
  /* ------------------------------------------------------------------ */

  let colorPaletteTarget: 'fill' | 'stroke' | null = null;
  /** Value before the palette opened; null = "auto" (no explicit color). */
  let colorPaletteOriginal: string | null | undefined;
  let toolbarSyncKey = '';

  function hideColorPalette(): void {
    colorPaletteTarget = null;
    colorPaletteOriginal = undefined;
    const pal = document.getElementById('sel-color-palette');
    if (pal) {
      pal.classList.remove('visible');
      pal.hidden = true;
    }
  }

  /** A8: live preview — paint the color onto the local spec only (no Yjs write). */
  function previewSelectionColor(v: string): void {
    const n = selectionChromeNode();
    if (!n || !colorPaletteTarget) return;
    if (colorPaletteTarget === 'fill') n.bodyFill = v;
    else n.strokeColor = v;
  }

  /** A8: apply the picked color in one Yjs transaction (one undo step) and close. */
  function applySelectionColor(v: string): void {
    if (colorPaletteTarget === 'fill') applySelectionPatch({ fill: v });
    else if (colorPaletteTarget === 'stroke') applySelectionPatch({ stroke: v });
    hideColorPalette();
  }

  /** A8: Escape cancels an unfinished pick — restore the pre-palette color locally. */
  function cancelSelectionColor(): void {
    const n = selectionChromeNode();
    if (n && colorPaletteTarget && colorPaletteOriginal !== undefined) {
      if (colorPaletteTarget === 'fill') n.bodyFill = colorPaletteOriginal ?? undefined;
      else n.strokeColor = colorPaletteOriginal ?? undefined;
    }
    hideColorPalette();
  }

  /**
   * L-06: one shared patch entry point for the selection toolbar AND the
   * Inspector dock — applies to every selected object in ONE Yjs transaction
   * (one undo step). Mixed selections show "mixed" in the UI; the field only
   * changes when the user touches it.
   */
  function applySelectionPatch(patch: Partial<ViewNode>): void {
    if (!canEditCanvas() || ui.selected.size === 0) return;
    const targets: SelectionPatchTarget[] = [];
    for (const id of ui.selected) {
      const n = ui.spec.nodes.find((x) => x.id === id);
      if (!n) continue;
      const syn = parseSyntheticCompositeDiagramId(id);
      if (syn) {
        targets.push({ compositeId: syn.compositeId });
      } else if (isSemanticElementNode(n)) {
        targets.push({ elementId: n.archElementId ?? n.id });
      }
    }
    if (targets.length === 0) return;
    try {
      applyPatchToSelection(ydoc, ui.activeViewId, getActiveTimeLayerId(ydoc), targets, patch);
    } catch (err) {
      toastApi.error(humanizeError(err));
    }
  }

  /** L-06: type change for a multi-selection — per-element, same validation as single. */
  function applySelectionTypeForSelection(type: ArchElementType): void {
    if (!canEditCanvas() || ui.selected.size === 0) return;
    if (!(type in ARCH_ELEMENT_SEMANTICS)) return;
    const tl = getActiveTimeLayerId(ydoc);
    const project = tl === 'base' ? archProjectFromYDoc(ydoc) : null;
    ydoc.transact(() => {
      for (const id of ui.selected) {
        const n = ui.spec.nodes.find((x) => x.id === id);
        if (!n || !isSemanticElementNode(n)) continue;
        const elementId = n.archElementId ?? n.id;
        try {
          if (tl === 'base') {
            const current = project?.elements.find((e) => e.id === elementId);
            if (!current) continue;
            yWriteElement(ydoc, { ...current, type });
          } else {
            upsertElementPatchInTimeLayer(ydoc, tl, elementId, { type });
          }
        } catch (err) {
          toastApi.error(humanizeError(err));
        }
      }
    });
  }

  function applySelectionType(type: ArchElementType): void {
    const n = selectionChromeNode();
    if (!n || !isSemanticElementNode(n) || !canEditCanvas()) return;
    try {
      upsertElementPatchInTimeLayer(ydoc, getActiveTimeLayerId(ydoc), n.archElementId ?? n.id, { type });
    } catch (err) {
      toastApi.error(humanizeError(err));
    }
  }

  /** Merge an inspector patch onto a baseline element. Empty optional fields are cleared. */
  function mergeElementPatch(
    current: ArchElement,
    patch: Partial<{ name: string; description?: string; documentation?: string; tags?: string[]; properties?: Record<string, string> }>,
  ): ArchElement {
    const next: ArchElement = { ...current, ...patch };
    if (patch.documentation === '') delete next.documentation;
    if (patch.description === '') delete next.description;
    if (patch.tags && patch.tags.length === 0) delete next.tags;
    if (patch.properties && Object.keys(patch.properties).length === 0) delete next.properties;
    return next;
  }

  /** lw-chg-001: patch element-level fields (name, description, ...) on every selected element. */
  function applySelectionElementPatch(
    patch: Partial<{ name: string; description?: string; documentation?: string; tags?: string[]; properties?: Record<string, string> }>,
  ): void {
    if (!canEditCanvas() || ui.selected.size === 0) return;
    const tl = getActiveTimeLayerId(ydoc);
    const project = tl === 'base' ? archProjectFromYDoc(ydoc) : null;
    ydoc.transact(() => {
      for (const id of ui.selected) {
        const n = ui.spec.nodes.find((x) => x.id === id);
        if (!n || !isSemanticElementNode(n)) continue;
        const elementId = n.archElementId ?? n.id;
        try {
          if (tl === 'base') {
            const current = project?.elements.find((e) => e.id === elementId);
            if (!current) continue;
            yWriteElement(ydoc, mergeElementPatch(current, patch));
          } else {
            upsertElementPatchInTimeLayer(ydoc, tl, elementId, patch);
          }
        } catch (err) {
          toastApi.error(humanizeError(err));
        }
      }
    });
  }

  /** lw-chg-001 AC-2: patch relation fields (label, properties) on every selected edge. */
  function applySelectionRelationPatch(patch: { label?: string; properties?: Record<string, string> }): void {
    if (!canEditCanvas() || ui.selected.size === 0) return;
    const tl = getActiveTimeLayerId(ydoc);
    ydoc.transact(() => {
      for (const id of ui.selected) {
        const e = ui.spec.edges.find((x) => x.id === id);
        if (!e) continue;
        const relId = e.archRelationId ?? e.id;
        try {
          if (tl === 'base') {
            yPatchRelation(ydoc, relId, { label: patch.label, properties: patch.properties });
          } else {
            patchRelationAddInTimeLayer(ydoc, tl, relId, { label: patch.label, properties: patch.properties });
          }
        } catch (err) {
          toastApi.error(humanizeError(err));
        }
      }
    });
  }

  function buildSelTypeSelect(): void {
    const sel = document.getElementById('sel-type') as HTMLSelectElement | null;
    if (!sel) return;
    sel.innerHTML = '';
    for (const aspect of ASPECT_ORDER) {
      const types = ARCHIMATE_NEW_TYPES.filter((t) => ARCH_ELEMENT_SEMANTICS[t].aspect === aspect);
      if (types.length === 0) continue;
      const grp = document.createElement('optgroup');
      grp.label = aspectLabel(aspect);
      for (const t of types) {
        const opt = document.createElement('option');
        opt.value = t;
        opt.textContent = typeLabel(t);
        grp.appendChild(opt);
      }
      sel.appendChild(grp);
    }
  }

  function setToolbarNodeMode(on: boolean): void {
    for (const id of ['sel-type', 'sel-kind', 'sel-font', 'sel-fill', 'sel-stroke']) {
      const el = document.getElementById(id);
      if (el) el.style.display = on ? '' : 'none';
    }
    for (const id of [
      'sel-flow',
      'sel-route-straighten',
      'sel-route-elbow',
      'sel-route-manual',
    ]) {
      const el = document.getElementById(id);
      if (el) el.hidden = on;
    }
  }

  function positionToolbar(bar: HTMLElement, left: number, top: number): void {
    const bw = bar.offsetWidth || 280;
    const bh = bar.offsetHeight || 36;
    const maxL = Math.max(8, canvas.offsetWidth - bw - 8);
    // lw-chg-032 P6 (AC-11): clamp all four sides so the toolbar stays fully
    // visible when the label point is outside the canvas.
    const maxT = Math.max(8, canvas.offsetHeight - bh - 8);
    bar.style.left = `${Math.min(maxL, Math.max(8, left - bw / 2))}px`;
    bar.style.top = `${Math.min(maxT, Math.max(8, top - bh - 12))}px`;
  }

  function updateSelectionToolbar(vp: ReturnType<typeof viewport>): void {
    const bar = document.getElementById('selection-toolbar');
    if (!bar) return;
    const ratioX = 1;
    const ratioY = 1;
    const edge = singleSelectedEdge();
    if (edge && canEditCanvas()) {
      const ends = edgeEndpoints(edge);
      const offsets = duplicateOffsetMap(ui.spec.edges);
      const path =
        ends &&
        computeEdgePath(edge, ends.src, ends.tgt, vp, offsets.get(edge.id) ?? 0);
      const lx = path ? path.labelX * ratioX : canvasCssW / 2;
      const ly = path ? path.labelY * ratioY : 40;
      bar.classList.add('visible');
      setToolbarNodeMode(false);
      positionToolbar(bar, lx, ly);
      const flowSel = document.getElementById('sel-flow') as HTMLSelectElement | null;
      const straightenBtn = document.getElementById('sel-route-straighten');
      const elbowBtn = document.getElementById('sel-route-elbow');
      const manBtn = document.getElementById('sel-route-manual');
      const manual = edge.routingMode === 'manual';
      // lw-chg-032 P6: active state follows the effective routing; a stale
      // manual route is emphasized on the Straighten button (design B).
      straightenBtn?.classList.toggle('active', !manual && edge.routing === 'straight');
      elbowBtn?.classList.toggle('active', !manual && edge.routing !== 'straight');
      manBtn?.classList.toggle('active', manual);
      let stale = false;
      if (manual && ends) {
        stale = isRouteStale(
          edge.routeAnchors,
          ends.src,
          ends.tgt,
          edge.sourceHandle,
          edge.targetHandle,
        );
      }
      if (stale) straightenBtn?.setAttribute('data-stale', '');
      else straightenBtn?.removeAttribute('data-stale');
      const key = `edge:${edge.id}:${edge.flow ?? ''}:${edge.routingMode ?? 'auto'}:${edge.routing ?? ''}:${stale}`;
      if (key === toolbarSyncKey) return;
      toolbarSyncKey = key;
      if (flowSel) flowSel.value = edge.flow ?? '';
      return;
    }
    const n = selectionChromeNode();
    if (!n) {
      bar.classList.remove('visible');
      hideColorPalette();
      toolbarSyncKey = '';
      return;
    }
    setToolbarNodeMode(true);
    const origin = worldToScreen(vp, n.x, n.y);
    const nw = (n.width ?? NODE_WIDTH) * vp.scale * ratioX;
    const left = origin.x * ratioX + nw / 2;
    const top = origin.y * ratioY;
    bar.classList.add('visible');
    positionToolbar(bar, left, top);

    const typeSel = document.getElementById('sel-type') as HTMLSelectElement | null;
    const kindSel = document.getElementById('sel-kind') as HTMLSelectElement | null;
    const fontSel = document.getElementById('sel-font') as HTMLSelectElement | null;
    const semantic = isSemanticElementNode(n);
    const editable = semantic ? canEditCanvas() : ui.canWrite;
    if (typeSel) {
      typeSel.disabled = !semantic || !canEditCanvas();
      typeSel.style.display = semantic ? '' : 'none';
    }
    if (kindSel) kindSel.disabled = !editable;
    if (fontSel) {
      fontSel.disabled = !semantic || !canEditCanvas();
      fontSel.style.display = semantic ? '' : 'none';
    }
    const fillBtn = document.getElementById('sel-fill') as HTMLButtonElement | null;
    const strokeBtn = document.getElementById('sel-stroke') as HTMLButtonElement | null;
    if (fillBtn) fillBtn.disabled = !editable;
    if (strokeBtn) strokeBtn.disabled = !editable;

    const key = `${n.id}:${n.type}:${n.kind ?? ''}:${n.bodyFill ?? ''}:${n.strokeColor ?? ''}:${n.fontSize ?? ''}:${editable}`;
    if (key === toolbarSyncKey) return;
    toolbarSyncKey = key;
    if (typeSel && semantic) typeSel.value = n.type;
    if (kindSel) kindSel.value = n.kind && (NODE_KINDS as readonly string[]).includes(n.kind) ? n.kind : '';
    if (fontSel) fontSel.value = n.fontSize ? String(n.fontSize) : '';
  }

  function openColorPalette(target: 'fill' | 'stroke', anchor: HTMLElement): void {
    const pal = document.getElementById('sel-color-palette');
    if (!pal) return;
    colorPaletteTarget = target;
    const curNode = selectionChromeNode();
    colorPaletteOriginal = curNode
      ? (target === 'fill' ? curNode.bodyFill : curNode.strokeColor) ?? null
      : undefined;
    pal.hidden = false;
    pal.classList.add('visible');
    const host = document.getElementById('canvas-container');
    const hr = host?.getBoundingClientRect();
    const ar = anchor.getBoundingClientRect();
    if (hr) {
      pal.style.left = `${ar.left - hr.left}px`;
      pal.style.top = `${ar.bottom - hr.top + 6}px`;
    }
    const custom = document.getElementById('sel-color-custom') as HTMLInputElement | null;
    const n = selectionChromeNode();
    if (custom && n) {
      const cur = target === 'fill' ? n.bodyFill : n.strokeColor;
      if (cur && /^#[0-9a-fA-F]{6}$/.test(cur)) custom.value = cur;
    }
  }

  function bindSelectionToolbar(): void {
    buildSelTypeSelect();
    const swatches = document.getElementById('sel-color-swatches');
    if (swatches && swatches.childElementCount === 0) {
      for (const color of styleSwatches()) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'swatch-btn';
        b.style.background = color;
        b.title = color;
        b.addEventListener('click', () => {
          applySelectionColor(color); // one Yjs transaction, then close (A8)
        });
        swatches.appendChild(b);
      }
    }
    document.getElementById('sel-type')?.addEventListener('change', (ev) => {
      const v = (ev.target as HTMLSelectElement).value as ArchElementType;
      if (v) applySelectionType(v);
    });
    document.getElementById('sel-kind')?.addEventListener('change', (ev) => {
      const v = (ev.target as HTMLSelectElement).value;
      if (v === '') return;
      if ((NODE_KINDS as readonly string[]).includes(v)) {
        applySelectionPatch({ kind: v as NodeKind });
      }
    });
    document.getElementById('sel-font')?.addEventListener('change', (ev) => {
      const raw = (ev.target as HTMLSelectElement).value;
      const fontSize = raw === '' ? 13 : Number(raw);
      if (Number.isFinite(fontSize) && fontSize > 0) applySelectionPatch({ fontSize });
    });
    document.getElementById('sel-fill')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      openColorPalette('fill', ev.currentTarget as HTMLElement);
    });
    document.getElementById('sel-stroke')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      openColorPalette('stroke', ev.currentTarget as HTMLElement);
    });
    document.getElementById('sel-flow')?.addEventListener('change', (ev) => {
      const edge = singleSelectedEdge();
      if (!edge || !canEditCanvas()) return;
      const v = (ev.target as HTMLSelectElement).value as EdgeFlow | '';
      persistEdgeRoute(edge, { flow: v === '' ? null : v });
    });
    document.getElementById('sel-route-straighten')?.addEventListener('click', () => {
      const edge = singleSelectedEdge();
      if (!edge) return;
      resetEdgeRoute(edge, 'straight');
    });
    document.getElementById('sel-route-elbow')?.addEventListener('click', () => {
      const edge = singleSelectedEdge();
      if (!edge) return;
      resetEdgeRoute(edge, 'orthogonal');
    });
    document.getElementById('sel-route-manual')?.addEventListener('click', () => {
      const edge = singleSelectedEdge();
      if (!edge) return;
      enterRouteEdit(edge);
    });
    const customColor = document.getElementById('sel-color-custom') as HTMLInputElement | null;
    // A8: slider/input = live preview on the canvas (local only, no Yjs write);
    // change/Enter = apply as a single Yjs transaction (one undo step) + close;
    // Escape = cancel the unfinished pick and close.
    customColor?.addEventListener('input', () => {
      previewSelectionColor(customColor.value);
    });
    customColor?.addEventListener('change', () => {
      applySelectionColor(customColor.value);
    });
    customColor?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        ev.stopPropagation();
        applySelectionColor(customColor.value);
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        cancelSelectionColor();
      }
    });
    document.addEventListener(
      'pointerdown',
      (ev) => {
        const pal = document.getElementById('sel-color-palette');
        const t = ev.target as Node | null;
        if (!pal || pal.hidden) return;
        if (pal.contains(t) || (t instanceof Node && document.getElementById('sel-fill')?.contains(t))) return;
        if (t instanceof Node && document.getElementById('sel-stroke')?.contains(t)) return;
        hideColorPalette();
      },
      true,
    );
  }

  /* ------------------------------------------------------------------ */
  /* Subscriptions                                                      */
  /* ------------------------------------------------------------------ */

  applyWriteAccessUi();
  wireIdentity();

  const unsubDiagram = subscribeDiagram(ydoc, (payload) => {
    // lw-chg-031: while the local timeline lens is active it wins over the
    // shared payload; the shared active layer itself is never touched.
    const override = collab.timeline.specOverride();
    const spec = override ? override.spec : payload.spec;
    const ghostUnderlay = override ? null : payload.ghostUnderlay;
    const positionGhosts = override ? [] : payload.positionGhosts;
    ui.spec = {
      nodes: Array.isArray(spec.nodes) ? spec.nodes : [],
      edges: Array.isArray(spec.edges) ? spec.edges : [],
    };
    ui.specRevision++;
    ui.ghostUnderlay =
      ghostUnderlay &&
      (Array.isArray(ghostUnderlay.nodes) || Array.isArray(ghostUnderlay.edges))
        ? {
            nodes: Array.isArray(ghostUnderlay.nodes) ? ghostUnderlay.nodes : [],
            edges: Array.isArray(ghostUnderlay.edges) ? ghostUnderlay.edges : [],
          }
        : null;
    ui.positionGhosts = Array.isArray(positionGhosts) ? positionGhosts : [];
    ui.dirty = true;
    updateBadge();
    if (ui.libraryOpen) collab.renderLibrary();
  }, () => ui.activeViewId);

  const unsubViews = subscribeViews(ydoc, (views) => {
    ui.viewList = views;
    // activeViewId is per-client local state — reconcile only if the current
    // view disappeared (e.g. deleted), never adopt the shared meta value.
    reconcileLocalView(ui, views.map((v) => v.id));
    collab.renderViewBar();
    updateBadge();
    if (ui.libraryOpen) collab.renderLibrary();
  });

  const unsubProjectName = subscribeProjectName(ydoc, (name) => {
    ui.projectName = name;
    const badge = document.getElementById('project-badge');
    if (badge) badge.textContent = name;
  });

  const unsubTimeLayers = subscribeTimeLayers(ydoc, (state) => {
    const changedLayer = state.activeTimeLayerId !== ui.activeTimeLayerId;
    ui.timeLayers = state.layers;
    ui.activeTimeLayerId = state.activeTimeLayerId;
    ui.compareMode = state.compareMode;
    collab.renderTimeLayerBar();
    // lw-chg-031: a writer selecting a layer in the Layer menu exits the local
    // playback lens (the canvas follows the shared state); layer list and
    // visibility changes reconcile the played steps.
    if (changedLayer) collab.timeline.exit();
    collab.timeline.refresh();
    // lw-chg-025 AC-2: the affordance is per target layer; refresh on switch.
    if (changedLayer) void refreshWhoAmI(getRoomName());
  });

  // lw-chg-025 AC-3: divergence is diffed against the last server revision.
  ydoc.on('update', () => scheduleDivergenceUi());

  document.getElementById('btn-time-layer-new')?.addEventListener('click', () => {
    if (!requireWriteAccess()) return;
    openTextModal({
      title: 'New time layer id (slug)',
      initial: '2026-q4',
      onConfirm: (layerId) => {
        const id = layerId.trim();
        if (!id.length) return;
        openTextModal({
          title: 'Display label',
          initial: id,
          onConfirm: (label) => {
            try {
              createTimeLayerInYDoc(ydoc, id, label.trim() || id);
            } catch (err) {
              toastApi.error(humanizeError(err));
            }
          },
        });
      },
    });
  });

  document.getElementById('compare-mode-select')?.addEventListener('change', (e) => {
    const v = (e.target as HTMLSelectElement).value;
    if (v === 'none' || v === 'base' || v === 'previous') {
      setCompareMode(ydoc, v);
    }
  });

  /* ------------------------------------------------------------------ */
  /* Canvas render loop                                                 */
  /* ------------------------------------------------------------------ */

  function drawRemoteCursors(): void {
    if (!conn.provider) return;
    const vp = viewport();
    forEachAwarenessState((raw, clientId) => {
      const aState = raw as {
        user?: { name: string; color: string };
        cursor?: { x: number; y: number };
      };
      if (clientId === ydoc.clientID) return;
      if (!aState.cursor || !aState.user) return;
      const sc = worldToScreen(vp, aState.cursor.x, aState.cursor.y);
      c.fillStyle = aState.user.color ?? resolveLiveCanvasTheme().textPrimary;
      c.beginPath();
      c.arc(sc.x, sc.y, 5, 0, Math.PI * 2);
      c.fill();
      c.font = `bold ${11 * vp.scale}px "IBM Plex Mono", monospace`;
      c.fillStyle = aState.user.color ?? resolveLiveCanvasTheme().textPrimary;
      c.fillText(aState.user.name, sc.x + 10, sc.y - 6);
    });
  }

  function drawConnectPreview(): void {
    if (!ui.connectPreview) return;
    const src = ui.spec.nodes.find((n) => n.id === ui.connectPreview!.startNodeId);
    if (!src) return;
    const vp = viewport();
    // lw-chg-032 P3 (design C.4): the preview starts at the used port, or at
    // the nearest side point of the source otherwise, and the end snaps to the
    // target port while hovering a target element.
    const endWorld = screenToWorld(vp, ui.connectPreview.endX, ui.connectPreview.endY);
    const hover = hitTestNodeAtWorld(ui.spec, endWorld.x, endWorld.y);
    const hoverTarget = hover && isSemanticElementNode(hover) ? hover : null;
    const { start, end } = connectPreviewEndpoints(
      src,
      endWorld,
      ui.connectSourceHandle,
      hoverTarget,
      vp.scale,
    );
    const s = worldToScreen(vp, start.x, start.y);
    const t = worldToScreen(vp, end.x, end.y);
    c.strokeStyle = resolveLiveCanvasTheme().selection;
    c.lineWidth = 2 * vp.scale;
    c.setLineDash([6 * vp.scale, 4 * vp.scale]);
    c.beginPath();
    c.moveTo(s.x, s.y);
    c.lineTo(t.x, t.y);
    c.stroke();
    c.setLineDash([]);
  }

  function drawAlignmentGuides(vp: ReturnType<typeof viewport>): void {
    if (!ui.guides) return;
    c.save();
    c.strokeStyle = resolveLiveCanvasTheme().brandSignal;
    c.lineWidth = 1;
    c.setLineDash([4, 4]);
    for (const gx of ui.guides.v) {
      const s = worldToScreen(vp, gx, 0);
      c.beginPath();
      c.moveTo(s.x, 0);
      c.lineTo(s.x, canvasCssH);
      c.stroke();
    }
    for (const gy of ui.guides.h) {
      const s = worldToScreen(vp, 0, gy);
      c.beginPath();
      c.moveTo(0, s.y);
      c.lineTo(canvasCssW, s.y);
      c.stroke();
    }
    c.setLineDash([]);
    c.restore();
  }

  function updateZoomLabel(): void {
    const el = document.getElementById('zoom-label');
    if (el) el.textContent = `${Math.round(ui.scale * 100)}%`;
  }

  // Declared before loop(): the first frame runs synchronously below and
  // renderMinimap() / the agent preview must not hit the const temporal dead zone.
  const minimapEl = document.getElementById('minimap') as HTMLCanvasElement | null;
  let minimapVp: { offsetX: number; offsetY: number; scale: number } | null = null;
  /** lw-chg-026: the spec revision the minimap last painted (or hid for). Declared
   *  here because the first loop() frame runs synchronously and calls renderMinimap(). */
  let minimapRevision = -1;

  // lw-chg-032 P7.4/P7.5: the active view's presentation profile, resolved
  // from the project and memoized per spec revision (ui.specRevision bumps
  // exactly when ui.spec is rebuilt), so the render loop never re-parses the
  // project per frame. Passed to renderDiagram by argument.
  let profileSpecRevision = -1;
  let activeProfile: PresentationProfile = resolveProfile(undefined, undefined);
  function activePresentationProfile(): PresentationProfile {
    if (profileSpecRevision === ui.specRevision) return activeProfile;
    profileSpecRevision = ui.specRevision;
    try {
      const project = archProjectFromYDoc(ydoc);
      const view = project.views.find((v) => v.id === ui.activeViewId);
      activeProfile = resolveProfile(project.presentationProfiles, view?.profileId);
    } catch {
      /* transient invalid state — keep the previous profile */
    }
    return activeProfile;
  }

  function loop(): void {
    // lw-chg-003 / AC-3 fallback: some engines change devicePixelRatio without
    // firing the matchMedia change (e.g. CDP device metrics override).
    if (window.devicePixelRatio !== lastSeenDpr) {
      lastSeenDpr = window.devicePixelRatio;
      resizeCanvas();
    }
    if (ui.dirty) {
      const vp = viewport();
      // lw-chg-020: record which nodes draw a pack icon (e2e hook on #canvas).
      const cEl = document.getElementById('canvas');
      if (cEl && packIconContext) {
        const hits = ui.spec.nodes
          .filter((n) => resolvePackIcon(n.properties, n.type, packIconContext!.packs) !== null)
          .map((n) => n.id);
        cEl.dataset.packIcons = hits.join(' ');
      } else if (cEl) {
        cEl.dataset.packIcons = '';
      }
      renderDiagram(c, canvasCssW, canvasCssH, ui.spec, vp, ui.selected, {
        packIcons: packIconContext ?? undefined,
        showGrid: ui.showGrid,
        showLegend: ui.showLegend,
        // lw-chg-032 P7.4: resolved presentation by argument (no theme singleton).
        theme: resolveLiveCanvasTheme(),
        profile: activePresentationProfile(),
        ghostUnderlay:
          collab.agent.previewOn && collab.agent.proposalSpec
            ? ui.draftFilter === 'changes'
              ? filterProposalToChanges(ui.spec, collab.agent.proposalSpec)
              : collab.agent.proposalSpec
            : ui.ghostUnderlay,
        positionGhosts: ui.positionGhosts.length ? ui.positionGhosts : null,
      });
      drawAlignmentGuides(vp);
      updateZoomLabel();
      if (ui.marqueeWorld) {
        const { x0, x1, y0, y1 } = ui.marqueeWorld;
        const mx0 = Math.min(x0, x1);
        const mx1 = Math.max(x0, x1);
        const my0 = Math.min(y0, y1);
        const my1 = Math.max(y0, y1);
        const a = worldToScreen(vp, mx0, my0);
        const b = worldToScreen(vp, mx1, my1);
        c.save();
        c.strokeStyle = resolveLiveCanvasTheme().selection;
        c.setLineDash([4, 4]);
        c.lineWidth = 1;
        c.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
        c.setLineDash([]);
        c.restore();
      }
      drawResizeHandles(c, vp);
      drawQuickAddGhost(c, vp);
      drawCidrHighlight(c, vp);
      updateSelectionToolbar(vp);
      drawConnectPreview();
      drawRouteEditChrome(c, vp);
      const hover =
        ui.hoverNode && ui.hoverNode !== selectionChromeNode()?.id
          ? ui.spec.nodes.find((x) => x.id === ui.hoverNode)
          : null;
      if (ui.mode === 'connect') {
        if (ui.connectSource) {
          const n = ui.spec.nodes.find((x) => x.id === ui.connectSource);
          if (n) drawHandleDots(c, n, vp);
        }
        if (hover) drawHandleDots(c, hover, vp);
      } else if (ui.portDrag && hover) {
        drawHandleDots(c, hover, vp);
      } else if (hover && isSemanticElementNode(hover) && canEditCanvas()) {
        drawHandleDots(c, hover, vp);
      }
      drawRemoteCursors();
      renderMinimap();
      updateGroupPromoteUi();
      renderInspectorPanel(collab);
      updateDraftBanner();
      ui.dirty = false;
    }
    requestAnimationFrame(loop);
  }
  loop();

  function drawResizeHandles(ctx: CanvasRenderingContext2D, vp: ReturnType<typeof viewport>): void {
    const n = selectionChromeNode();
    if (!n) return;
    const nw = n.width ?? NODE_WIDTH;
    const nh = n.height ?? NODE_HEIGHT;
    const origin = worldToScreen(vp, n.x, n.y);
    const w = nw * vp.scale;
    const h = nh * vp.scale;
    const handle = Math.max(5, 5 * vp.scale);
    ctx.save();
    ctx.strokeStyle = resolveLiveCanvasTheme().handle;
    ctx.lineWidth = Math.max(1.5, 1.5 * vp.scale);
    ctx.strokeRect(origin.x, origin.y, w, h);

    ctx.fillStyle = resolveLiveCanvasTheme().bgSurface;
    ctx.strokeStyle = resolveLiveCanvasTheme().handle;
    ctx.lineWidth = 1;
    for (const p of Object.values(resizeCornerCentersWorld(n))) {
      const s = worldToScreen(vp, p.x, p.y);
      ctx.beginPath();
      ctx.rect(s.x - handle, s.y - handle, handle * 2, handle * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (isSemanticElementNode(n) && canEditCanvas()) {
      drawHandleDots(ctx, n, vp);
      const add = quickAddCenterWorld(n);
      const as = worldToScreen(vp, add.x, add.y);
      const r = Math.max(9, 11 * vp.scale);
      ctx.beginPath();
      ctx.arc(as.x, as.y, r, 0, Math.PI * 2);
      ctx.fillStyle = resolveLiveCanvasTheme().handle;
      ctx.fill();
      ctx.strokeStyle = resolveLiveCanvasTheme().bgSurface;
      ctx.lineWidth = Math.max(1.5, 1.6 * vp.scale);
      ctx.beginPath();
      ctx.moveTo(as.x - r * 0.28, as.y - r * 0.22);
      ctx.lineTo(as.x + r * 0.32, as.y);
      ctx.lineTo(as.x - r * 0.28, as.y + r * 0.22);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawQuickAddGhost(ctx: CanvasRenderingContext2D, vp: ReturnType<typeof viewport>): void {
    if (!ui.quickAddHover) return;
    const n = selectionChromeNode();
    if (!n || !isSemanticElementNode(n) || !canEditCanvas()) return;
    const origin = quickAddNodeOriginWorld(n);
    const nw = n.width ?? NODE_WIDTH;
    const nh = n.height ?? NODE_HEIGHT;
    const a = worldToScreen(vp, n.x + nw, n.y + nh / 2);
    const b = worldToScreen(vp, origin.x, origin.y + nh / 2);
    const g = worldToScreen(vp, origin.x, origin.y);
    ctx.save();
    ctx.strokeStyle = resolveLiveCanvasTheme().handle;
    ctx.fillStyle = resolveLiveCanvasTheme().bgSubtle;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.fillRect(g.x, g.y, nw * vp.scale, nh * vp.scale);
    ctx.strokeRect(g.x, g.y, nw * vp.scale, nh * vp.scale);
    ctx.restore();
  }

  /**
   * C-05: live CIDR highlight. When the single selected element carries
   * `cloud.cidr`, stroke its frame plus the related grouping frames (parent
   * network / sibling subnets / child subnets). Overlaps use the danger
   * token, valid relations the selection token. The highlighted arch ids are
   * exposed on `canvas.dataset.cidrHighlight` for e2e; the CIDR string is
   * drawn above each highlighted frame.
   */
  function drawCidrHighlight(ctx: CanvasRenderingContext2D, vp: ReturnType<typeof viewport>): void {
    let highlight = null as ReturnType<typeof cidrHighlightFor>;
    if (ui.selected.size === 1) {
      const node = ui.spec.nodes.find((x) => x.id === [...ui.selected][0]);
      const archId = node?.archElementId;
      if (archId && parseSyntheticCompositeDiagramId(node!.id) === null) {
        highlight = cidrHighlightFor(archProjectFromYDoc(ydoc), archId);
      }
    }
    if (!highlight) {
      if (canvas.dataset.cidrHighlight) {
        delete canvas.dataset.cidrHighlight;
        delete canvas.dataset.cidrOverlap;
      }
      return;
    }
    const theme = resolveLiveCanvasTheme();
    canvas.dataset.cidrHighlight = highlight.targets.map((t) => t.elementId).join(' ');
    canvas.dataset.cidrOverlap = String(highlight.overlap);
    ctx.save();
    for (const t of highlight.targets) {
      const n = ui.spec.nodes.find((x) => x.archElementId === t.elementId);
      if (!n) continue;
      const nw = n.width ?? NODE_WIDTH;
      const nh = n.height ?? NODE_HEIGHT;
      const origin = worldToScreen(vp, n.x, n.y);
      const pad = 6;
      const color = t.overlap ? theme.danger : theme.selection;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.1;
      ctx.fillRect(origin.x - pad, origin.y - pad, nw * vp.scale + pad * 2, nh * vp.scale + pad * 2);
      ctx.globalAlpha = 1;
      ctx.lineWidth = Math.max(1.5, 1.5 * vp.scale);
      ctx.strokeRect(origin.x - pad, origin.y - pad, nw * vp.scale + pad * 2, nh * vp.scale + pad * 2);
      // CIDR caption above the frame so the highlight is judgeable.
      const cidr = ui.spec.nodes.find((x) => x.archElementId === t.elementId)
        ? (archProjectFromYDoc(ydoc).elements.find((e) => e.id === t.elementId)?.properties?.['cloud.cidr'] as string | undefined)
        : undefined;
      if (cidr) {
        ctx.font = '11px "IBM Plex Mono", monospace';
        ctx.fillStyle = color;
        ctx.fillText(cidr, origin.x - pad, origin.y - pad - 4);
      }
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* Minimap (minimapEl/minimapVp are declared above loop())            */
  /* ------------------------------------------------------------------ */

  function renderMinimap(): void {
    if (!minimapEl) return;
    if (!ui.showMinimap || ui.spec.nodes.length === 0) {
      minimapEl.classList.add('hidden');
      minimapVp = null;
      minimapRevision = ui.specRevision;
      return;
    }
    minimapEl.classList.remove('hidden');
    const mctx = minimapEl.getContext('2d');
    if (!mctx) return;
    // lw-chg-003: keep the minimap backing store at css * dpr (it is sized
    // once at mount, possibly while hidden).
    sizeCanvasForDisplay(minimapEl, mctx);
    const W = minimapEl.clientWidth || minimapEl.width;
    const H = minimapEl.clientHeight || minimapEl.height;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of ui.spec.nodes) {
      const nw = n.width ?? NODE_WIDTH;
      const nh = n.height ?? NODE_HEIGHT;
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + nw);
      maxY = Math.max(maxY, n.y + nh);
    }
    const pad = 40;
    const cw = maxX - minX + pad * 2;
    const ch = maxY - minY + pad * 2;
    const scale = Math.min(W / cw, H / ch);
    minimapVp = {
      offsetX: -(minX - pad) * scale + (W - cw * scale) / 2,
      offsetY: -(minY - pad) * scale + (H - ch * scale) / 2,
      scale,
    };
    renderDiagram(mctx, W, H, ui.spec, minimapVp, new Set(), {
      showGrid: false,
      lod: 'simple',
      theme: resolveLiveCanvasTheme(),
      profile: activePresentationProfile(),
    });
    // Viewport rectangle of the main canvas.
    const tl = screenToWorld(viewport(), 0, 0);
    const br = screenToWorld(viewport(), canvasCssW, canvasCssH);
    const a = worldToScreen(minimapVp, tl.x, tl.y);
    const b = worldToScreen(minimapVp, br.x, br.y);
    mctx.save();
    mctx.strokeStyle = resolveLiveCanvasTheme().selection;
    mctx.lineWidth = 1.5;
    mctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    mctx.restore();
    minimapRevision = ui.specRevision;
  }

  function minimapPanTo(ev: MouseEvent): void {
    if (!minimapEl || !minimapVp) return;
    const rect = minimapEl.getBoundingClientRect();
    const mx = ev.clientX - rect.left;
    const my = ev.clientY - rect.top;
    const w = screenToWorld(minimapVp, mx, my);
    ui.offsetX = canvasCssW / 2 - w.x * ui.scale;
    ui.offsetY = canvasCssH / 2 - w.y * ui.scale;
    ui.dirty = true;
  }

  let minimapDragging = false;
  minimapEl?.addEventListener('mousedown', (e) => {
    e.stopPropagation();
    minimapDragging = true;
    minimapPanTo(e);
  });
  window.addEventListener('mousemove', (e) => {
    if (minimapDragging) minimapPanTo(e);
  });
  window.addEventListener('mouseup', () => {
    minimapDragging = false;
  });

  /**
   * Switch the active view for THIS client only. Never writes `activeViewId`
   * to the shared Y.Doc — peers keep their own view and viewport.
   */
  function selectView(viewId: string): void {
    const known = ui.viewList.map((v) => v.id);
    if (!selectViewLocal(ui, viewId, known)) {
      collab.renderViewBar();
      return;
    }
    const room = getRoomName();
    const hash = `#model/${room}/${ui.activeViewId}`;
    if (location.hash !== hash) history.replaceState(null, '', hash);
    collab.renderViewBar();
    updateBadge();
    // Non-empty view: fit it into the viewport. Empty view: reset the viewport
    // instead of leaving the previous view's zoom on an empty canvas.
    let hasContent = true;
    try {
      const proj = archProjectFromYDoc(ydoc);
      const v = proj.views.find((x) => x.id === ui.activeViewId);
      hasContent = !!v && (v.viewNodes.length > 0 || v.viewEdges.length > 0);
    } catch {
      hasContent = true;
    }
    try {
      const payload = diagramRenderPayloadFromYDoc(ydoc, ui.activeViewId);
      // lw-chg-031: the local timeline lens follows the new active view.
      const override = collab.timeline.specOverride();
      ui.spec = override ? override.spec : payload.spec;
      ui.specRevision++;
      ui.ghostUnderlay = override ? null : payload.ghostUnderlay;
      ui.positionGhosts = override ? [] : payload.positionGhosts;
    } catch {
      /* transient invalid state — next doc update re-renders */
    }
    ui.dirty = true;
    updateBadge();
    if (hasContent) fitView();
    else {
      ui.scale = 1;
      ui.offsetX = 0;
      ui.offsetY = 0;
      ui.dirty = true;
    }
  }

  function fitView(): void {
    const arr = ui.spec.nodes;
    if (!arr.length) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of arr) {
      const nw = n.width ?? NODE_WIDTH;
      const nh = n.height ?? NODE_HEIGHT;
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + nw);
      maxY = Math.max(maxY, n.y + nh);
    }
    const p = 60;
    const cw = maxX - minX + p * 2;
    const ch = maxY - minY + p * 2;
    ui.scale = Math.min(Math.max(Math.min(canvasCssW / cw, canvasCssH / ch), 0.2), 3);
    ui.offsetX = (canvasCssW - (maxX + minX + p * 2) * ui.scale) / 2;
    ui.offsetY = (canvasCssH - (maxY + minY + p * 2) * ui.scale) / 2;
    ui.dirty = true;
  }

  /* ------------------------------------------------------------------ */
  /* Auto-layout (elkjs layered algorithm)                              */
  /* ------------------------------------------------------------------ */

  let layoutRunning = false;

  async function runAutoLayout(): Promise<void> {
    if (!requireWriteAccess() || layoutRunning) return;
    // GROUPING frames follow their members; lay out everything else.
    const nodes = ui.spec.nodes.filter((n) => n.type !== 'GROUPING');
    if (nodes.length === 0) return;
    const nodeIds = new Set(nodes.map((n) => n.id));
    layoutRunning = true;
    const btn = document.getElementById('btn-auto-layout') as HTMLButtonElement | null;
    if (btn) btn.disabled = true;
    try {
      const placed = await layoutBoxes(
        nodes.map((n) => ({
          id: n.id,
          width: n.width ?? NODE_WIDTH,
          height: n.height ?? NODE_HEIGHT,
        })),
        ui.spec.edges
          .filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target) && e.source !== e.target)
          .map((e) => ({ id: e.id, source: e.source, target: e.target })),
      );
      const moves = [...placed.entries()].map(([id, p]) => ({ id, x: p.x, y: p.y }));
      if (moves.length === 0) return;
      const activeTl = getActiveTimeLayerId(ydoc);
      if (activeTl === 'base') {
        // Single transaction → single undo step.
        yBatchPatchNodePositions(ydoc, moves, ui.activeViewId);
      } else {
        const syntheticMoves = moves.filter((m) => parseSyntheticCompositeDiagramId(m.id) !== null);
        if (syntheticMoves.length > 0) yBatchPatchNodePositions(ydoc, syntheticMoves, ui.activeViewId);
        for (const m of moves) {
          if (parseSyntheticCompositeDiagramId(m.id) !== null) continue;
          const n = ui.spec.nodes.find((x) => x.id === m.id);
          upsertViewNodePatchInTimeLayer(ydoc, activeTl, ui.activeViewId, n?.archElementId ?? m.id, {
            x: m.x,
            y: m.y,
          });
        }
      }
      ui.dirty = true;
      // Refit frame rects around their (moved) members after the batch settles.
      queueMicrotask(() => {
        try {
          const spec = renderViewFromYDoc(ydoc, ui.activeViewId);
          const proj = archProjectFromYDoc(ydoc);
          const v = proj.views.find((x) => x.id === ui.activeViewId);
          for (const cs of v?.compositeSymbols ?? []) {
            if ((cs.layoutMode ?? 'bundle') !== 'frame') continue;
            const rect = frameRectForGroupFromRenderView(spec, cs.memberElementIds, 24);
            if (rect) patchViewCompositeSymbol(ydoc, ui.activeViewId, cs.id, rect);
          }
        } catch {
          /* best-effort */
        }
        fitView();
      });
    } catch (err) {
      toastApi.error(humanizeError(err));
    } finally {
      layoutRunning = false;
      if (btn) btn.disabled = false;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Collab + room                                                      */
  /* ------------------------------------------------------------------ */

  document.getElementById('btn-join')?.addEventListener('click', () => {
    const room = getRoomName();
    void refreshWhoAmI(room);
    connectCollab(room);
  });

  {
    // On load, a #model/<room> hash wins over the input default so a reload
    // after an in-app model switch reconnects to the right room directly.
    const m = location.hash.startsWith('#model/') ? location.hash.slice('#model/'.length).split('/')[0] : null;
    const room = m ? decodeURIComponent(m) : getRoomName();
    const input = document.getElementById('room-input') as HTMLInputElement | null;
    if (input && m) input.value = room;
    void refreshWhoAmI(room);
    connectCollab(room);
    void loadPackIconContext().then((ctx) => {
      packIconContext = ctx;
      ui.dirty = true;
    });
    void refreshServerBaseline();
    void collab.refreshAgentEnabled();
  }

  /* ------------------------------------------------------------------ */
  /* Snap-to-grid + smart alignment guides                              */
  /* ------------------------------------------------------------------ */

  /**
   * Snap a proposed drag position for the primary dragged node: node
   * edges/centers align to other nodes (within ~6 screen px), otherwise the
   * position falls back to the dot grid. Returns guide lines to draw.
   */
  function snapDragPosition(
    px: number,
    py: number,
    dragNode: RenderNode,
    movingIds: ReadonlySet<string>,
  ): { x: number; y: number; guides: { v: number[]; h: number[] } | null } {
    return snapNodePosition(px, py, dragNode, ui.spec.nodes, movingIds, ui.scale);
  }

  /* ------------------------------------------------------------------ */
  /* Canvas mouse handlers                                              */
  /* ------------------------------------------------------------------ */

  canvas.addEventListener('mousedown', (e) => {
    const { sx, sy } = canvasPointerFromEvent(e);
    const w = screenToWorld(viewport(), sx, sy);

    if (e.button === 1 || (e.button === 0 && ui.spaceDown)) {
      ui.panning = true;
      ui.lastMx = sx;
      ui.lastMy = sy;
      canvas.style.cursor = 'grabbing';
      return;
    }
    if (e.button !== 0) return;

    const hitNode = hitTestNodeAtWorld(ui.spec, w.x, w.y);
    const chromeNode = selectionChromeNode();
    const scale = viewport().scale;

    if (hitNode?.type === 'GROUPING' && canEditCanvas()) {
      const syn = parseSyntheticCompositeDiagramId(hitNode.id);
      if (syn?.mode === 'frame' && hitTestFrameCollapseChevron(hitNode, w.x, w.y, scale)) {
        try {
          const proj = archProjectFromYDoc(ydoc);
          const cs = proj.views
            .find((v) => v.id === ui.activeViewId)
            ?.compositeSymbols?.find((c) => c.id === syn.compositeId);
          setCompositeCollapsed(ydoc, ui.activeViewId, syn.compositeId, !cs?.collapsed);
          ui.dirty = true;
        } catch (err) {
          toastApi.error(humanizeError(err));
        }
        return;
      }
    }

    if (
      ui.mode === 'select' &&
      chromeNode &&
      isSemanticElementNode(chromeNode) &&
      canEditCanvas() &&
      hitTestQuickAddAtWorld(chromeNode, w.x, w.y, scale)
    ) {
      ui.emptyPointerDown = null;
      ui.marqueeWorld = null;
      ui.quickAddArmed = true;
      ui.dirty = true;
      return;
    }

    // lw-chg-032 P6 (design B): waypoint handles are drawn for the selected
    // edge, so dragging one bends the route explicitly; the midpoint
    // plus-circles insert a waypoint only in Edit path mode.
    const routeChromeEdge = ui.routeEdit
      ? ui.spec.edges.find((ed) => ed.id === ui.routeEdit!.edgeId)
      : singleSelectedEdge();
    if (routeChromeEdge && canEditCanvas() && routeChromeEdge.routingMode === 'manual') {
      const re = routeChromeEdge;
      const ends = edgeEndpoints(re);
      if (re && ends) {
        const wpHit = hitTestWaypointIndex(re.waypoints ?? [], w.x, w.y, scale);
        if (wpHit !== null) {
          ui.emptyPointerDown = null;
          ui.marqueeWorld = null;
          if (!ui.routeEdit || ui.routeEdit.edgeId !== re.id) {
            ui.routeEdit = { edgeId: re.id, dragWaypoint: null };
          }
          ui.routeEdit.dragStartWaypoints = (re.waypoints ?? []).map((p) => ({
            x: p.x,
            y: p.y,
          }));
          ui.routeEdit.dragWaypoint = wpHit;
          ui.dirty = true;
          return;
        }
        if (ui.routeEdit?.edgeId === re.id) {
          const pts = fullRoutePoints(
            ends.src,
            ends.tgt,
            re.waypoints ?? [],
            re.sourceHandle,
            re.targetHandle,
          );
          const midHit = hitTestSegmentMidIndex(pts, w.x, w.y, scale);
          if (midHit !== null) {
            const mids = segmentMidpoints(pts);
            const inserted = insertWaypointAtSegment(re.waypoints ?? [], midHit, mids[midHit]!);
            persistEdgeRoute(re, {
              routingMode: 'manual',
              waypoints: inserted.waypoints,
              routeAnchors: currentRouteAnchors(ends.src, ends.tgt, re.sourceHandle, re.targetHandle),
            });
            ui.routeEdit.dragStartWaypoints = inserted.waypoints.map((p) => ({ x: p.x, y: p.y }));
            ui.routeEdit.dragWaypoint = inserted.index;
            ui.emptyPointerDown = null;
            ui.marqueeWorld = null;
            ui.dirty = true;
            return;
          }
        }
      }
      if (ui.routeEdit) {
        const hitSameEdge =
          re &&
          !hitNode &&
          hitTestEdgeAtWorld(ui.spec, viewport(), w.x, w.y)?.id === re.id;
        if (!hitSameEdge) exitRouteEdit();
      }
    }
    if (ui.routeEdit && !routeChromeEdge) exitRouteEdit();

    const handleNode =
      (chromeNode && isSemanticElementNode(chromeNode) ? chromeNode : null) ||
      (hitNode && isSemanticElementNode(hitNode) ? hitNode : null);
    const handleId =
      ui.mode === 'select' &&
      handleNode &&
      canEditCanvas() &&
      hitTestHandleAtWorld(handleNode, w.x, w.y, scale);
    if (handleId && handleNode) {
      const hp = handleWorldPoint(handleNode, handleId);
      const hs = worldToScreen(viewport(), hp.x, hp.y);
      const onDot = Math.hypot(sx - hs.x, sy - hs.y) <= 10;
      const edgeUnder = hitTestEdgeAtWorld(ui.spec, viewport(), w.x, w.y);
      if (onDot || !edgeUnder) {
        ui.emptyPointerDown = null;
        ui.marqueeWorld = null;
        ui.portDrag = true;
        ui.portDragHandle = handleId;
        ui.portDragStart = { sx, sy };
        ui.connectSource = handleNode.id;
        ui.connectSourceHandle = handleId;
        ui.connectPreview = { startNodeId: handleNode.id, endX: sx, endY: sy };
        ui.dirty = true;
        return;
      }
    }

    if (ui.mode === 'connect') {
      ui.emptyPointerDown = null;
      ui.marqueeWorld = null;
      if (hitNode && isSemanticElementNode(hitNode)) {
        const hid = hitTestHandleAtWorld(hitNode, w.x, w.y, scale);
        if (!ui.connectSource) {
          // lw-chg-032 P3 (design C.1): mousedown starts the connection; the
          // mouse up over another element completes it (drag and click-click).
          ui.connectSource = hitNode.id;
          ui.connectSourceHandle = hid;
          ui.connectPreview = { startNodeId: hitNode.id, endX: sx, endY: sy };
        }
        // Mousedown on another element while a source is pending: completion
        // happens on the mouse up over that element, not here.
      } else {
        // Mousedown on empty canvas cancels a pending connection.
        clearConnectState();
      }
      ui.dirty = true;
      return;
    }

    const hitEdgeEarly = !hitNode ? hitTestEdgeAtWorld(ui.spec, viewport(), w.x, w.y) : null;
    if (e.altKey && hitEdgeEarly && canEditCanvas()) {
      const ends = edgeEndpoints(hitEdgeEarly);
      if (ends) {
        const inserted = insertWaypointOnRoute(
          ends.src,
          ends.tgt,
          hitEdgeEarly.waypoints ?? [],
          w.x,
          w.y,
          hitEdgeEarly.sourceHandle,
          hitEdgeEarly.targetHandle,
        );
        persistEdgeRoute(hitEdgeEarly, {
          routingMode: 'manual',
          waypoints: inserted.waypoints,
          routeAnchors: currentRouteAnchors(
            ends.src,
            ends.tgt,
            hitEdgeEarly.sourceHandle,
            hitEdgeEarly.targetHandle,
          ),
        });
        ui.selected.clear();
        ui.selected.add(hitEdgeEarly.id);
        ui.routeEdit = {
          edgeId: hitEdgeEarly.id,
          dragWaypoint: inserted.index,
          dragStartWaypoints: inserted.waypoints.map((p) => ({ x: p.x, y: p.y })),
        };
        ui.emptyPointerDown = null;
        ui.marqueeWorld = null;
        ui.dirty = true;
        return;
      }
    }

    const resizeCorner =
      chromeNode &&
      ui.canWrite &&
      ui.mode === 'select' &&
      hitTestResizeCornerAtWorld(chromeNode, w.x, w.y, scale);
    const resizeTarget = resizeCorner ? chromeNode : null;
    const resizeSyn = resizeTarget ? parseSyntheticCompositeDiagramId(resizeTarget.id) : null;
    if (resizeCorner && resizeTarget && ((!resizeSyn && canEditCanvas()) || resizeSyn !== null)) {
      ui.emptyPointerDown = null;
      ui.marqueeWorld = null;
      if (!e.shiftKey) ui.selected.clear();
      ui.selected.add(resizeTarget.id);
      ui.resizing = true;
      ui.resizeNodeId = resizeTarget.id;
      ui.resizeStart = {
        x0: resizeTarget.x,
        y0: resizeTarget.y,
        w0: resizeTarget.width ?? NODE_WIDTH,
        h0: resizeTarget.height ?? NODE_HEIGHT,
        wx0: w.x,
        wy0: w.y,
        corner: resizeCorner,
      };
      ui.dirty = true;
      return;
    }

    if (hitNode) {
      ui.emptyPointerDown = null;
      ui.marqueeWorld = null;
      if (!ui.selected.has(hitNode.id)) {
        if (!e.shiftKey) ui.selected.clear();
        ui.selected.add(hitNode.id);
      }
      const syn = parseSyntheticCompositeDiagramId(hitNode.id);
      const allowDrag = ui.canWrite;
      if (allowDrag) {
        ui.dragging = true;
        ui.draggingNode = { ...hitNode };
        ui.dragOffsetX = w.x - hitNode.x;
        ui.dragOffsetY = w.y - hitNode.y;
        ui.dragFrameNodeId = hitNode.type === 'GROUPING' ? hitNode.id : null;
      } else {
        ui.dragFrameNodeId = null;
      }
      // Z-order for id-keyed Y.Map is creation order; do not delete+re-set same key (yjs#438 / _integrate).
    } else {
      ui.dragFrameNodeId = null;
      const hitEdge = hitTestEdgeAtWorld(ui.spec, viewport(), w.x, w.y);
      if (hitEdge) {
        ui.emptyPointerDown = null;
        ui.marqueeWorld = null;
        if (!e.shiftKey) ui.selected.clear();
        ui.selected.add(hitEdge.id);
        // lw-chg-032 P6 (AC-7): a drag on an edge only selects it; bending is
        // explicit through the waypoint handles of the selected edge.
      } else {
        ui.emptyPointerDown = { sx, sy, wx: w.x, wy: w.y, shift: e.shiftKey };
      }
    }
    ui.dirty = true;
  });

  canvas.addEventListener('mousemove', (e) => {
    const { sx, sy } = canvasPointerFromEvent(e);
    const w = screenToWorld(viewport(), sx, sy);

    if (conn.provider) {
      try {
        conn.provider.awareness.setLocalStateField('cursor', { x: w.x, y: w.y });
      } catch {
        /* disconnected / destroyed */
      }
    }

    if (ui.panning) {
      ui.offsetX += sx - ui.lastMx;
      ui.offsetY += sy - ui.lastMy;
      ui.lastMx = sx;
      ui.lastMy = sy;
      ui.dirty = true;
      return;
    }

    if (ui.marqueeWorld) {
      ui.marqueeWorld.x1 = w.x;
      ui.marqueeWorld.y1 = w.y;
      ui.dirty = true;
    } else if (
      ui.emptyPointerDown &&
      !ui.dragging &&
      !ui.resizing &&
      ui.mode === 'select' &&
      ui.routeEdit?.dragWaypoint == null
    ) {
      const d = Math.hypot(sx - ui.emptyPointerDown.sx, sy - ui.emptyPointerDown.sy);
      if (d > 12) {
        ui.marqueeWorld = {
          x0: ui.emptyPointerDown.wx,
          y0: ui.emptyPointerDown.wy,
          x1: w.x,
          y1: w.y,
        };
        ui.dirty = true;
      }
    }

    if (ui.resizing && ui.resizeNodeId && ui.resizeStart && ui.canWrite) {
      const n = ui.spec.nodes.find((x) => x.id === ui.resizeNodeId);
      if (!n) {
        ui.resizing = false;
        ui.resizeNodeId = null;
        ui.resizeStart = null;
        return;
      }
      const MIN_W = 96;
      const MIN_H = 48;
      const rs = ui.resizeStart;
      const dx = w.x - rs.wx0;
      const dy = w.y - rs.wy0;
      let newX = rs.x0;
      let newY = rs.y0;
      let newW = rs.w0;
      let newH = rs.h0;
      switch (rs.corner) {
        case 'se':
          newW = Math.max(MIN_W, rs.w0 + dx);
          newH = Math.max(MIN_H, rs.h0 + dy);
          break;
        case 'sw':
          newW = Math.max(MIN_W, rs.w0 - dx);
          newH = Math.max(MIN_H, rs.h0 + dy);
          newX = rs.x0 + rs.w0 - newW;
          break;
        case 'ne':
          newW = Math.max(MIN_W, rs.w0 + dx);
          newH = Math.max(MIN_H, rs.h0 - dy);
          newY = rs.y0 + rs.h0 - newH;
          break;
        case 'nw':
          newW = Math.max(MIN_W, rs.w0 - dx);
          newH = Math.max(MIN_H, rs.h0 - dy);
          newX = rs.x0 + rs.w0 - newW;
          newY = rs.y0 + rs.h0 - newH;
          break;
      }
      ui.guides = null;
      if (ui.snapEnabled && !e.altKey) {
        const snapped = snapNodeResize(
          { x: newX, y: newY, width: newW, height: newH },
          rs.corner,
          ui.spec.nodes,
          new Set([n.id]),
          ui.scale,
          { minW: MIN_W, minH: MIN_H },
        );
        newX = snapped.x;
        newY = snapped.y;
        newW = snapped.width;
        newH = snapped.height;
        ui.guides = snapped.guides;
      }
      const activeTl = getActiveTimeLayerId(ydoc);
      const parsedResize = parseSyntheticCompositeDiagramId(n.id);
      try {
        if (parsedResize && ui.canWrite) {
          patchViewCompositeSymbol(ydoc, ui.activeViewId, parsedResize.compositeId, {
            x: newX,
            y: newY,
            width: newW,
            height: newH,
          });
        } else if (canEditCanvas() && !parsedResize) {
          const elId = n.archElementId ?? n.id;
          if (activeTl !== 'base') {
            upsertViewNodePatchInTimeLayer(ydoc, activeTl, ui.activeViewId, elId, {
              x: newX,
              y: newY,
              width: newW,
              height: newH,
            });
          } else {
            yPatchViewNodeDimensions(ydoc, ui.activeViewId, elId, newW, newH, {
              x: newX,
              y: newY,
            });
          }
        } else {
          return;
        }
      } catch (err) {
        console.error('[collab] resize sync failed', err);
        return;
      }
      canvas.style.cursor =
        rs.corner === 'ne' || rs.corner === 'sw' ? 'nesw-resize' : 'nwse-resize';
      ui.dirty = true;
      return;
    }

    if (ui.dragging && ui.draggingNode) {
      if (!ui.canWrite) {
        ui.dragging = false;
        ui.draggingNode = null;
        ui.dragFrameNodeId = null;
        return;
      }
      const activeTl = getActiveTimeLayerId(ydoc);
      const toMove =
        ui.dragFrameNodeId && ui.draggingNode.id === ui.dragFrameNodeId
          ? ui.spec.nodes.filter((n) => n.id === ui.dragFrameNodeId)
          : ui.selected.has(ui.draggingNode.id)
            ? ui.spec.nodes.filter((n) => ui.selected.has(n.id))
            : [ui.spec.nodes.find((n) => n.id === ui.draggingNode!.id)!].filter(Boolean);
      let px = w.x - ui.dragOffsetX;
      let py = w.y - ui.dragOffsetY;
      ui.guides = null;
      if (ui.snapEnabled && !e.altKey) {
        const movingIds = new Set(toMove.map((n) => n.id));
        const snapped = snapDragPosition(px, py, ui.draggingNode, movingIds);
        px = snapped.x;
        py = snapped.y;
        ui.guides = snapped.guides;
      }
      const dx = px - ui.draggingNode.x;
      const dy = py - ui.draggingNode.y;
      const moves = toMove.map((node) => ({ id: node.id, x: node.x + dx, y: node.y + dy }));
      const syntheticMoves = moves.filter((m) => parseSyntheticCompositeDiagramId(m.id) !== null);
      const elementMoves = moves.filter((m) => parseSyntheticCompositeDiagramId(m.id) === null);
      try {
        if (syntheticMoves.length > 0) {
          if (activeTl === 'base') {
            yBatchPatchNodePositions(ydoc, syntheticMoves, ui.activeViewId);
          } else {
            for (const m of syntheticMoves) {
              const synParsed = parseSyntheticCompositeDiagramId(m.id);
              if (!synParsed || synParsed.viewId !== ui.activeViewId) continue;
              if (synParsed.mode === 'frame') {
                applyFrameCompositeMoveInTimeLayer(ydoc, ui.activeViewId, activeTl, synParsed, m.x, m.y);
              } else {
                yBatchPatchNodePositions(ydoc, [m], ui.activeViewId);
              }
            }
          }
        }
        if (activeTl === 'base' && elementMoves.length > 0) {
          yBatchPatchNodePositions(ydoc, elementMoves, ui.activeViewId);
        } else if (activeTl !== 'base' && elementMoves.length > 0) {
          for (const m of elementMoves) {
            const n = ui.spec.nodes.find((x) => x.id === m.id);
            const elId = n?.archElementId ?? m.id;
            upsertViewNodePatchInTimeLayer(ydoc, activeTl, ui.activeViewId, elId, { x: m.x, y: m.y });
          }
        }
      } catch (err) {
        console.error('[collab] drag sync failed', err);
        return;
      }
      ui.draggingNode.x += dx;
      ui.draggingNode.y += dy;
      ui.dirty = true;
      return;
    }

    if (ui.routeEdit && ui.routeEdit.dragWaypoint !== null && canEditCanvas()) {
      const edge = ui.spec.edges.find((ed) => ed.id === ui.routeEdit!.edgeId);
      const ends = edge ? edgeEndpoints(edge) : null;
      if (edge && ends) {
        const idx = ui.routeEdit.dragWaypoint;
        const others = (edge.waypoints ?? []).filter((_, i) => i !== idx);
        let nx = w.x;
        let ny = w.y;
        ui.guides = null;
        if (ui.snapEnabled && !e.altKey) {
          const snapped = snapWaypoint(nx, ny, ui.spec.nodes, others, ui.scale);
          nx = snapped.x;
          ny = snapped.y;
          ui.guides = snapped.guides;
        }
        const next = replaceWaypoint(edge.waypoints ?? [], idx, { x: nx, y: ny });
        persistEdgeRoute(edge, {
          routingMode: 'manual',
          waypoints: next,
          routeAnchors: currentRouteAnchors(ends.src, ends.tgt, edge.sourceHandle, edge.targetHandle),
        });
        canvas.style.cursor = 'grabbing';
        ui.dirty = true;
        return;
      }
    }

    if ((ui.mode === 'connect' || ui.portDrag) && ui.connectSource) {
      ui.connectPreview = { startNodeId: ui.connectSource, endX: sx, endY: sy };
      ui.dirty = true;
    }

    const hn = hitTestNodeAtWorld(ui.spec, w.x, w.y);
    const nextHoverNode =
      hn && isSemanticElementNode(hn) ? hn.id : null;
    if (nextHoverNode !== ui.hoverNode) {
      ui.hoverNode = nextHoverNode;
      ui.dirty = true;
    }
    {
      const hover = nextHoverNode
        ? ui.spec.nodes.find((x) => x.id === nextHoverNode)
        : null;
      const tip = hover?.subtitle?.trim() || hover?.title?.trim() || '';
      if (canvasEl instanceof HTMLCanvasElement && canvasEl.title !== tip) {
        canvasEl.title = tip;
      }
    }

    const chrome = selectionChromeNode();
    const sc = viewport().scale;
    const nextHover = !!(
      chrome &&
      isSemanticElementNode(chrome) &&
      canEditCanvas() &&
      hitTestQuickAddAtWorld(chrome, w.x, w.y, sc)
    );
    if (nextHover !== ui.quickAddHover) {
      ui.quickAddHover = nextHover;
      ui.dirty = true;
    }

    const handleOn =
      (chrome && isSemanticElementNode(chrome) && hitTestHandleAtWorld(chrome, w.x, w.y, sc)) ||
      (hn && isSemanticElementNode(hn) && hitTestHandleAtWorld(hn, w.x, w.y, sc));

    let routeCursor: string | null = null;
    if (ui.routeEdit && canEditCanvas()) {
      const re = ui.spec.edges.find((ed) => ed.id === ui.routeEdit!.edgeId);
      const ends = re ? edgeEndpoints(re) : null;
      if (re && ends) {
        if (hitTestWaypointIndex(re.waypoints ?? [], w.x, w.y, sc) !== null) {
          routeCursor = 'grab';
        } else {
          const pts = fullRoutePoints(
            ends.src,
            ends.tgt,
            re.waypoints ?? [],
            re.sourceHandle,
            re.targetHandle,
          );
          if (hitTestSegmentMidIndex(pts, w.x, w.y, sc) !== null) routeCursor = 'pointer';
        }
      }
    } else if (canEditCanvas() && !handleOn && !hn) {
      const he = hitTestEdgeAtWorld(ui.spec, viewport(), w.x, w.y);
      if (he) routeCursor = 'grab';
    }

    if (ui.spaceDown) {
      canvas.style.cursor = 'grab';
    } else if (ui.quickAddHover) {
      canvas.style.cursor = 'pointer';
    } else if (routeCursor) {
      canvas.style.cursor = routeCursor;
    } else if (canEditCanvas() && handleOn) {
      canvas.style.cursor = 'crosshair';
    } else if (chrome && ui.canWrite) {
      const corner = hitTestResizeCornerAtWorld(chrome, w.x, w.y, sc);
      if (corner) {
        canvas.style.cursor = corner === 'ne' || corner === 'sw' ? 'nesw-resize' : 'nwse-resize';
      } else {
        canvas.style.cursor = 'default';
      }
    } else {
      canvas.style.cursor = 'default';
    }
  });

  canvas.addEventListener('mouseup', (e) => {
    const hadNodeDrag = ui.dragging && ui.draggingNode !== null;
    const { sx, sy } = canvasPointerFromEvent(e);
    const wpt = screenToWorld(viewport(), sx, sy);
    if (ui.quickAddArmed) {
      const chrome = selectionChromeNode();
      if (
        chrome &&
        isSemanticElementNode(chrome) &&
        canEditCanvas() &&
        hitTestQuickAddAtWorld(chrome, wpt.x, wpt.y, viewport().scale)
      ) {
        createConnectedNode(chrome);
      }
      ui.quickAddArmed = false;
      ui.marqueeWorld = null;
      ui.emptyPointerDown = null;
      ui.guides = null;
      ui.dirty = true;
      return;
    }
    if (ui.portDrag && ui.connectSource) {
      const hit = hitTestNodeAtWorld(ui.spec, wpt.x, wpt.y);
      const start = ui.portDragStart;
      const moved = start ? Math.hypot(sx - start.sx, sy - start.sy) > 8 : true;
      if (hit && hit.id !== ui.connectSource && isSemanticElementNode(hit) && canEditCanvas() && moved) {
        const srcN = ui.spec.nodes.find((n) => n.id === ui.connectSource);
        const facing = srcN ? facingHandleIds(srcN, hit) : { sourceHandle: 'e', targetHandle: 'w' };
        const hid = hitTestHandleAtWorld(hit, wpt.x, wpt.y, viewport().scale);
        ui.pendingConnectSrc = ui.connectSource;
        ui.pendingConnectTgt = hit.id;
        ui.pendingConnectSrcHandle = ui.connectSourceHandle ?? ui.portDragHandle ?? facing.sourceHandle;
        ui.pendingConnectTgtHandle = hid ?? facing.targetHandle;
        popupOpeningEvent = e;
        collab.openConnectPopup(e.clientX, e.clientY);
      } else if (!moved && ui.connectSource) {
        if (!e.shiftKey) ui.selected.clear();
        ui.selected.add(ui.connectSource);
      }
      ui.portDrag = false;
      ui.portDragHandle = null;
      ui.portDragStart = null;
      if (!ui.pendingConnectSrc) {
        ui.connectSource = null;
        ui.connectSourceHandle = null;
        ui.connectPreview = null;
      }
      ui.marqueeWorld = null;
      ui.emptyPointerDown = null;
      ui.guides = null;
      ui.dirty = true;
      return;
    }
    // lw-chg-032 P3 (design C.1/C.3): in Connect mode the mouse up completes
    // the connection — over another element it creates the relation at once,
    // over empty canvas it cancels, over the source itself it stays pending
    // (click-click). Handling completion here also avoids the click-outside
    // race: the popup/editor opens after the document mousedown listener ran.
    if (ui.mode === 'connect' && ui.connectSource && !ui.portDrag) {
      const hit = hitTestNodeAtWorld(ui.spec, wpt.x, wpt.y);
      if (hit && hit.id !== ui.connectSource && isSemanticElementNode(hit) && canEditCanvas()) {
        const srcN = ui.spec.nodes.find((n) => n.id === ui.connectSource);
        const facing = srcN ? facingHandleIds(srcN, hit) : { sourceHandle: 'e', targetHandle: 'w' };
        const hid = hitTestHandleAtWorld(hit, wpt.x, wpt.y, viewport().scale);
        completeConnection(
          ui.connectSource,
          hit.id,
          ui.connectSourceHandle ?? facing.sourceHandle,
          hid ?? facing.targetHandle,
        );
      } else if (!hit) {
        // Released over empty canvas: cancel (AC-21).
        clearConnectState();
      }
      // Released over the source itself: keep the pending source (click-click).
      ui.dirty = true;
      return;
    }
    if (ui.routeEdit) {
      ui.routeEdit.dragWaypoint = null;
      ui.routeEdit.dragStartWaypoints = undefined;
    }
    if (ui.marqueeWorld) {
      const { x0, x1, y0, y1 } = ui.marqueeWorld;
      const ids = collectNodesInMarquee(ui.spec, x0, y0, x1, y1);
      if (ui.emptyPointerDown?.shift) {
        for (const id of ids) ui.selected.add(id);
      } else {
        ui.selected.clear();
        for (const id of ids) ui.selected.add(id);
      }
    } else if (ui.emptyPointerDown && !ui.dragging && !ui.resizing) {
      if (!ui.emptyPointerDown.shift) ui.selected.clear();
      exitRouteEdit();
    }
    ui.marqueeWorld = null;
    ui.emptyPointerDown = null;
    ui.guides = null;
    if (ui.panning) {
      ui.panning = false;
      canvas.style.cursor = 'default';
    }
    ui.dragging = false;
    ui.draggingNode = null;
    ui.dragFrameNodeId = null;
    ui.resizing = false;
    ui.resizeNodeId = null;
    ui.resizeStart = null;
    ui.portDrag = false;
    ui.portDragHandle = null;
    ui.portDragStart = null;
    ui.quickAddArmed = false;
    ui.dirty = true;
    if (hadNodeDrag && ui.canWrite) {
      queueMicrotask(() => {
        try {
          syncFrameCompositeMembershipFromRenderedSpec(
            ydoc,
            ui.activeViewId,
            renderViewFromYDoc(ydoc, ui.activeViewId),
          );
        } catch (err) {
          console.error('[collab] frame membership sync', err);
        }
      });
    }
  });

  canvas.addEventListener('mouseleave', () => {
    if (ui.quickAddHover) {
      ui.quickAddHover = false;
      ui.dirty = true;
    }
  });

  canvas.addEventListener('click', (e) => {
    if (e.button !== 0) return;
    if (ui.mode !== 'select') return;
    if (ui.panning || ui.resizing || ui.portDrag || ui.dragging) return;
    const { sx, sy } = canvasPointerFromEvent(e);
    const w = screenToWorld(viewport(), sx, sy);
    const scale = viewport().scale;
    const chrome = selectionChromeNode();
    if (
      chrome &&
      isSemanticElementNode(chrome) &&
      canEditCanvas() &&
      hitTestQuickAddAtWorld(chrome, w.x, w.y, scale)
    ) {
      createConnectedNode(chrome);
      return;
    }
    const hitNode = hitTestNodeAtWorld(ui.spec, w.x, w.y);
    if (hitNode) {
      if (!ui.selected.has(hitNode.id) || ui.selected.size !== 1) {
        if (!e.shiftKey) ui.selected.clear();
        ui.selected.add(hitNode.id);
      }
      ui.dirty = true;
    }
  });

  function hideContextMenu(): void {
    const el = document.getElementById('context-menu');
    // L-11: the global [hidden]{display:none!important} rule wins over inline
    // display, so the attribute must be toggled too.
    if (el) {
      el.hidden = true;
      el.style.display = 'none';
    }
    ui.contextMenu = null;
  }

  function showContextMenu(screenX: number, screenY: number, kind: 'node' | 'edge', id: string): void {
    const menu = document.getElementById('context-menu');
    if (!menu) return;
    ui.contextMenu = { screenX, screenY, kind, id };
    const edBtn = menu.querySelector('[data-action="edit"]') as HTMLButtonElement | null;
    if (edBtn) edBtn.hidden = false;
    // lw-chg-032 P6 (design B): the same reset actions as the edge toolbar,
    // in the edge context menu.
    for (const action of ['straighten', 'elbow', 'edit-path']) {
      const btn = menu.querySelector(`[data-action="${action}"]`) as HTMLButtonElement | null;
      if (btn) {
        btn.hidden = kind !== 'edge';
        btn.disabled = !canEditCanvas();
      }
    }
    const ctxNode = kind === 'node' ? ui.spec.nodes.find((x) => x.id === id) : undefined;
    const ctxSyn = ctxNode ? parseSyntheticCompositeDiagramId(ctxNode.id) : null;
    const dupBtn = menu.querySelector('[data-action="duplicate"]') as HTMLButtonElement | null;
    if (dupBtn) {
      dupBtn.hidden = kind !== 'node' || !ctxNode || ctxNode.type === 'GROUPING' || ctxSyn !== null;
      dupBtn.disabled = !canEditCanvas();
    }
    const fitBtn = menu.querySelector('[data-action="fit-frame"]') as HTMLButtonElement | null;
    if (fitBtn) fitBtn.hidden = ctxSyn?.mode !== 'frame';
    const collapseBtn = menu.querySelector('[data-action="collapse-frame"]') as HTMLButtonElement | null;
    if (collapseBtn) {
      collapseBtn.hidden = ctxSyn?.mode !== 'frame' || ctxNode?.collapsed === true;
    }
    const expandBtn = menu.querySelector('[data-action="expand-frame"]') as HTMLButtonElement | null;
    if (expandBtn) {
      expandBtn.hidden = ctxSyn?.mode !== 'frame' || ctxNode?.collapsed !== true;
    }
    const rm = menu.querySelector('[data-action="remove-group"]') as HTMLButtonElement | null;
    if (rm) {
      let inFrame = false;
      if (kind === 'node') {
        const n = ui.spec.nodes.find((x) => x.id === id);
        const sem = n?.archElementId;
        if (sem) {
          try {
            const proj = archProjectFromYDoc(ydoc);
            const v = proj.views.find((x) => x.id === ui.activeViewId);
            inFrame = !!v?.compositeSymbols?.some(
              (cs) =>
                (cs.layoutMode ?? 'bundle') === 'frame' && cs.memberElementIds.includes(sem),
            );
          } catch {
            inFrame = false;
          }
        }
      }
      rm.hidden = kind !== 'node' || !inFrame;
    }
    menu.hidden = false;
    menu.style.display = 'block';
    // L-11: clamp the menu into the window (it is positioned at the click point).
    menu.style.left = `${screenX}px`;
    menu.style.top = `${screenY}px`;
    const r = menu.getBoundingClientRect();
    if (r.right > window.innerWidth) menu.style.left = `${Math.max(4, screenX - (r.right - window.innerWidth) - 8)}px`;
    if (r.bottom > window.innerHeight) menu.style.top = `${Math.max(4, screenY - (r.bottom - window.innerHeight) - 8)}px`;
  }

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!ui.canWrite) return;
    hideContextMenu();
    const { sx, sy } = canvasPointerFromEvent(e);
    const w = screenToWorld(viewport(), sx, sy);
    // lw-chg-032 P6: waypoint handles belong to the selected edge, so the
    // right-click removal works on it too, not only in Edit path mode.
    const ctxChromeEdge = ui.routeEdit
      ? ui.spec.edges.find((ed) => ed.id === ui.routeEdit!.edgeId)
      : singleSelectedEdge();
    if (ctxChromeEdge && ctxChromeEdge.routingMode === 'manual' && canEditCanvas()) {
      const re = ctxChromeEdge;
      const wpHit = hitTestWaypointIndex(re.waypoints ?? [], w.x, w.y, viewport().scale);
      if (wpHit !== null) {
        const ends = edgeEndpoints(re);
        persistEdgeRoute(re, {
          routingMode: 'manual',
          waypoints: removeWaypoint(re.waypoints ?? [], wpHit),
          routeAnchors: ends
            ? currentRouteAnchors(ends.src, ends.tgt, re.sourceHandle, re.targetHandle)
            : undefined,
        });
        ui.dirty = true;
        return;
      }
    }
    const hitNode = hitTestNodeAtWorld(ui.spec, w.x, w.y);
    if (hitNode) {
      if (!e.shiftKey) ui.selected.clear();
      ui.selected.add(hitNode.id);
      showContextMenu(e.clientX, e.clientY, 'node', hitNode.id);
      ui.dirty = true;
      return;
    }
    const hitEdge = hitTestEdgeAtWorld(ui.spec, viewport(), w.x, w.y);
    if (hitEdge) {
      if (!e.shiftKey) ui.selected.clear();
      ui.selected.add(hitEdge.id);
      showContextMenu(e.clientX, e.clientY, 'edge', hitEdge.id);
      ui.dirty = true;
    }
  });

  document.getElementById('context-menu')?.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement).closest('button[data-action]');
    if (!btn || !ui.contextMenu) return;
    const action = btn.getAttribute('data-action');
    const { kind, id, screenX, screenY } = ui.contextMenu;
    hideContextMenu();
    if (action === 'edit' && kind === 'node') {
      const n = ui.spec.nodes.find((x) => x.id === id);
      if (n) {
        ui.editingNodeId = id;
        collab.openEditPopup(n, screenX, screenY);
      }
      return;
    }
    if (action === 'edit' && kind === 'edge') {
      const ed = ui.spec.edges.find((x) => x.id === id);
      if (ed) collab.openEdgePopup(ed, screenX, screenY);
      return;
    }
    if (action === 'duplicate' && kind === 'node') {
      if (!ui.selected.has(id)) {
        ui.selected.clear();
        ui.selected.add(id);
      }
      collab.duplicateSelection();
      return;
    }
    if (action === 'fit-frame' && kind === 'node') {
      const n = ui.spec.nodes.find((x) => x.id === id);
      const syn = n ? parseSyntheticCompositeDiagramId(n.id) : null;
      if (!n || syn?.mode !== 'frame') return;
      try {
        const proj = archProjectFromYDoc(ydoc);
        const v = proj.views.find((x) => x.id === ui.activeViewId);
        const cs = v?.compositeSymbols?.find((x) => x.id === syn.compositeId);
        if (!cs) return;
        const rect = frameRectForGroupFromRenderView(ui.spec, cs.memberElementIds, 24);
        if (!rect) return;
        patchViewCompositeSymbol(ydoc, ui.activeViewId, syn.compositeId, rect);
        ui.dirty = true;
      } catch (err) {
        toastApi.error(humanizeError(err));
      }
      return;
    }
    if ((action === 'collapse-frame' || action === 'expand-frame') && kind === 'node') {
      const syn = parseSyntheticCompositeDiagramId(id);
      if (syn?.mode !== 'frame') return;
      try {
        setCompositeCollapsed(ydoc, ui.activeViewId, syn.compositeId, action === 'collapse-frame');
        ui.dirty = true;
      } catch (err) {
        toastApi.error(humanizeError(err));
      }
      return;
    }
    if (action === 'remove-group' && kind === 'node') {
      const n = ui.spec.nodes.find((x) => x.id === id);
      const sem = n?.archElementId;
      if (!sem || !isDiagramBaseLayer()) return;
      try {
        removeElementFromAllFrameComposites(ydoc, ui.activeViewId, sem);
        ui.dirty = true;
      } catch (err) {
        toastApi.error(humanizeError(err));
      }
      return;
    }
    if (action === 'delete' && kind === 'node') {
      const syn = parseSyntheticCompositeDiagramId(id);
      if (syn) {
        try {
          deleteViewCompositeSymbol(ydoc, ui.activeViewId, syn.compositeId);
          ui.selected.delete(id);
          ui.dirty = true;
        } catch (err) {
          toastApi.error(humanizeError(err));
        }
        return;
      }
      if (!canEditCanvas()) return;
      const n = ui.spec.nodes.find((x) => x.id === id);
      const sem = n?.archElementId ?? id;
      const activeTl = getActiveTimeLayerId(ydoc);
      const project = archProjectFromYDoc(ydoc);
      const inBaseline = project.elements.some((e) => e.id === sem);
      try {
        if (!inBaseline) {
          removeSliceOnlyElementFromTimeLayer(ydoc, activeTl, sem);
        } else if (n?.timeLayerVisual === 'emphasis' || n?.timeLayerVisual === 'deprecated') {
          revertBaselineElementOverridesInTimeLayer(ydoc, activeTl, sem);
        } else {
          appendElementDeprecateInTimeLayer(ydoc, activeTl, sem);
        }
        ui.selected.delete(id);
        ui.dirty = true;
      } catch (err) {
        toastApi.error(humanizeError(err));
      }
      return;
    }
    if (action === 'delete' && kind === 'edge') {
      collab.deleteEdgeById(id);
      return;
    }
    // lw-chg-032 P6 (design B): edge context menu reset actions.
    if (kind === 'edge' && (action === 'straighten' || action === 'elbow' || action === 'edit-path')) {
      const ed = ui.spec.edges.find((x) => x.id === id);
      if (!ed || !canEditCanvas()) return;
      ui.selected.clear();
      ui.selected.add(ed.id);
      if (action === 'straighten') resetEdgeRoute(ed, 'straight');
      else if (action === 'elbow') resetEdgeRoute(ed, 'orthogonal');
      else enterRouteEdit(ed);
      ui.dirty = true;
      return;
    }
  });

  document.addEventListener('mousedown', (e) => {
    const menu = document.getElementById('context-menu');
    if (menu && menu.style.display === 'block' && e.target instanceof Node && !menu.contains(e.target)) {
      hideContextMenu();
    }
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const { sx: mx, sy: my } = canvasPointerFromEvent(e);
      // lw-chg-003: wheel zoom moves between discrete steps and snaps to 100%.
      const ns = nextZoomStep(ui.scale, e.deltaY > 0 ? -1 : 1);
      const wb = screenToWorld(viewport(), mx, my);
      ui.offsetX = mx - wb.x * ns;
      ui.offsetY = my - wb.y * ns;
      ui.scale = ns;
      ui.dirty = true;
    },
    { passive: false },
  );

  canvas.addEventListener('dblclick', (e) => {
    // lw-chg-032 P3 (design C.3): popups opened by this gesture are attributed
    // to this event so the click-outside listener cannot close them.
    popupOpeningEvent = e;
    const { sx, sy } = canvasPointerFromEvent(e);
    const w = screenToWorld(viewport(), sx, sy);
    // lw-chg-032 P6 (AC-9): a double click on a waypoint of the selected edge
    // removes it, in one undo step.
    if (canEditCanvas()) {
      const chromeEdge = ui.routeEdit
        ? ui.spec.edges.find((ed) => ed.id === ui.routeEdit!.edgeId)
        : singleSelectedEdge();
      if (chromeEdge && chromeEdge.routingMode === 'manual') {
        const wpHit = hitTestWaypointIndex(
          chromeEdge.waypoints ?? [],
          w.x,
          w.y,
          viewport().scale,
        );
        if (wpHit !== null) {
          const ends = edgeEndpoints(chromeEdge);
          persistEdgeRoute(chromeEdge, {
            routingMode: 'manual',
            waypoints: removeWaypoint(chromeEdge.waypoints ?? [], wpHit),
            routeAnchors: ends
              ? currentRouteAnchors(
                  ends.src,
                  ends.tgt,
                  chromeEdge.sourceHandle,
                  chromeEdge.targetHandle,
                )
              : undefined,
          });
          ui.dirty = true;
          return;
        }
      }
    }
    if (ui.canWrite) {
      const hn = hitTestNodeAtWorld(ui.spec, w.x, w.y);
      if (hn) {
        ui.editingNodeId = hn.id;
        collab.openEditPopup(hn, e.clientX, e.clientY);
        return;
      }
    }
    // lw-chg-032 P5 (design D): a double click on a drawn label opens the inline
    // editor; a read-only relation opens the read-only dialog with the reason
    // (AC-31). A double click on the line away from the label still opens the
    // modal edge popup (AC-33).
    const labelEdge = hitTestEdgeLabelAtWorld(ui.spec, viewport(), w.x, w.y, edgeLabelMeasure());
    if (labelEdge) {
      collab.openEdgeLabelEditorOrDialog(labelEdge, e.clientX, e.clientY);
      return;
    }
    if (!ui.canWrite) return;
    const he = hitTestEdgeAtWorld(ui.spec, viewport(), w.x, w.y);
    if (he) collab.openEdgePopup(he, e.clientX, e.clientY);
  });

  /** Close edit/connect/edge popups and any transient UI (A5). */
  function closeAllPopups(): void {
    ui.selected.clear();
    // lw-chg-032 P3: Escape cancels a pending connection in all cases and
    // clears connectSource, connectPreview and the pending fields.
    clearConnectState();
    ui.marqueeWorld = null;
    ui.emptyPointerDown = null;
    exitRouteEdit();
    hideContextMenu();
    collab.closeEdgePopup();
    collab.closeEdgeLabelEditor();
    document.getElementById('edit-popup')!.style.display = 'none';
    document.getElementById('connect-popup')!.style.display = 'none';
    ui.editingCompositeContext = null;
    ui.editingNodeId = null;
    closeExportMenu();
    closeShortcutsHelp();
  }

  // A5: click outside an open popup closes it. B-02: a dirty edit/edge form
  // first asks via confirmDialog; confirming closes without applying.
  document.addEventListener('mousedown', (e) => {
    // While a confirm dialog is open its buttons are outside the popup;
    // don't let that re-trigger the dirty-close dialog.
    if (document.getElementById('confirm-modal')?.classList.contains('open')) return;
    // lw-chg-032 P3 (design C.3): ignore the event that opened a popup, so a
    // popup opened by a canvas handler is not closed by the same gesture.
    if (e === popupOpeningEvent) return;
    for (const id of ['edit-popup', 'connect-popup', 'edge-popup'] as const) {
      const el = document.getElementById(id);
      if (el && getComputedStyle(el).display !== 'none' && !el.contains(e.target as Node)) {
        if (id === 'edit-popup' || id === 'edge-popup') {
          requestClosePopup(collab, id);
        } else {
          el.style.display = 'none';
        }
      }
    }
  });

  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    // A5: while an inspector popup is open, Escape closes it (even with focus
    // inside a popup field) and all other canvas shortcuts are blocked.
    const popupOpen = (id: string): boolean => {
      const el = document.getElementById(id);
      return !!el && getComputedStyle(el).display !== 'none';
    };
    if (popupOpen('edit-popup') || popupOpen('connect-popup') || popupOpen('edge-popup')) {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        // B-02: a dirty edit/edge form asks before discarding changes.
        const dirtyEdit = popupOpen('edit-popup') && isPopupDirty('edit-popup');
        const dirtyEdge = popupOpen('edge-popup') && isPopupDirty('edge-popup');
        const finishClose = (): void => {
          closeAllPopups();
          (document.activeElement as HTMLElement | null)?.blur();
          (document.getElementById('canvas') as HTMLElement | null)?.focus();
        };
        if (dirtyEdit || dirtyEdge) {
          void confirmDialog({
            titleKey: 'popup.dirty.title',
            bodyKey: 'popup.dirty.body',
            confirmKey: 'popup.dirty.discard',
            cancelKey: 'dialog.cancel',
            danger: true,
          }).then((ok) => {
            if (ok) finishClose();
          });
        } else {
          finishClose();
        }
        return;
      }
      if (!inField) return; // block canvas keys while a popup is open
    }
    if (inField) return;
    // Keyboard access (ui-checklist, lw-chg-032 AC-10): a focused button keeps
    // its native Enter/Space activation instead of the global canvas shortcuts.
    const onButton = !!(e.target as HTMLElement | null)?.closest?.('button');
    // lw-chg-032 P6 (AC-8): Escape during a waypoint drag returns the
    // waypoint to where the drag started.
    if (e.code === 'Escape' && ui.routeEdit?.dragWaypoint != null) {
      const re = ui.spec.edges.find((ed) => ed.id === ui.routeEdit!.edgeId);
      const start = ui.routeEdit.dragStartWaypoints;
      if (re && start) {
        e.preventDefault();
        e.stopPropagation();
        const ends = edgeEndpoints(re);
        persistEdgeRoute(re, {
          routingMode: 'manual',
          waypoints: start.map((p) => ({ x: p.x, y: p.y })),
          routeAnchors: ends
            ? currentRouteAnchors(ends.src, ends.tgt, re.sourceHandle, re.targetHandle)
            : undefined,
        });
        ui.routeEdit.dragWaypoint = null;
        ui.routeEdit.dragStartWaypoints = undefined;
        ui.guides = null;
        ui.dirty = true;
        return;
      }
    }
    // A8: Escape cancels / Enter applies an open color palette even when focus
    // is not inside the custom color input.
    const colorPal = document.getElementById('sel-color-palette');
    if (colorPal && !colorPal.hidden && (e.code === 'Escape' || e.code === 'Enter')) {
      e.preventDefault();
      const custom = document.getElementById('sel-color-custom') as HTMLInputElement | null;
      if (e.code === 'Enter' && custom) applySelectionColor(custom.value);
      else cancelSelectionColor();
      return;
    }
    // lw-chg-032 P5 (AC-34): Enter on a single selected edge opens the inline
    // label editor (or the read-only dialog with the reason). A focused button
    // keeps its native Enter activation (AC-10).
    if (!onButton && (e.code === 'Enter' || e.code === 'NumpadEnter') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const edge = singleSelectedEdge();
      if (edge) {
        e.preventDefault();
        collab.openEdgeLabelEditorOrDialog(edge);
        return;
      }
    }
  /** Delete current selection (all node/edge cases) — Delete/Backspace action. */
  function deleteSelection(): void {
    if (!ui.canWrite) return;
    if (ui.selected.size === 0) return;
    const selIds = [...ui.selected];
    /** View composites (`groupframe:` / `composite:`) are not ArchElements — never emit time-layer deprecate for them. */
    const syntheticSelectionOnly =
      selIds.length > 0 && selIds.every((id) => parseSyntheticCompositeDiagramId(id) !== null);
    if (!canEditCanvas() && !syntheticSelectionOnly) return;
    const nodeIds = new Set(ui.spec.nodes.map((n) => n.id));
    const edgeIds = new Set(ui.spec.edges.map((ed) => ed.id));
    const project = archProjectFromYDoc(ydoc);
    const activeTl = getActiveTimeLayerId(ydoc);
    for (const id of ui.selected) {
      if (nodeIds.has(id)) {
        const syn = parseSyntheticCompositeDiagramId(id);
        if (syn) {
          try {
            deleteViewCompositeSymbol(ydoc, ui.activeViewId, syn.compositeId);
          } catch (err) {
            console.error('[collab] delete view composite', err);
          }
          continue;
        }
        const n = ui.spec.nodes.find((x) => x.id === id);
        const semId = n?.archElementId ?? id;
        const inBaseline = project.elements.some((e) => e.id === semId);
        try {
          if (activeTl === 'base') {
            yDeleteNode(ydoc, semId);
          } else if (!inBaseline) {
            removeSliceOnlyElementFromTimeLayer(ydoc, activeTl, semId);
          } else if (n?.timeLayerVisual === 'emphasis' || n?.timeLayerVisual === 'deprecated') {
            revertBaselineElementOverridesInTimeLayer(ydoc, activeTl, semId);
          } else {
            appendElementDeprecateInTimeLayer(ydoc, activeTl, semId);
          }
        } catch (err) {
          console.error('[collab] delete node', err);
        }
      } else if (edgeIds.has(id)) {
        const ed = ui.spec.edges.find((x) => x.id === id);
        const relId = ed?.archRelationId ?? id;
        try {
          if (activeTl === 'base') {
            yDeleteEdge(ydoc, relId);
          } else if (isSliceOnlyRelation(ydoc, activeTl, relId)) {
            removeSliceOnlyRelationFromTimeLayer(ydoc, activeTl, relId);
          } else if (relationsMap(ydoc).has(relId)) {
            appendRelationDeprecateInTimeLayer(ydoc, activeTl, relId);
          } else {
            yDeleteViewEdgesAcrossViews(ydoc, relId);
          }
        } catch (err) {
          console.error('[collab] delete edge', err);
        }
      }
    }
    ui.selected.clear();
    ui.editingCompositeContext = null;
    ui.editingNodeId = null;
    ui.dragFrameNodeId = null;
    const editPop = document.getElementById('edit-popup');
    if (editPop) editPop.style.display = 'none';
  }

  /** L-04: Ctrl+A selects every node and edge of the active view. */
  function selectAllInActiveView(): void {
    ui.selected = new Set([
      ...ui.spec.nodes.map((n) => n.id),
      ...ui.spec.edges.map((ed) => ed.id),
    ]);
  }

    // L-04: single source of truth — matchShortcut decides, we dispatch by action id.
    // A focused button keeps its native Enter/Space activation (AC-10).
    if (onButton && (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter')) return;
    const action = matchShortcut(e);
    if (!action) return;
    // lw-chg-002: keyboard write actions are unavailable in read-only mode and say why.
    const WRITE_SHORTCUTS = new Set(['undo', 'redo', 'paste', 'duplicate', 'group', 'ungroup', 'save', 'delete', 'add-node', 'tool-connect']);
    if (WRITE_SHORTCUTS.has(action) && !ui.canWrite) {
      e.preventDefault();
      requireWriteAccess();
      return;
    }
    switch (action) {
      case 'command-palette': e.preventDefault(); palette.toggle(); return;
      case 'undo': e.preventDefault(); runUndo(); return;
      case 'redo': e.preventDefault(); runRedo(); return;
      case 'copy': if (collab.copySelection()) e.preventDefault(); return;
      case 'paste': if (collab.clipboard) { e.preventDefault(); collab.pasteClipboard(); } return;
      case 'duplicate': e.preventDefault(); collab.duplicateSelection(); return;
      case 'group': e.preventDefault(); createGroupFromSelection(); return;
      case 'ungroup': e.preventDefault(); ungroupSelectedFrames(); return;
      case 'save': e.preventDefault(); document.getElementById('btn-save')?.click(); return;
      case 'export-menu': e.preventDefault(); toggleExportMenu(); return;
      case 'select-all': e.preventDefault(); selectAllInActiveView(); return;
      case 'toggle-sidebar': e.preventDefault(); window.dispatchEvent(new Event('lw:toggle-sidebar')); return;
      case 'delete': deleteSelection(); return;
      case 'tool-select': document.getElementById('btn-select')?.click(); return;
      case 'tool-connect': document.getElementById('btn-connect')?.click(); return;
      case 'add-node': document.getElementById('btn-add-node')?.click(); return;
      case 'toggle-grid': document.getElementById('btn-grid')?.click(); return;
      case 'toggle-minimap': document.getElementById('btn-minimap')?.click(); return;
      // lw-chg-031: playback is a read action; it works in read-only sessions.
      case 'timeline-play': e.preventDefault(); collab.timeline.play(); return;
      case 'timeline-back': e.preventDefault(); collab.timeline.back(); return;
      case 'timeline-forward': e.preventDefault(); collab.timeline.forward(); return;
      case 'library': document.getElementById('btn-library')?.click(); return;
      case 'agent': document.getElementById('btn-agent')?.click(); return;
      case 'fit': fitView(); return;
      case 'zoom-in': document.getElementById('btn-zoom-in')?.click(); return;
      case 'zoom-out': document.getElementById('btn-zoom-out')?.click(); return;
      case 'zoom-reset': document.getElementById('zoom-label')?.click(); return;
      case 'pan': e.preventDefault(); ui.spaceDown = true; canvas.style.cursor = 'grab'; return;
      case 'bypass-snap': return; // alt state is tracked on keydown/keyup below
      case 'help': e.preventDefault(); openShortcutsHelp(); return;
      case 'escape': closeAllPopups(); collab.timeline.exit(); ui.dirty = true; return;
    }
  });

  document.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      ui.spaceDown = false;
      canvas.style.cursor = 'default';
    }
  });

  /* ------------------------------------------------------------------ */
  /* Toolbar buttons                                                    */
  /* ------------------------------------------------------------------ */

  document.getElementById('btn-undo')?.addEventListener('click', runUndo);
  document.getElementById('btn-redo')?.addEventListener('click', runRedo);

  function setZoomAt(nextScale: number, cx: number, cy: number): void {
    const clamped = Math.min(Math.max(nextScale, 0.2), 3);
    const wb = screenToWorld(viewport(), cx, cy);
    ui.offsetX = cx - wb.x * clamped;
    ui.offsetY = cy - wb.y * clamped;
    ui.scale = clamped;
    ui.dirty = true;
  }

  document.getElementById('btn-zoom-in')?.addEventListener('click', () => {
    setZoomAt(nextZoomStep(ui.scale, 1), canvasCssW / 2, canvasCssH / 2);
  });
  document.getElementById('btn-zoom-out')?.addEventListener('click', () => {
    setZoomAt(nextZoomStep(ui.scale, -1), canvasCssW / 2, canvasCssH / 2);
  });
  document.getElementById('zoom-label')?.addEventListener('click', () => {
    setZoomAt(1, canvasCssW / 2, canvasCssH / 2);
  });

  document.getElementById('btn-grid')?.addEventListener('click', () => {
    ui.showGrid = !ui.showGrid;
    document.getElementById('btn-grid')?.classList.toggle('active', ui.showGrid);
    ui.dirty = true;
  });

  document.getElementById('btn-snap')?.addEventListener('click', () => {
    ui.snapEnabled = !ui.snapEnabled;
    document.getElementById('btn-snap')?.classList.toggle('active', ui.snapEnabled);
  });

  document.getElementById('btn-routing-elbow')?.addEventListener('click', () => {
    setViewEdgeRouting(ydoc, ui.activeViewId, 'orthogonal');
    collab.updateRoutingButton();
  });
  document.getElementById('btn-routing-straight')?.addEventListener('click', () => {
    setViewEdgeRouting(ydoc, ui.activeViewId, 'straight');
    collab.updateRoutingButton();
  });

  document.getElementById('btn-legend')?.addEventListener('click', () => {
    ui.showLegend = !ui.showLegend;
    document.getElementById('btn-legend')?.classList.toggle('active', ui.showLegend);
    ui.dirty = true;
  });

  document.getElementById('btn-minimap')?.addEventListener('click', () => {
    ui.showMinimap = !ui.showMinimap;
    document.getElementById('btn-minimap')?.classList.toggle('active', ui.showMinimap);
    // lw-chg-026: repaint via the loop's dirty batch so the minimap never
    // paints outside the frame that repaints the main canvas.
    ui.dirty = true;
  });

  document.getElementById('btn-auto-layout')?.addEventListener('click', () => {
    void runAutoLayout();
  });

  document.getElementById('btn-select')?.addEventListener('click', () => {
    ui.mode = 'select';
    document.getElementById('btn-select')?.classList.add('active');
    document.getElementById('btn-connect')?.classList.remove('active');
    clearConnectState();
    ui.dirty = true;
  });

  document.getElementById('btn-connect')?.addEventListener('click', () => {
    if (!canEditCanvas()) return;
    ui.mode = 'connect';
    document.getElementById('btn-connect')?.classList.add('active');
    document.getElementById('btn-select')?.classList.remove('active');
  });

  document.getElementById('btn-create-group')?.addEventListener('click', () => {
    createGroupFromSelection();
  });

  function createGroupFromSelection(): void {
    if (!requireWriteAccess()) return;
    let project: ArchProject;
    try {
      project = archProjectFromYDoc(ydoc);
    } catch (err) {
      toastApi.error(humanizeError(err));
      return;
    }
    const { memberIds, memberCompositeIds } = collectGroupSelectionMembers(
      project,
      ui.activeViewId,
      ui.spec,
      ui.selected,
    );
    if (memberIds.length === 0 && memberCompositeIds.length === 0) {
      toastApi.info(tr('toast.info.selectElements'));
      return;
    }
    const pad = 24;
    const onSlice = !isDiagramBaseLayer();
    const frameRect = frameRectForGroupFromRenderView(ui.spec, memberIds, pad, memberCompositeIds);
    if (frameRect === undefined) {
      toastApi.info(tr('toast.info.noFrame'));
      return;
    }
    const sliceOpts = onSlice
      ? { timeLayerScopeId: ui.activeTimeLayerId, frameRect }
      : { frameRect };
    try {
      createFrameCompositeFromSelection(ydoc, ui.activeViewId, memberIds, {
        label: tr('default.newGroup'),
        padding: pad,
        ...(memberCompositeIds.length > 0 ? { memberCompositeIds } : {}),
        ...sliceOpts,
      });
      ui.selected.clear();
      ui.dirty = true;
      requestPersistToDisk();
    } catch (err) {
      toastApi.error(humanizeError(err));
    }
  }

  function ungroupSelectedFrames(): void {
    if (!requireWriteAccess()) return;
    let changed = false;
    for (const id of [...ui.selected]) {
      const n = ui.spec.nodes.find((x) => x.id === id);
      const syn = n ? parseSyntheticCompositeDiagramId(n.id) : null;
      if (syn?.mode !== 'frame') continue;
      try {
        deleteViewCompositeSymbol(ydoc, ui.activeViewId, syn.compositeId);
        ui.selected.delete(id);
        changed = true;
      } catch (err) {
        toastApi.error(humanizeError(err));
      }
    }
    if (changed) {
      ui.dirty = true;
      requestPersistToDisk();
    }
  }

  document.getElementById('btn-promote-grouping')?.addEventListener('click', () => {
    if (!requireWriteAccess() || !canEditCanvas()) return;
    if (ui.selected.size !== 1) {
      toastApi.info(tr('toast.info.selectOneFrame'));
      return;
    }
    const id = [...ui.selected][0]!;
    const n = ui.spec.nodes.find((x) => x.id === id);
    const g = n?.type === 'GROUPING' ? parseSyntheticCompositeDiagramId(n.id) : null;
    if (g?.mode !== 'frame') {
      toastApi.info(tr('toast.info.selectGroupingFrame'));
      return;
    }
    void confirmDialog({
      titleKey: 'dialog.promote.title',
      bodyKey: 'dialog.promote.body',
      confirmKey: 'dialog.promote.confirm',
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      try {
        promoteFrameCompositeToDomainBundle(ydoc, ui.activeViewId, g.compositeId);
        ui.selected.clear();
        ui.dirty = true;
      } catch (err) {
        toastApi.error(humanizeError(err));
      }
    });
  });

  document.getElementById('btn-add-node')?.addEventListener('click', (e) => {
    if (!requireWriteAccess() || !canEditCanvas()) return;
    e.stopPropagation();
    const d = document.getElementById('node-type-dropdown');
    if (d) {
      d.style.display = d.style.display === 'block' ? 'none' : 'block';
      // B-08: focus the type-list search when opening.
      if (d.style.display === 'block') {
        const s = document.getElementById('node-type-search') as HTMLInputElement | null;
        if (s) {
          s.value = '';
          s.dispatchEvent(new Event('input'));
          s.focus();
        }
      }
    }
  });

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (!t.closest('#btn-add-node') && !t.closest('#node-type-dropdown')) {
      const d = document.getElementById('node-type-dropdown');
      if (d) d.style.display = 'none';
    }
  });

  /* ------------------------------------------------------------------ */
  /* Edit popup save/cancel/delete                                      */
  /* ------------------------------------------------------------------ */

  document.getElementById('edit-save')?.addEventListener('click', () => {
    if (!requireWriteAccess()) return;
    if (ui.editingCompositeContext) {
      const { viewId, compositeId } = ui.editingCompositeContext;
      const titleVal = (document.getElementById('edit-title') as HTMLInputElement).value;
      const descVal = (document.getElementById('edit-description') as HTMLTextAreaElement).value;
      let props: Record<string, string>;
      try {
        props = parsePropertiesObject(
          (document.getElementById('edit-properties') as HTMLTextAreaElement).value,
        );
      } catch (err) {
        toastApi.error(humanizeError(err));
        return;
      }
      const strokeInput = (document.getElementById('edit-stroke') as HTMLInputElement).value.trim();
      const fillInput = (document.getElementById('edit-fill') as HTMLInputElement).value.trim();
      const stroke =
        strokeInput.length > 0
          ? strokeInput
          : typeof props.stroke === 'string' && props.stroke.length > 0
            ? props.stroke
            : undefined;
      const fill =
        fillInput.length > 0
          ? fillInput
          : typeof props.fill === 'string' && props.fill.length > 0
            ? props.fill
            : undefined;
      try {
        patchViewCompositeSymbol(ydoc, viewId, compositeId, {
          domainLabel: titleVal.trim() || tr('default.newGroup'),
          documentation: descVal.trim() || undefined,
          ...(stroke !== undefined ? { stroke } : {}),
          ...(fill !== undefined ? { fill } : {}),
        });
      } catch (err) {
        toastApi.error(humanizeError(err));
        return;
      }
      document.getElementById('edit-popup')!.style.display = 'none';
      ui.editingCompositeContext = null;
      ui.editingNodeId = null;
      return;
    }
    if (!ui.editingNodeId) return;
    const id = ui.editingNodeId;
    const titleVal = (document.getElementById('edit-title') as HTMLInputElement).value;
    const descVal = (document.getElementById('edit-description') as HTMLTextAreaElement).value;
    const tagsVal = parseTags((document.getElementById('edit-tags') as HTMLInputElement).value);
    const typeVal = (document.getElementById('edit-type') as HTMLSelectElement).value as
      | ArchElementType
      | '';
    const kindRaw = (document.getElementById('edit-kind') as HTMLSelectElement).value;
    const kindVal: NodeKind | undefined = kindRaw === '' ? undefined : (kindRaw as NodeKind);
    const fillRaw = (document.getElementById('edit-fill') as HTMLInputElement).value.trim();
    const strokeRaw = (document.getElementById('edit-stroke') as HTMLInputElement).value.trim();
    const fillVal = fillRaw.length > 0 ? fillRaw : undefined;
    const strokeVal = strokeRaw.length > 0 ? strokeRaw : undefined;

    let props: Record<string, string>;
    try {
      props = parsePropertiesObject(
        (document.getElementById('edit-properties') as HTMLTextAreaElement).value,
      );
    } catch (err) {
      toastApi.error(humanizeError(err));
      return;
    }
    if (!typeVal || !(typeVal in ARCH_ELEMENT_SEMANTICS)) {
      toastApi.info(tr('toast.info.pickType'));
      return;
    }

    const currentNode = ui.spec.nodes.find((n) => n.id === id);
    if (!currentNode) {
      document.getElementById('edit-popup')!.style.display = 'none';
      ui.editingNodeId = null;
      return;
    }

    const semId = currentNode.archElementId ?? id;

    try {
      // Validate the spec patch (this catches duplicate ids, etc.).
      revalidateSpec(
        updateNode(ui.spec, id, {
          title: titleVal,
          subtitle: descVal,
          type: typeVal,
          properties: props,
        }),
      );
    } catch (err) {
      toastApi.error(humanizeError(err));
      return;
    }

    const element: ArchElement = {
      id: semId,
      type: typeVal,
      name: titleVal.length > 0 ? titleVal : semId,
    };
    if (descVal.length > 0) element.description = descVal;
    if (tagsVal.length > 0) element.tags = tagsVal;
    if (Object.keys(props).length > 0) element.properties = props;

    const viewNode: ViewNode = {
      elementId: semId,
      x: currentNode.x,
      y: currentNode.y,
    };
    if (kindVal !== undefined) viewNode.kind = kindVal;

    const activeTl = getActiveTimeLayerId(ydoc);
    const baseline = archProjectFromYDoc(ydoc);
    const baseEl = baseline.elements.find((e) => e.id === semId);
    const inBaseline = !!baseEl;

    if (currentNode.timeLayerVisual === 'deprecated') {
      toastApi.info(tr('toast.info.deprecated'));
      return;
    }

    const tagsEq =
      JSON.stringify([...(baseEl?.tags ?? [])].sort()) === JSON.stringify([...tagsVal].sort());
    const propsEq = JSON.stringify(baseEl?.properties ?? {}) === JSON.stringify(props);
    const nameEq = (titleVal.trim() || semId) === (baseEl?.name ?? semId);
    const descEq = descVal === (baseEl?.description ?? '');
    const typeEq = typeVal === baseEl?.type;

    try {
      if (activeTl === 'base') {
        yWriteElement(ydoc, element);
        const vn: ViewNode = { elementId: semId, x: currentNode.x, y: currentNode.y };
        if (kindVal !== undefined) vn.kind = kindVal;
        if (fillVal !== undefined) vn.fill = fillVal;
        if (strokeVal !== undefined) vn.stroke = strokeVal;
        yWriteViewNode(ydoc, vn, ui.activeViewId);
      } else if (
        inBaseline &&
        currentNode.timeLayerVisual === 'muted' &&
        (!typeEq || !nameEq || !descEq || !tagsEq || !propsEq)
      ) {
        const newId = `el_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
        const replacement: ArchElement = {
          id: newId,
          type: typeVal,
          name: titleVal.trim().length > 0 ? titleVal.trim() : newId,
        };
        if (descVal.length > 0) replacement.description = descVal;
        if (tagsVal.length > 0) replacement.tags = tagsVal;
        if (Object.keys(props).length > 0) replacement.properties = props;
        const seed: Partial<ViewNode> & { x: number; y: number } = {
          x: currentNode.x,
          y: currentNode.y,
        };
        if (kindVal !== undefined) seed.kind = kindVal;
        if (fillVal !== undefined) seed.fill = fillVal;
        if (strokeVal !== undefined) seed.stroke = strokeVal;
        forkInheritedElementInTimeLayer(ydoc, activeTl, semId, replacement, ui.activeViewId, seed);
      } else {
        upsertElementPatchInTimeLayer(ydoc, activeTl, semId, {
          type: typeVal,
          name: element.name,
          description: element.description,
          tags: element.tags,
          properties: element.properties,
        });
        upsertViewNodePatchInTimeLayer(ydoc, activeTl, ui.activeViewId, semId, {
          kind: viewNode.kind,
          ...(fillVal !== undefined ? { fill: fillVal } : {}),
          ...(strokeVal !== undefined ? { stroke: strokeVal } : {}),
        });
      }
    } catch (err) {
      toastApi.error(humanizeError(err));
      return;
    }

    document.getElementById('edit-popup')!.style.display = 'none';
    ui.editingNodeId = null;
  });

  document.getElementById('edit-delete')?.addEventListener('click', () => {
    if (!requireWriteAccess()) return;
    if (ui.editingCompositeContext) {
      try {
        deleteViewCompositeSymbol(
          ydoc,
          ui.editingCompositeContext.viewId,
          ui.editingCompositeContext.compositeId,
        );
      } catch (err) {
        toastApi.error(humanizeError(err));
        return;
      }
      document.getElementById('edit-popup')!.style.display = 'none';
      ui.editingCompositeContext = null;
      ui.editingNodeId = null;
      return;
    }
    if (!canEditCanvas()) return;
    if (!ui.editingNodeId) return;
    const cur = ui.spec.nodes.find((n) => n.id === ui.editingNodeId);
    const semId = cur ? cur.archElementId ?? ui.editingNodeId : ui.editingNodeId;
    const activeTl = getActiveTimeLayerId(ydoc);
    const project = archProjectFromYDoc(ydoc);
    const inBaseline = project.elements.some((e) => e.id === semId);
    try {
      if (!inBaseline) {
        removeSliceOnlyElementFromTimeLayer(ydoc, activeTl, semId);
      } else if (cur?.timeLayerVisual === 'emphasis' || cur?.timeLayerVisual === 'deprecated') {
        revertBaselineElementOverridesInTimeLayer(ydoc, activeTl, semId);
      } else {
        appendElementDeprecateInTimeLayer(ydoc, activeTl, semId);
      }
    } catch (err) {
      toastApi.error(humanizeError(err));
      return;
    }
    document.getElementById('edit-popup')!.style.display = 'none';
    ui.editingNodeId = null;
  });

  document.getElementById('edit-cancel')?.addEventListener('click', () => {
    document.getElementById('edit-popup')!.style.display = 'none';
    ui.editingCompositeContext = null;
    ui.editingNodeId = null;
  });

  // B-02: header close button goes through the dirty-check like Escape.
  document.getElementById('edit-close')?.addEventListener('click', () => {
    requestClosePopup(collab, 'edit-popup', { focusCanvas: true });
  });

  /* ------------------------------------------------------------------ */
  /* Connect popup confirm/cancel + live preview                        */
  /* ------------------------------------------------------------------ */

  document
    .getElementById('connect-relation-type')
    ?.addEventListener('change', collab.updateConnectFlowPreview);
  document
    .getElementById('connect-flow')
    ?.addEventListener('change', collab.updateConnectFlowPreview);

  document.getElementById('connect-confirm')?.addEventListener('click', () => {
    if (!requireWriteAccess()) return;
    if (ui.pendingConnectSrc && ui.pendingConnectTgt) {
      const relSel = document.getElementById('connect-relation-type') as HTMLSelectElement;
      const flowSel = document.getElementById('connect-flow') as HTMLSelectElement;
      const labelInput = document.getElementById('connect-label') as HTMLInputElement;
      const propsInput = document.getElementById('connect-properties') as HTMLTextAreaElement;

      const relationType = relSel.value as ArchRelationType;
      const flowOverrideRaw = flowSel.value;
      const flowOverride: EdgeFlow | undefined =
        flowOverrideRaw === '' ? undefined : (flowOverrideRaw as EdgeFlow);
      const label = labelInput.value;

      let props: Record<string, string>;
      try {
        props = parsePropertiesObject(propsInput.value);
      } catch (err) {
        toastApi.error(humanizeError(err));
        return;
      }

      const activeTl = getActiveTimeLayerId(ydoc);
      try {
        if (activeTl === 'base') {
          const next = revalidateSpec(
            addEdge(ui.spec, ui.pendingConnectSrc, ui.pendingConnectTgt, label, props, {
              sourceHandle: ui.pendingConnectSrcHandle ?? undefined,
              targetHandle: ui.pendingConnectTgtHandle ?? undefined,
            }),
          );
          const fresh = next.edges[next.edges.length - 1]!;
          const edge: RenderEdge = {
            id: fresh.id,
            source: fresh.source,
            target: fresh.target,
            label,
            relationType,
          };
          if (flowOverride !== undefined) edge.flow = flowOverride;
          if (Object.keys(props).length > 0) edge.properties = props;
          if (ui.pendingConnectSrcHandle) edge.sourceHandle = ui.pendingConnectSrcHandle;
          if (ui.pendingConnectTgtHandle) edge.targetHandle = ui.pendingConnectTgtHandle;
          yWriteEdge(ydoc, edge, ui.activeViewId);
        } else {
          const srcNode = ui.spec.nodes.find((n) => n.id === ui.pendingConnectSrc);
          const tgtNode = ui.spec.nodes.find((n) => n.id === ui.pendingConnectTgt);
          if (!srcNode || !tgtNode) throw new Error('Connect endpoints missing from diagram');
          const relId = `rel_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
          const relation: ArchRelation = {
            id: relId,
            type: relationType,
            source: srcNode.archElementId ?? srcNode.id,
            target: tgtNode.archElementId ?? tgtNode.id,
          };
          if (label.trim().length > 0) relation.label = label.trim();
          if (Object.keys(props).length > 0) relation.properties = props;
          appendRelationAddInTimeLayer(ydoc, activeTl, relation);
          const routePatch: {
            sourceHandle?: string | null;
            targetHandle?: string | null;
            flow?: EdgeFlow | null;
          } = {};
          if (ui.pendingConnectSrcHandle) routePatch.sourceHandle = ui.pendingConnectSrcHandle;
          if (ui.pendingConnectTgtHandle) routePatch.targetHandle = ui.pendingConnectTgtHandle;
          if (flowOverride !== undefined) routePatch.flow = flowOverride;
          if (Object.keys(routePatch).length > 0) {
            yPatchViewEdgeRoute(ydoc, relId, routePatch, ui.activeViewId);
          }
        }
      } catch (err) {
        toastApi.error(humanizeError(err));
      }
    }
    ui.pendingConnectSrc = null;
    ui.pendingConnectTgt = null;
    ui.pendingConnectSrcHandle = null;
    ui.pendingConnectTgtHandle = null;
    ui.connectSource = null;
    ui.connectSourceHandle = null;
    ui.connectPreview = null;
    document.getElementById('connect-popup')!.style.display = 'none';
    ui.dirty = true;
  });

  document.getElementById('connect-cancel')?.addEventListener('click', () => {
    ui.pendingConnectSrc = null;
    ui.pendingConnectTgt = null;
    ui.pendingConnectSrcHandle = null;
    ui.pendingConnectTgtHandle = null;
    ui.connectSource = null;
    ui.connectSourceHandle = null;
    ui.connectPreview = null;
    document.getElementById('connect-popup')!.style.display = 'none';
    ui.dirty = true;
  });

  /* ------------------------------------------------------------------ */
  /* Edge edit popup                                                    */
  /* ------------------------------------------------------------------ */

  document
    .getElementById('edge-relation-type')
    ?.addEventListener('change', collab.updateEdgeFlowPreview);
  document.getElementById('edge-flow')?.addEventListener('change', collab.updateEdgeFlowPreview);

  document.getElementById('edge-save')?.addEventListener('click', () => {
    if (!requireWriteAccess()) return;
    if (!ui.editingEdgeId) return;
    const edge = ui.spec.edges.find((e) => e.id === ui.editingEdgeId);
    if (!edge) {
      collab.closeEdgePopup();
      return;
    }
    const relId = edge.archRelationId ?? edge.id;
    const relSel = document.getElementById('edge-relation-type') as HTMLSelectElement;
    const flowSel = document.getElementById('edge-flow') as HTMLSelectElement;
    const labelInput = document.getElementById('edge-label') as HTMLInputElement;
    const propsInput = document.getElementById('edge-properties') as HTMLTextAreaElement;
    const relationType = relSel.value as ArchRelationType;
    const flowOverrideRaw = flowSel.value;
    const flowOverride: EdgeFlow | undefined =
      flowOverrideRaw === '' ? undefined : (flowOverrideRaw as EdgeFlow);
    const label = labelInput.value;
    let props: Record<string, string>;
    try {
      props = parsePropertiesObject(propsInput.value);
    } catch (err) {
      toastApi.error(humanizeError(err));
      return;
    }

    const activeTl = getActiveTimeLayerId(ydoc);
    const sliceOnly = isSliceOnlyRelation(ydoc, activeTl, relId);
    try {
      if (activeTl === 'base') {
        yPatchRelation(ydoc, relId, {
          type: relationType,
          label: label.trim().length > 0 ? label.trim() : null,
          properties: Object.keys(props).length > 0 ? props : null,
        });
      } else if (sliceOnly) {
        patchRelationAddInTimeLayer(ydoc, activeTl, relId, {
          type: relationType,
          label: label.trim().length > 0 ? label.trim() : null,
          properties: Object.keys(props).length > 0 ? props : null,
        });
      } else {
        const project = archProjectFromYDoc(ydoc);
        const inBaseline = project.relations.some((r) => r.id === relId);
        if (inBaseline) {
          // Inherited: only flow/path may change; ignore semantic fields.
        } else {
          yPatchRelation(ydoc, relId, {
            type: relationType,
            label: label.trim().length > 0 ? label.trim() : null,
            properties: Object.keys(props).length > 0 ? props : null,
          });
        }
      }
      if (canEditCanvas()) {
        persistEdgeRoute(edge, { flow: flowOverride === undefined ? null : flowOverride });
      }
    } catch (err) {
      toastApi.error(humanizeError(err));
      return;
    }
    // lw-chg-032 P3 (design C.2 / AC-23): a type chosen here is the last used
    // relation type of the session; the next Connect completion reuses it.
    lastConnectRelationType = relationType;
    collab.closeEdgePopup();
    ui.dirty = true;
  });

  document.getElementById('edge-delete')?.addEventListener('click', () => {
    if (!ui.editingEdgeId) return;
    collab.deleteEdgeById(ui.editingEdgeId);
  });

  document.getElementById('edge-cancel')?.addEventListener('click', () => {
    collab.closeEdgePopup();
  });

  // B-02: header close button goes through the dirty-check like Escape.
  document.getElementById('edge-close')?.addEventListener('click', () => {
    requestClosePopup(collab, 'edge-popup', { focusCanvas: true });
  });

  /* ------------------------------------------------------------------ */
  /* Project name badge                                                 */
  /* ------------------------------------------------------------------ */

  document.getElementById('project-badge')?.addEventListener('click', () => {
    if (!requireWriteAccess()) return;
    openTextModal({
      title: 'Rename project',
      initial: ui.projectName,
      onConfirm: (name) => {
        try {
          setProjectName(ydoc, name);
        } catch (err) {
          toastApi.error(humanizeError(err));
        }
      },
    });
  });

  /* ------------------------------------------------------------------ */
  /* IMPORT / EXPORT                                                    */
  /* ------------------------------------------------------------------ */

  const fileInput = document.getElementById('import-file') as HTMLInputElement | null;
  document.getElementById('btn-import')?.addEventListener('click', () => {
    if (!requireWriteAccess()) return;
    fileInput?.click();
  });

  fileInput?.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    void (async () => {
      try {
        const text = await file.text();
        // Validate locally first so a bad file never hits the write path.
        loadArchProject(text);
        const room = getRoomName();
        const res = await fetch(`/api/models/${encodeURIComponent(room)}/import`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: text,
        });
        if (!res.ok) {
          const detail = await res.text().catch(() => '');
          throw new Error(detail || `Import failed (${res.status})`);
        }
        // The write path updates the open room; Yjs sync refreshes this tab.
        setSavedFlag(true);
        savePhase = 'idle';
        refreshSaveIcon();
      } catch (err) {
        toastApi.error(humanizeError(err));
      } finally {
        fileInput.value = '';
      }
    })();
  });

  /* FIT VIEW + CLEAR */

  document.getElementById('btn-fit')?.addEventListener('click', fitView);

  // L-03: clear-view goes through the app confirm dialog (i18n texts).
  document.getElementById('btn-clear')?.addEventListener('click', () => {
    if (!requireWriteAccess() || !canEditCanvas()) return;
    void confirmDialog({
      titleKey: 'dialog.clearView.title',
      bodyKey: 'dialog.clearView.body',
      confirmKey: 'dialog.clearView.confirm',
      cancelKey: 'dialog.cancel',
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      if (!requireWriteAccess() || !canEditCanvas()) return;
      clearActiveView(ydoc, ui.activeViewId);
      ui.selected.clear();
      ui.dirty = true;
    });
  });

  /* Generic dropdown menus (export / view / theme / layer / display) —
     one entry point per menu, explicit items (EDT-002). */
  function closeAllMenus(except?: HTMLElement): void {
    document.querySelectorAll<HTMLElement>('.menu-wrap').forEach((wrap) => {
      if (wrap === except) return;
      const menu = wrap.querySelector<HTMLElement>('.dropdown');
      const btn = wrap.querySelector<HTMLElement>('button');
      if (menu) menu.hidden = true;
      btn?.setAttribute('aria-expanded', 'false');
    });
  }
  function toggleMenu(wrap: HTMLElement): void {
    const menu = wrap.querySelector<HTMLElement>('.dropdown');
    const btn = wrap.querySelector<HTMLElement>('button');
    if (!menu) return;
    const willOpen = menu.hidden;
    closeAllMenus(wrap);
    menu.hidden = !willOpen;
    btn?.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    if (willOpen) {
      // L-11: keep the opened menu fully inside the window — shift left when
      // it overflows the right edge, cap height when it overflows the bottom.
      menu.style.left = '';
      menu.style.maxHeight = '';
      const r = menu.getBoundingClientRect();
      const overRight = r.right - window.innerWidth;
      if (overRight > 0) {
        const cur = parseFloat(getComputedStyle(menu).left) || 0;
        menu.style.left = `${cur - overRight - 8}px`;
      }
      const overBottom = r.bottom - window.innerHeight;
      if (overBottom > 0) {
        menu.style.maxHeight = `${Math.max(120, r.height - overBottom - 8)}px`;
      }
    }
  }
  function closeExportMenu(): void {
    closeAllMenus();
  }
  function toggleExportMenu(): void {
    const wrap = document.getElementById('btn-export-menu')?.closest<HTMLElement>('.menu-wrap');
    if (wrap) toggleMenu(wrap);
  }
  document.querySelectorAll<HTMLElement>('.menu-wrap > button').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const wrap = btn.closest<HTMLElement>('.menu-wrap');
      if (wrap) toggleMenu(wrap);
    });
  });
  document.querySelectorAll<HTMLElement>('.menu-wrap .dropdown').forEach((menu) => {
    menu.addEventListener('click', (e) => {
      e.stopPropagation();
      closeAllMenus();
    });
  });
  document.addEventListener('click', () => closeAllMenus());

  /* Selection panel actions — same registry commands as the island buttons. */
  document.getElementById('btn-sel-group')?.addEventListener('click', () => runCommand('group'));
  document.getElementById('btn-sel-promote')?.addEventListener('click', () => runCommand('promote'));
  document.getElementById('btn-sel-duplicate')?.addEventListener('click', () => collab.duplicateSelection());
  document.getElementById('btn-sel-delete')?.addEventListener('click', () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Delete', bubbles: true }));
  });
  document.getElementById('btn-sel-edit')?.addEventListener('click', () => {
    const id = [...ui.selected][0];
    const n = id ? ui.spec.nodes.find((x) => x.id === id) : undefined;
    if (n) collab.openEditPopup(n, 0, 0);
  });
  document.getElementById('draft-filter-all')?.addEventListener('click', () => {
    ui.draftFilter = 'all';
    document.getElementById('draft-filter-all')?.classList.add('active');
    document.getElementById('draft-filter-changes')?.classList.remove('active');
    ui.dirty = true;
  });
  document.getElementById('draft-filter-changes')?.addEventListener('click', () => {
    ui.draftFilter = 'changes';
    document.getElementById('draft-filter-changes')?.classList.add('active');
    document.getElementById('draft-filter-all')?.classList.remove('active');
    ui.dirty = true;
  });

  /* Shortcuts help modal (EDT-003). */
  function openShortcutsHelp(): void {
    const modal = document.getElementById('shortcuts-modal');
    const body = document.getElementById('shortcuts-body');
    if (!modal || !body) return;
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform ?? '');
    body.innerHTML = shortcutHelpHtml(isMac);
    modal.classList.add('open');
  }
  function closeShortcutsHelp(): void {
    document.getElementById('shortcuts-modal')?.classList.remove('open');
  }
  document.getElementById('btn-help')?.addEventListener('click', openShortcutsHelp);
  document.getElementById('shortcuts-close')?.addEventListener('click', closeShortcutsHelp);

  /* Keep the canvas/dock offset in sync with the (wrapping) toolbar height. */
  const toolbarEl = document.getElementById('toolbar');
  if (toolbarEl) {
    const syncToolbarHeight = (): void => {
      document.documentElement.style.setProperty('--toolbar-height', `${toolbarEl.offsetHeight}px`);
      window.dispatchEvent(new Event('resize'));
    };
    new ResizeObserver(syncToolbarHeight).observe(toolbarEl);
    syncToolbarHeight();
  }

  /* Export actions live in client/export.ts; wire the menu items here. */
  document.getElementById('btn-export')?.addEventListener('click', () => exportPng(collab));
  document.getElementById('btn-export-svg')?.addEventListener('click', () => exportSvg(collab));
  document.getElementById('btn-export-mermaid')?.addEventListener('click', () => exportMermaid(collab));
  document.getElementById('btn-export-archjson')?.addEventListener('click', () => exportArchjson(collab));
  document.getElementById('btn-export-markdown')?.addEventListener('click', () => exportMarkdown(collab, false));
  document.getElementById('btn-export-markdown-all')?.addEventListener('click', () => exportMarkdown(collab, true));

  // Minimal hook for e2e tests (step 3): read-only access to live state.
  // Compiled out of production bundles (see scripts/bundle-collab.mjs define).
  if (__LW_TEST_HOOK__) {
    (window as unknown as { __lw?: unknown }).__lw = {
      collab,
      ydoc,
      ui,
      // lw-chg-031 AC-7: whole-doc snapshot so e2e can prove playback writes nothing.
      encodeState: () => Y.encodeStateAsUpdate(ydoc),
      // lw-chg-032 P4: e2e asks the app where an edge is drawn instead of
      // hardcoding path geometry (the default edge style changed). Returns
      // client coordinates of the midpoint of the edge's longest segment.
      edgeScreenPoint: (edgeId: string): { x: number; y: number } | null => {
        const edge = ui.spec.edges.find((ed) => ed.id === edgeId);
        const ends = edge ? edgeEndpoints(edge) : null;
        if (!edge || !ends) return null;
        const offsets = duplicateOffsetMap(ui.spec.edges);
        const path = computeEdgePath(edge, ends.src, ends.tgt, viewport(), offsets.get(edge.id) ?? 0);
        if (!path || path.points.length < 2) return null;
        let bestA = path.points[0]!;
        let bestB = path.points[1]!;
        let bestLen = -1;
        for (let i = 0; i < path.points.length - 1; i++) {
          const a = path.points[i]!;
          const b = path.points[i + 1]!;
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          if (len > bestLen) {
            bestLen = len;
            bestA = a;
            bestB = b;
          }
        }
        const rect = canvas.getBoundingClientRect();
        return {
          x: rect.left + (bestA.x + bestB.x) / 2,
          y: rect.top + (bestA.y + bestB.y) / 2,
        };
      },
      // lw-chg-032 P5: world -> client coordinates with the live viewport.
      worldToClient: (x: number, y: number): { x: number; y: number } => {
        const rect = canvas.getBoundingClientRect();
        const p = worldToScreen(viewport(), x, y);
        return { x: rect.left + p.x, y: rect.top + p.y };
      },
      // lw-chg-032 P5: client coordinates of the drawn label rectangle center.
      edgeLabelClientPoint: (edgeId: string): { x: number; y: number } | null => {
        const edge = ui.spec.edges.find((ed) => ed.id === edgeId);
        const ends = edge ? edgeEndpoints(edge) : null;
        if (!edge || !ends) return null;
        const vp = viewport();
        const offsets = duplicateOffsetMap(ui.spec.edges);
        const path = computeEdgePath(edge, ends.src, ends.tgt, vp, offsets.get(edge.id) ?? 0);
        if (!path) return null;
        const rect = edgeLabelRect(edge, path, vp, edgeLabelMeasure(), ui.spec.nodes);
        const canvasRect = canvas.getBoundingClientRect();
        return {
          x: canvasRect.left + rect.x + rect.w / 2,
          y: canvasRect.top + rect.y + rect.h / 2,
        };
      },
    };
  }

  // pagehide replaces the deprecated beforeunload/unload: drop our awareness
  // state (cursor: null + remove local state) once, then tear down the provider.
  window.addEventListener('pagehide', () => {
    if (conn.provider) clearLocalAwareness(conn.provider);
    unsubDiagram();
    unsubViews();
    unsubProjectName();
    unsubTimeLayers();
    conn.disconnect();
  });
}

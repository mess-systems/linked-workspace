// SPDX-License-Identifier: AGPL-3.0-only
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import ELKModule from 'elkjs/lib/elk.bundled.js';
import { Context as SvgContext } from 'svgcanvas';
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
import { syncCanvasThemeFromDocument } from '../../../../packages/arch-render/src/editor/theme.js';
import { getCanvasTheme } from '../../../../packages/arch-render/src/editor/theme.js';

/** Minimal elkjs surface we use (the CJS bundle's own d.ts clashes with NodeNext default-import interop). */
type ElkGraphNode = {
  id: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  layoutOptions?: Record<string, string>;
  children?: ElkGraphNode[];
  edges?: { id: string; sources: string[]; targets: string[] }[];
};
const ELK = ELKModule as unknown as new () => { layout(graph: ElkGraphNode): Promise<ElkGraphNode> };
import type {
  ArchElement,
  ArchProject,
  ArchRelation,
  ViewNode,
} from '../../../../packages/arch-core/src/schema/arch-project.js';
import { composeTimeLayeredProject } from '../../../../packages/arch-core/src/schema/compose-time-layers.js';
import { stringifyArchProject } from '../../../../packages/arch-core/src/schema/arch-project.js';
import type {
  DiagramEdge,
  DiagramNode,
  DiagramSpec,
} from '../../../../packages/arch-core/src/schema/diagram-spec.js';
import {
  ARCH_ASPECTS,
  ARCH_ELEMENT_TYPES,
  ARCH_RELATION_TYPES,
  DEFAULT_ASPECT_PRESENTATION,
  NODE_KINDS,
  type ArchAspect,
  type ArchElementType,
  type ArchRelationType,
  type EdgeFlow,
  type NodeKind,
} from '../../../../packages/arch-core/src/schema/arch-types.js';
import { loadArchProject } from '../../../../packages/arch-core/src/schema/load.js';
import { prependDiagramImageAfterTitle } from '../../../../packages/arch-export/src/combine-doc/assemble.js';
import {
  renderArchProjectToMarkdown,
  renderDiagramMarkdown,
} from '../../../../packages/arch-export/src/markdown/render-diagram-markdown.js';
import { renderMermaidFlowchart } from '../../../../packages/arch-export/src/mermaid/render-mermaid.js';
import { NODE_HEIGHT, NODE_WIDTH } from '../../../../packages/arch-render/src/editor/constants.js';
import { renderDiagram } from '../../../../packages/arch-render/src/editor/canvas.js';
import {
  computeDiagramExportLayout,
  renderDiagramExport,
} from '../../../../packages/arch-render/src/editor/export.js';
import { FLOW_ARROW_STYLES, resolveFlow } from '../../../../packages/arch-render/src/editor/flow.js';
import {
  addEdge,
  computeEdgePath,
  currentRouteAnchors,
  duplicateOffsetMap,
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
} from '../../../../packages/arch-render/src/editor/index.js';
import {
  hitTestEdgeAtWorld,
  hitTestNodeAtWorld,
} from '../../../../packages/arch-render/src/editor/hit-test.js';
import {
  hitTestQuickAddAtWorld,
  hitTestResizeCornerAtWorld,
  quickAddCenterWorld,
  quickAddNodeOriginWorld,
  resizeCornerCentersWorld,
  type ResizeCorner,
} from '../../../../packages/arch-render/src/editor/selection-chrome.js';
import { emptyDiagramSpec, revalidateSpec } from '../../../../packages/arch-core/src/diagram-document.js';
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
  diagramSpecFromYDoc,
  removeElementFromAllFrameComposites,
  ensureDocShape,
  forkInheritedElementInTimeLayer,
  getActiveTimeLayerId,
  getActiveViewId,
  getProjectName,
  getViewEdgeRouting,
  setViewEdgeRouting,
  isSliceOnlyRelation,
  listViews,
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
  setActiveViewId,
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
  yDeleteViewEdge,
  yDeleteViewEdgesAcrossViews,
  yDeleteViewNode,
  yPatchRelation,
  yPatchViewEdgeRoute,
  yWriteEdge,
  yWriteElement,
} from '../../../../packages/arch-collab/src/y-arch-sync.js';
import { parseSyntheticCompositeDiagramId, resolveRenderModel } from '../../../../packages/arch-render/src/editor/render-view.js';
import { summarizeTimeLayerCompare } from '../../../../packages/arch-collab/src/time-layer-compare.js';
import { lineageMapsForActiveLayer } from '../../../../packages/arch-render/src/editor/time-layer-resolve.js';
import { defaultCollabWsBaseUrl } from '../../../../packages/arch-collab/src/collab-config.js';
import { parsePropertiesObject, parseTags } from '../../../../packages/arch-collab/src/collab-parse.js';
import {
  elementsMap,
  relationsMap,
  timeLayersMap,
  viewsRoot,
} from '../../../../packages/arch-collab/src/y-arch-keys.js';
import { parseAgentSseLine } from '../../../../packages/arch-agent/src/agent-sse.js';

/** Bbox for a new frame group from the **current** rendered spec (time-slice positions), not Base viewNodes. */
function frameRectForGroupFromDiagramSpec(
  spec: DiagramSpec,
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
  node: DiagramNode,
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
  spec: DiagramSpec,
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
  };
};

const ASPECT_LABELS: Record<ArchAspect, string> = {
  business: 'Business',
  application: 'Application',
  technology: 'Technology',
  motivation: 'Motivation',
};

const LEGACY_ALIAS_TYPES = new Set<ArchElementType>([
  'SERVICE',
  'DATABASE',
  'QUEUE',
  'GATEWAY',
  'CACHE',
  'CLIENT',
  'EXTERNAL',
]);

/** ArchiMate canonical types (excluding legacy alias names), grouped by aspect in the dropdown. */
const ARCHIMATE_NEW_TYPES: ArchElementType[] = (Object.keys(ARCH_ELEMENT_TYPES) as ArchElementType[])
  .filter((t) => !LEGACY_ALIAS_TYPES.has(t));

const ASPECT_ORDER: ArchAspect[] = ['business', 'application', 'technology', 'motivation'];

const STYLE_SWATCHES = [
  '#8A5A12',
  '#0B5CAD',
  '#2E7D5B',
  '#424A53',
  '#E5482D',
  '#818B98',
  '#59636E',
];

function drawHandleDots(
  c2: CanvasRenderingContext2D,
  node: DiagramNode,
  viewport: { offsetX: number; offsetY: number; scale: number },
): void {
  const ps = 4 * viewport.scale;
  c2.fillStyle = getCanvasTheme().handle;
  c2.strokeStyle = getCanvasTheme().bgSurface;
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
    spec: DiagramSpec,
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
  let provider: WebsocketProvider | null = null;

  const ui = {
    selected: new Set<string>(),
    mode: 'select' as 'select' | 'connect',
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    dragging: false,
    draggingNode: null as DiagramNode | null,
    dragOffsetX: 0,
    dragOffsetY: 0,
    panning: false,
    spaceDown: false,
    connectSource: null as string | null,
    connectSourceHandle: null as string | null,
    connectPreview: null as { startNodeId: string; endX: number; endY: number } | null,
    editingNodeId: null as string | null,
    hoverNode: null as string | null,
    dirty: true,
    lastMx: 0,
    lastMy: 0,
    pendingConnectSrc: null as string | null,
    pendingConnectTgt: null as string | null,
    pendingConnectSrcHandle: null as string | null,
    pendingConnectTgtHandle: null as string | null,
    canWrite: false,
    spec: emptyDiagramSpec(),
    activeViewId: 'default',
    viewList: [] as { id: string; name: string }[],
    projectName: 'untitled',
    libraryOpen: false,
    librarySearch: '',
    timeLayers: [] as { id: string; label: string; orderIndex: number; visible: boolean }[],
    activeTimeLayerId: 'base',
    compareMode: 'none' as 'none' | 'base' | 'previous',
    ghostUnderlay: null as DiagramSpec | null,
    positionGhosts: [] as DiagramNode[],
    resizing: false,
    resizeNodeId: null as string | null,
    resizeStart: null as {
      x0: number;
      y0: number;
      w0: number;
      h0: number;
      wx0: number;
      wy0: number;
      corner: ResizeCorner;
    } | null,
    portDrag: false,
    portDragHandle: null as string | null,
    portDragStart: null as { sx: number; sy: number } | null,
    routeEdit: null as { edgeId: string; dragWaypoint: number | null } | null,
    /** Pending drag-to-bend on an edge body (converts to manual after a small move). */
    edgeBendPending: null as {
      edgeId: string;
      sx: number;
      sy: number;
      wx: number;
      wy: number;
    } | null,
    editingEdgeId: null as string | null,
    quickAddArmed: false,
    quickAddHover: false,
    /** Screen-space pointer start when clicking empty canvas (marquee vs click-clear). */
    emptyPointerDown: null as { sx: number; sy: number; wx: number; wy: number; shift: boolean } | null,
    marqueeWorld: null as { x0: number; y0: number; x1: number; y1: number } | null,
    /** When dragging a GROUPING frame, only patch the synthetic node (members follow in Yjs). */
    dragFrameNodeId: null as string | null,
    /** Edit popup for `ViewCompositeSymbol` instead of `ArchElement`. */
    editingCompositeContext: null as { viewId: string; compositeId: string } | null,
    /** Right-click menu target (screen px + diagram id). */
    contextMenu: null as { screenX: number; screenY: number; kind: 'node' | 'edge'; id: string } | null,
    /** Snap dragged nodes to grid and to other nodes' edges/centers (Alt bypasses). */
    snapEnabled: true,
    showGrid: true,
    showLegend: false,
    showMinimap: true,
    /** Smart alignment guide lines (world coords) shown while a snap is active. */
    guides: null as { v: number[]; h: number[] } | null,
  };

  function viewport() {
    return { offsetX: ui.offsetX, offsetY: ui.offsetY, scale: ui.scale };
  }

  /**
   * Map pointer position to canvas **backing-store** pixels. When CSS layout size
   * differs from `canvas.width`/`canvas.height` (DPR, zoom, delayed resize), using
   * raw `clientX - rect.left` skews hit-tests and the marquee vs drawn content.
   */
  function canvasPointerFromEvent(ev: { clientX: number; clientY: number }): { sx: number; sy: number } {
    const rect = canvas.getBoundingClientRect();
    const rw = rect.width || 1;
    const rh = rect.height || 1;
    return {
      sx: ((ev.clientX - rect.left) * canvas.width) / rw,
      sy: ((ev.clientY - rect.top) * canvas.height) / rh,
    };
  }

  function resizeCanvas(): void {
    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;
    ui.dirty = true;
  }

  function syncCanvasTopToToolbar(): void {
    const toolbar = document.getElementById('toolbar');
    const canvasCont = document.getElementById('canvas-container');
    const lib = document.getElementById('library-panel');
    if (!toolbar || !canvasCont) return;
    const h = Math.ceil(toolbar.getBoundingClientRect().height);
    canvasCont.style.top = `${h}px`;
    if (lib) lib.style.top = `${h}px`;
  }

  document.addEventListener('linked-workspace:theme-changed', () => {
    syncCanvasThemeFromDocument();
    ui.dirty = true;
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
  syncCanvasTopToToolbar();

  function updateBadge(): void {
    const el = document.getElementById('badge');
    if (el) {
      el.textContent = `${ui.spec.nodes.length} nodes · ${ui.spec.edges.length} edges`;
    }
    const summary = document.getElementById('view-summary');
    if (summary) {
      summary.textContent = `${ui.viewList.length} view${ui.viewList.length === 1 ? '' : 's'}`;
    }
  }

  function getRoomName(): string {
    const input = document.getElementById('room-input') as HTMLInputElement | null;
    return (input?.value ?? 'arch-diagram-default').trim() || 'arch-diagram-default';
  }

  /** Flush Yjs room state to `.archjson` immediately (composites are not always in LevelDB yet). */
  function requestPersistToDisk(): void {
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
      body: JSON.stringify({ project }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const detail = await res.text().catch(() => '');
          console.error('[collab] persist failed', res.status, detail);
        }
      })
      .catch((err) => {
        console.error('[collab] persist failed', err);
      });
  }

  function exportBasenameStem(): string {
    const fromProject = (ui.projectName || '')
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80);
    if (fromProject.length > 0 && fromProject !== 'untitled') {
      return fromProject.replace(/\.(archjson|md)$/i, '');
    }
    const room = getRoomName()
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80);
    const base = room || 'diagram';
    return base.replace(/\.(archjson|md)$/i, '');
  }

  function archjsonDownloadFilename(): string {
    return `${exportBasenameStem()}.archjson`;
  }

  function markdownDownloadFilename(): string {
    return `${exportBasenameStem()}.md`;
  }

  function forEachAwarenessState(fn: (raw: unknown, clientId: number) => void): void {
    if (!provider) return;
    try {
      const states = provider.awareness.getStates() as Map<number, unknown> | null | undefined;
      if (states && typeof states.forEach === 'function') {
        states.forEach(fn);
      }
    } catch {
      /* awareness unavailable while reconnecting */
    }
  }

  function connectCollab(room: string): void {
    if (provider) {
      provider.destroy();
      provider = null;
    }
    undoManager.clear();
    provider = new WebsocketProvider(wsUrl, room, ydoc);
    provider.awareness.setLocalState({
      user: { name: getDisplayName(), color: getDisplayColor() },
      cursor: null,
    });

    provider.on('status', (payload: unknown) => {
      const { status } = payload as { status: string };
      const dot = document.getElementById('collab-status');
      const lbl = document.getElementById('collab-label');
      if (dot && lbl) {
        if (status === 'connected') {
          dot.classList.add('connected');
          lbl.textContent = 'connected';
        } else {
          dot.classList.remove('connected');
          lbl.textContent = status;
        }
      }
    });

    provider.on('connection-close', (payload: unknown) => {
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
      if (Number.isFinite(code) && code === 4403 && provider) {
        (provider as unknown as { shouldConnect: boolean }).shouldConnect = false;
        const dot = document.getElementById('collab-status');
        const lbl = document.getElementById('collab-label');
        if (dot && lbl) {
          dot.classList.remove('connected');
          lbl.textContent = reason ? `forbidden: ${reason}` : 'forbidden';
        }
      }
    });

    provider.awareness.on('change', (): void => {
      ui.dirty = true;
      renderAwarenessUsers();
    });
    renderAwarenessUsers();
  }

  /** Baseline architecture from Y.Doc (not composed with a slice). */
  function isDiagramBaseLayer(): boolean {
    return getActiveTimeLayerId(ydoc) === 'base';
  }

  /** Canvas mutations (drag, delete, add, connect, slice deltas) — not allowed on the read-only base layer. */
  function canEditCanvas(): boolean {
    return ui.canWrite && !isDiagramBaseLayer();
  }

  function singleSelectedNode(): DiagramNode | null {
    if (ui.selected.size !== 1) return null;
    const id = ui.selected.values().next().value as string | undefined;
    if (!id) return null;
    return ui.spec.nodes.find((n) => n.id === id) ?? null;
  }

  function isSemanticElementNode(node: DiagramNode): boolean {
    return node.type !== 'GROUPING' && parseSyntheticCompositeDiagramId(node.id) === null;
  }

  function selectionChromeNode(): DiagramNode | null {
    if (ui.mode !== 'select' || !ui.canWrite) return null;
    const n = singleSelectedNode();
    if (!n || n.timeLayerVisual === 'deprecated') return null;
    const syn = parseSyntheticCompositeDiagramId(n.id);
    if (syn) return n;
    if (!canEditCanvas()) return null;
    return n;
  }

  function singleSelectedEdge(): DiagramEdge | null {
    if (ui.selected.size !== 1) return null;
    const id = [...ui.selected][0];
    if (!id) return null;
    return ui.spec.edges.find((e) => e.id === id) ?? null;
  }

  function edgeEndpoints(edge: DiagramEdge): { src: DiagramNode; tgt: DiagramNode } | null {
    const src = ui.spec.nodes.find((n) => n.id === edge.source);
    const tgt = ui.spec.nodes.find((n) => n.id === edge.target);
    if (!src || !tgt) return null;
    return { src, tgt };
  }

  function persistEdgeRoute(
    edge: DiagramEdge,
    patch: {
      routingMode?: DiagramEdge['routingMode'] | null;
      waypoints?: DiagramEdge['waypoints'] | null;
      routeAnchors?: DiagramEdge['routeAnchors'] | null;
      sourceHandle?: string | null;
      targetHandle?: string | null;
      flow?: DiagramEdge['flow'] | null;
    },
  ): void {
    if (!canEditCanvas()) return;
    try {
      yPatchViewEdgeRoute(ydoc, edge.archRelationId ?? edge.id, patch, ui.activeViewId);
    } catch (err) {
      console.error('[collab] patch edge route', err);
    }
  }

  function enterRouteEdit(edge: DiagramEdge): void {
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

  function drawRouteEditChrome(
    ctx: CanvasRenderingContext2D,
    vp: ReturnType<typeof viewport>,
  ): void {
    if (!ui.routeEdit) return;
    const edge = ui.spec.edges.find((e) => e.id === ui.routeEdit!.edgeId);
    if (!edge) return;
    const ends = edgeEndpoints(edge);
    if (!ends) return;
    const wps = edge.waypoints ?? [];
    const pts = fullRoutePoints(ends.src, ends.tgt, wps, edge.sourceHandle, edge.targetHandle);
    const mids = segmentMidpoints(pts);
    const wr = Math.max(5, 5 * vp.scale);
    const theme = getCanvasTheme();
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

  function applyWriteAccessUi(): void {
    const toggles = [
      'btn-add-node',
      'btn-clear',
      'btn-import',
      'btn-agent',
      'btn-agent-fab',
      'btn-view-new',
      'btn-view-rename',
      'btn-view-delete',
      'btn-create-group',
      'btn-promote-grouping',
      'project-badge',
    ];
    const onBase = isDiagramBaseLayer();
    for (const id of toggles) {
      const el = document.getElementById(id);
      if (!el) continue;
      const baseBlocked = onBase && (id === 'btn-add-node' || id === 'btn-clear');
      const disabled = !ui.canWrite || baseBlocked;
      const importOrAgent = id === 'btn-import' || id === 'btn-agent' || id === 'btn-agent-fab';
      if (el instanceof HTMLButtonElement) {
        el.disabled = importOrAgent ? !ui.canWrite : disabled;
      }
      el.style.opacity =
        importOrAgent ? (ui.canWrite ? '1' : '0.55') : disabled ? '0.55' : '1';
      const restingCursor = id === 'project-badge' ? 'pointer' : 'pointer';
      el.style.cursor =
        importOrAgent
          ? ui.canWrite
            ? restingCursor
            : 'not-allowed'
          : disabled
            ? 'not-allowed'
            : restingCursor;
      if (id === 'project-badge') {
        el.classList.toggle('clickable', ui.canWrite);
      }
    }

    // View dropdown stays interactive even read-only (so peers can change view
    // for their local browsing) — but we route the selection event through
    // requireWriteAccess() because the active view is shared.
    const viewSelect = document.getElementById('view-select') as HTMLSelectElement | null;
    if (viewSelect) {
      viewSelect.disabled = !ui.canWrite;
      viewSelect.style.opacity = ui.canWrite ? '1' : '0.55';
    }

    // Disable the DELETE view button when there's only one view.
    const delBtn = document.getElementById('btn-view-delete');
    if (delBtn instanceof HTMLButtonElement) {
      delBtn.disabled = !ui.canWrite || ui.viewList.length <= 1;
      delBtn.style.opacity = delBtn.disabled ? '0.55' : '1';
      delBtn.style.cursor = delBtn.disabled ? 'not-allowed' : 'pointer';
    }

    // The LIBRARY button stays enabled (browsing is read-only friendly); the
    // per-item add buttons are gated through requireWriteAccess() and a CSS
    // class on the list (re-rendered on subscribe).
    const list = document.getElementById('library-list');
    if (list) list.classList.toggle('readonly', !canEditCanvas());

    const connectBtn = document.getElementById('btn-connect') as HTMLButtonElement | null;
    if (connectBtn) {
      connectBtn.disabled = !canEditCanvas();
      connectBtn.style.opacity = connectBtn.disabled ? '0.55' : '1';
      connectBtn.style.cursor = connectBtn.disabled ? 'not-allowed' : 'pointer';
      connectBtn.title = isDiagramBaseLayer()
        ? 'Relations: open a time layer (baseline is read-only)'
        : !ui.canWrite
          ? 'Read-only session'
          : '';
    }

    const tlNew = document.getElementById('btn-time-layer-new') as HTMLButtonElement | null;
    if (tlNew) {
      tlNew.disabled = !ui.canWrite;
      tlNew.style.opacity = tlNew.disabled ? '0.55' : '1';
      tlNew.style.cursor = tlNew.disabled ? 'not-allowed' : 'pointer';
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
    if (u) u.disabled = !ui.canWrite || !undoManager.canUndo();
    if (r) r.disabled = !ui.canWrite || !undoManager.canRedo();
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
    if (ui.canWrite) return true;
    const lbl = document.getElementById('collab-label');
    if (lbl) lbl.textContent = 'readonly';
    return false;
  }

  function updateRoleBadge(type: string, role: string, mode: string): void {
    const roleEl = document.getElementById('collab-role');
    const modeEl = document.getElementById('collab-mode');
    if (roleEl) roleEl.textContent = `${type}:${role}`;
    if (modeEl) modeEl.textContent = mode;
  }

  async function refreshWhoAmI(room: string): Promise<void> {
    const target = `/whoami/${encodeURIComponent(room)}`;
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
      applyWriteAccessUi();
      updateRoleBadge(payload.principal.type, payload.principal.role, payload.session.mode);
    } catch {
      ui.canWrite = false;
      applyWriteAccessUi();
      updateRoleBadge('unknown', 'unknown', 'unknown');
    }
  }

  function publishIdentity(): void {
    provider?.awareness.setLocalStateField('user', {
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
    if (!container || !provider) return;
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
    const grouped = new Map<ArchAspect, ArchElementType[]>();
    for (const t of ARCHIMATE_NEW_TYPES) {
      const aspect = ARCH_ELEMENT_TYPES[t].aspect;
      const list = grouped.get(aspect) ?? [];
      list.push(t);
      grouped.set(aspect, list);
    }
    for (const aspect of ASPECT_ORDER) {
      const items = grouped.get(aspect);
      if (!items || items.length === 0) continue;
      const groupLabel = document.createElement('div');
      groupLabel.className = 'dropdown-group-label';
      groupLabel.textContent = ASPECT_LABELS[aspect];
      dd.appendChild(groupLabel);
      for (const t of items) {
        const def = ARCH_ELEMENT_TYPES[t];
        const stroke = DEFAULT_ASPECT_PRESENTATION[def.aspect].stroke;
        const kind = DEFAULT_ASPECT_PRESENTATION[def.aspect].kind;
        const item = document.createElement('div');
        item.className = 'dropdown-item';
        item.dataset.type = t;
        const dot = document.createElement('span');
        dot.className = 'dot';
        dot.style.background = stroke;
        const label = document.createElement('span');
        label.textContent = def.label;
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
      const types = ARCHIMATE_NEW_TYPES.filter((t) => ARCH_ELEMENT_TYPES[t].aspect === aspect);
      if (types.length === 0) continue;
      const grp = document.createElement('optgroup');
      grp.label = ASPECT_LABELS[aspect];
      for (const t of types) {
        const opt = document.createElement('option');
        opt.value = t;
        opt.textContent = ARCH_ELEMENT_TYPES[t].label;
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
      opt.textContent = `${t} — ${ARCH_RELATION_TYPES[t].label}`;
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
      opt.textContent = `${t} — ${ARCH_RELATION_TYPES[t].label}`;
      sel.appendChild(opt);
    }
  }

  buildAddNodeDropdown();
  buildEditTypeSelect();
  buildConnectRelationSelect();
  buildEdgeRelationSelect();
  bindSelectionToolbar();

  /* ------------------------------------------------------------------ */
  /* Element Library side panel                                         */
  /* ------------------------------------------------------------------ */

  function aspectColor(aspect: ArchAspect): string {
    return DEFAULT_ASPECT_PRESENTATION[aspect].stroke;
  }

  function elementTypeMeta(type: string): { label: string; color: string; aspect: ArchAspect | null } {
    const def = (ARCH_ELEMENT_TYPES as Record<string, { label: string; aspect: ArchAspect } | undefined>)[type];
    if (def)
      return {
        label: def.label,
        color: DEFAULT_ASPECT_PRESENTATION[def.aspect].stroke,
        aspect: def.aspect,
      };
    return { label: type, color: getCanvasTheme().borderStrong, aspect: null };
  }

  function renderLibrary(): void {
    const list = document.getElementById('library-list');
    const empty = document.getElementById('library-empty');
    if (!list || !empty) return;
    list.classList.toggle('readonly', !ui.canWrite);

    let project;
    try {
      project = archProjectFromYDoc(ydoc);
    } catch {
      list.innerHTML = '';
      empty.hidden = false;
      empty.textContent = 'Library unavailable (project state is transiently invalid).';
      return;
    }
    const activeView = project.views.find((v) => v.id === ui.activeViewId);
    const inViewIds = new Set<string>(activeView?.viewNodes.map((vn) => vn.elementId) ?? []);
    const search = ui.librarySearch.trim().toLowerCase();

    const grouped = new Map<ArchAspect | 'other', typeof project.elements>();
    const matched: typeof project.elements = [];
    for (const el of project.elements) {
      if (search.length > 0 && !el.name.toLowerCase().includes(search) && !el.id.toLowerCase().includes(search)) continue;
      matched.push(el);
    }
    matched.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    for (const el of matched) {
      const meta = elementTypeMeta(el.type);
      const key: ArchAspect | 'other' = meta.aspect ?? 'other';
      const arr = grouped.get(key) ?? [];
      arr.push(el);
      grouped.set(key, arr);
    }

    list.innerHTML = '';
    if (project.elements.length === 0) {
      empty.hidden = false;
      empty.textContent = 'No elements yet — use + NODE to create one.';
      return;
    }
    if (matched.length === 0) {
      empty.hidden = false;
      empty.textContent = `No matches for "${ui.librarySearch}".`;
      return;
    }
    empty.hidden = true;

    const orderedGroups: (ArchAspect | 'other')[] = [...ASPECT_ORDER, 'other'];
    for (const aspect of orderedGroups) {
      const items = grouped.get(aspect);
      if (!items || items.length === 0) continue;
      const groupLabel = document.createElement('div');
      groupLabel.className = 'library-group-label';
      groupLabel.textContent = aspect === 'other' ? 'Other / Legacy' : ASPECT_LABELS[aspect];
      list.appendChild(groupLabel);
      for (const el of items) {
        const meta = elementTypeMeta(el.type);
        const item = document.createElement('button');
        item.className = 'lib-item';
        item.dataset.elementId = el.id;
        item.title = el.id;
        const dot = document.createElement('span');
        dot.className = 'dot';
        dot.style.background = meta.color || aspectColor(aspect === 'other' ? 'business' : aspect);
        const nameEl = document.createElement('span');
        nameEl.className = 'lib-name';
        nameEl.textContent = el.name && el.name.length > 0 ? el.name : el.id;
        const typeEl = document.createElement('span');
        typeEl.className = 'lib-type';
        typeEl.textContent = el.type;
        item.appendChild(dot);
        item.appendChild(nameEl);
        item.appendChild(typeEl);
        const inView = inViewIds.has(el.id);
        if (inView) {
          const tag = document.createElement('span');
          tag.className = 'lib-in-view';
          tag.textContent = 'in view';
          item.appendChild(tag);
          item.disabled = true;
          item.title = `${el.id}\nAlready placed in this view`;
        } else {
          item.addEventListener('click', () => {
            if (!requireWriteAccess() || !canEditCanvas()) return;
            const w = screenToWorld(viewport(), canvas.width / 2, canvas.height / 2);
            const activeTl = getActiveTimeLayerId(ydoc);
            try {
              upsertViewNodePatchInTimeLayer(ydoc, activeTl, ui.activeViewId, el.id, {
                x: w.x,
                y: w.y,
              });
            } catch (err) {
              alert(err instanceof Error ? err.message : String(err));
            }
          });
        }
        list.appendChild(item);
      }
    }
  }

  function syncSidePanels(): void {
    const container = document.getElementById('canvas-container');
    if (!container) return;
    container.classList.toggle('with-library', ui.libraryOpen && !agent.open);
    container.classList.toggle('with-agent', agent.open);
  }

  function setLibraryOpen(open: boolean): void {
    ui.libraryOpen = open;
    const panel = document.getElementById('library-panel');
    if (panel) panel.classList.toggle('open', open);
    for (const id of ['btn-library', 'btn-library-viewbar']) {
      const b = document.getElementById(id);
      if (b) b.classList.toggle('active', open);
    }
    if (open) {
      if (agent.open) setAgentPanelOpen(false);
      renderLibrary();
    }
    syncSidePanels();
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
    });
  }

  /**
   * If the edited node uses a v1 alias type (legacy doc), stash it as a leading
   * disabled option in the type select so the user sees what they have today
   * and can opt into a new ArchiMate type on save.
   */
  function prepareEditTypeSelectForCurrent(currentType: ArchElementType): void {
    const sel = document.getElementById('edit-type') as HTMLSelectElement | null;
    if (!sel) return;
    const isLegacy = LEGACY_ALIAS_TYPES.has(currentType);
    const sentinelId = '__legacy-current-option';
    const existingSentinel = sel.querySelector(`#${sentinelId}`);
    if (existingSentinel) existingSentinel.remove();
    if (isLegacy) {
      const opt = document.createElement('option');
      opt.id = sentinelId;
      opt.value = currentType;
      opt.textContent = `(legacy) ${ARCH_ELEMENT_TYPES[currentType].label}`;
      sel.insertBefore(opt, sel.firstChild);
      sel.value = currentType;
    } else {
      sel.value = currentType;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Node creation                                                      */
  /* ------------------------------------------------------------------ */

  function createNodeOfType(type: ArchElementType): void {
    const w = screenToWorld(viewport(), canvas.width / 2, canvas.height / 2);
    const activeTl = getActiveTimeLayerId(ydoc);
    if (activeTl === 'base') {
      alert('The Base time layer is read-only. Create or select a time layer to add elements.');
      return;
    }
    const id = `el_${Math.random().toString(36).slice(2, 10)}`;
    const element: ArchElement = {
      id,
      type,
      name: 'New',
    };
    try {
      appendElementAddInTimeLayer(ydoc, activeTl, element, ui.activeViewId, {
        elementId: id,
        x: w.x,
        y: w.y,
      });
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
      return;
    }
    let spec: DiagramSpec;
    try {
      spec = diagramSpecFromYDoc(ydoc);
    } catch {
      return;
    }
    const node = spec.nodes.find((n) => (n.archElementId ?? n.id) === id);
    if (node) {
      ui.editingNodeId = node.id;
      openEditPopup(node, canvas.width / 2, canvas.height / 2);
    }
  }

  function createConnectedNode(source: DiagramNode): void {
    const activeTl = getActiveTimeLayerId(ydoc);
    if (activeTl === 'base') {
      alert('The Base time layer is read-only. Create or select a time layer to add elements.');
      return;
    }
    const origin = quickAddNodeOriginWorld(source);
    const id = `el_${Math.random().toString(36).slice(2, 10)}`;
    const type = (source.type in ARCH_ELEMENT_TYPES ? source.type : 'APPLICATION_COMPONENT') as ArchElementType;
    const element: ArchElement = { id, type, name: 'New' };
    const seed: Partial<ViewNode> & { x: number; y: number } = { x: origin.x, y: origin.y };
    if (source.kind !== undefined) seed.kind = source.kind;
    if (source.bodyFill !== undefined) seed.fill = source.bodyFill;
    if (source.strokeColor !== undefined) seed.stroke = source.strokeColor;
    if (source.fontSize !== undefined) seed.fontSize = source.fontSize;
    if (source.width !== undefined) seed.width = source.width;
    if (source.height !== undefined) seed.height = source.height;
    try {
      appendElementAddInTimeLayer(ydoc, activeTl, element, ui.activeViewId, seed);
      const relId = `rel_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      appendRelationAddInTimeLayer(ydoc, activeTl, {
        id: relId,
        type: 'SERVING',
        source: source.archElementId ?? source.id,
        target: id,
      });
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
      return;
    }
    let spec: DiagramSpec;
    try {
      spec = diagramSpecFromYDoc(ydoc);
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
  let toolbarSyncKey = '';

  function hideColorPalette(): void {
    colorPaletteTarget = null;
    const pal = document.getElementById('sel-color-palette');
    if (pal) {
      pal.classList.remove('visible');
      pal.hidden = true;
    }
  }

  function applySelectionViewPatch(patch: Partial<ViewNode>): void {
    const n = selectionChromeNode();
    if (!n) return;
    const syn = parseSyntheticCompositeDiagramId(n.id);
    try {
      if (syn) {
        patchViewCompositeSymbol(ydoc, ui.activeViewId, syn.compositeId, {
          ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
          ...(patch.fill !== undefined ? { fill: patch.fill } : {}),
          ...(patch.stroke !== undefined ? { stroke: patch.stroke } : {}),
        });
        return;
      }
      if (!canEditCanvas()) return;
      const activeTl = getActiveTimeLayerId(ydoc);
      upsertViewNodePatchInTimeLayer(ydoc, activeTl, ui.activeViewId, n.archElementId ?? n.id, patch);
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    }
  }

  function applySelectionType(type: ArchElementType): void {
    const n = selectionChromeNode();
    if (!n || !isSemanticElementNode(n) || !canEditCanvas()) return;
    try {
      upsertElementPatchInTimeLayer(ydoc, getActiveTimeLayerId(ydoc), n.archElementId ?? n.id, { type });
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    }
  }

  function buildSelTypeSelect(): void {
    const sel = document.getElementById('sel-type') as HTMLSelectElement | null;
    if (!sel) return;
    sel.innerHTML = '';
    for (const aspect of ASPECT_ORDER) {
      const types = ARCHIMATE_NEW_TYPES.filter((t) => ARCH_ELEMENT_TYPES[t].aspect === aspect);
      if (types.length === 0) continue;
      const grp = document.createElement('optgroup');
      grp.label = ASPECT_LABELS[aspect];
      for (const t of types) {
        const opt = document.createElement('option');
        opt.value = t;
        opt.textContent = ARCH_ELEMENT_TYPES[t].label;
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
    for (const id of ['sel-flow', 'sel-route-auto', 'sel-route-manual']) {
      const el = document.getElementById(id);
      if (el) el.style.display = on ? 'none' : '';
    }
  }

  function positionToolbar(bar: HTMLElement, left: number, top: number): void {
    const bw = bar.offsetWidth || 280;
    const bh = bar.offsetHeight || 36;
    const maxL = Math.max(8, canvas.offsetWidth - bw - 8);
    bar.style.left = `${Math.min(maxL, Math.max(8, left - bw / 2))}px`;
    bar.style.top = `${Math.max(8, top - bh - 12)}px`;
  }

  function updateSelectionToolbar(vp: ReturnType<typeof viewport>): void {
    const bar = document.getElementById('selection-toolbar');
    if (!bar) return;
    const ratioX = canvas.offsetWidth / (canvas.width || 1);
    const ratioY = canvas.offsetHeight / (canvas.height || 1);
    const edge = singleSelectedEdge();
    if (edge && canEditCanvas()) {
      const ends = edgeEndpoints(edge);
      const offsets = duplicateOffsetMap(ui.spec.edges);
      const path =
        ends &&
        computeEdgePath(edge, ends.src, ends.tgt, vp, offsets.get(edge.id) ?? 0);
      const lx = path ? path.labelX * ratioX : canvas.offsetWidth / 2;
      const ly = path ? path.labelY * ratioY : 40;
      bar.classList.add('visible');
      setToolbarNodeMode(false);
      positionToolbar(bar, lx, ly);
      const flowSel = document.getElementById('sel-flow') as HTMLSelectElement | null;
      const autoBtn = document.getElementById('sel-route-auto');
      const manBtn = document.getElementById('sel-route-manual');
      const manual = edge.routingMode === 'manual';
      autoBtn?.classList.toggle('active', !manual);
      manBtn?.classList.toggle('active', manual);
      const key = `edge:${edge.id}:${edge.flow ?? ''}:${edge.routingMode ?? 'auto'}`;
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
    const fillSw = document.getElementById('sel-fill-swatch');
    const strokeSw = document.getElementById('sel-stroke-swatch');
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
    if (fillSw instanceof HTMLElement) fillSw.style.background = n.bodyFill ?? getCanvasTheme().borderStrong;
    if (strokeSw instanceof HTMLElement) strokeSw.style.background = n.strokeColor ?? getCanvasTheme().borderStrong;
  }

  function openColorPalette(target: 'fill' | 'stroke', anchor: HTMLElement): void {
    const pal = document.getElementById('sel-color-palette');
    if (!pal) return;
    colorPaletteTarget = target;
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
      for (const color of STYLE_SWATCHES) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'swatch-btn';
        b.style.background = color;
        b.title = color;
        b.addEventListener('click', () => {
          if (colorPaletteTarget === 'fill') applySelectionViewPatch({ fill: color });
          else if (colorPaletteTarget === 'stroke') applySelectionViewPatch({ stroke: color });
          hideColorPalette();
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
        applySelectionViewPatch({ kind: v as NodeKind });
      }
    });
    document.getElementById('sel-font')?.addEventListener('change', (ev) => {
      const raw = (ev.target as HTMLSelectElement).value;
      const fontSize = raw === '' ? 13 : Number(raw);
      if (Number.isFinite(fontSize) && fontSize > 0) applySelectionViewPatch({ fontSize });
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
    document.getElementById('sel-route-auto')?.addEventListener('click', () => {
      const edge = singleSelectedEdge();
      if (!edge || !canEditCanvas()) return;
      persistEdgeRoute(edge, { routingMode: null, waypoints: null, routeAnchors: null });
      exitRouteEdit();
    });
    document.getElementById('sel-route-manual')?.addEventListener('click', () => {
      const edge = singleSelectedEdge();
      if (!edge) return;
      enterRouteEdit(edge);
    });
    document.getElementById('sel-color-custom')?.addEventListener('input', (ev) => {
      const v = (ev.target as HTMLInputElement).value;
      if (colorPaletteTarget === 'fill') applySelectionViewPatch({ fill: v });
      else if (colorPaletteTarget === 'stroke') applySelectionViewPatch({ stroke: v });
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
  /* Copy / paste / duplicate                                           */
  /* ------------------------------------------------------------------ */

  type CopiedNodeSeed = Partial<ViewNode> & { x: number; y: number };
  type ClipboardPayload = {
    elements: ArchElement[];
    /** View placement seed by original element id. */
    seeds: Map<string, CopiedNodeSeed>;
    /** Relations whose both endpoints are inside the copied set. */
    relations: ArchRelation[];
  };
  let clipboard: ClipboardPayload | null = null;
  /** Consecutive pastes of the same clipboard cascade by +24px each. */
  let pasteGeneration = 0;

  function copySelection(): boolean {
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
    clipboard = { elements, seeds, relations };
    pasteGeneration = 0;
    return true;
  }

  function freshId(prefix: 'el' | 'rel'): string {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function pasteClipboard(): void {
    if (!clipboard || clipboard.elements.length === 0) return;
    if (!requireWriteAccess()) return;
    if (!canEditCanvas()) {
      alert('The Base time layer is read-only. Select a time layer to paste.');
      return;
    }
    const activeTl = getActiveTimeLayerId(ydoc);
    pasteGeneration += 1;
    const offset = 24 * pasteGeneration;
    const idMap = new Map<string, string>();
    for (const el of clipboard.elements) idMap.set(el.id, freshId('el'));
    try {
      for (const el of clipboard.elements) {
        const newId = idMap.get(el.id)!;
        const seed = clipboard.seeds.get(el.id) ?? { x: 0, y: 0 };
        appendElementAddInTimeLayer(ydoc, activeTl, { ...el, id: newId }, ui.activeViewId, {
          ...seed,
          x: seed.x + offset,
          y: seed.y + offset,
        });
      }
      for (const rel of clipboard.relations) {
        appendRelationAddInTimeLayer(ydoc, activeTl, {
          ...rel,
          id: freshId('rel'),
          source: idMap.get(rel.source)!,
          target: idMap.get(rel.target)!,
        });
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
      return;
    }
    try {
      const spec = diagramSpecFromYDoc(ydoc);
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

  function duplicateSelection(): void {
    const savedClipboard = clipboard;
    const savedGeneration = pasteGeneration;
    if (!copySelection()) return;
    pasteClipboard();
    clipboard = savedClipboard;
    pasteGeneration = savedGeneration;
  }

  function applyEditPopupReadonlyState(): void {
    const ro = ui.editingCompositeContext ? !ui.canWrite : !ui.canWrite || isDiagramBaseLayer();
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

  /* ------------------------------------------------------------------ */
  /* Edit popup                                                         */
  /* ------------------------------------------------------------------ */

  function openEditPopup(node: DiagramNode, screenX: number, screenY: number): void {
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
      prepareEditTypeSelectForCurrent('GROUPING');
      const kindSel = document.getElementById('edit-kind') as HTMLSelectElement;
      if (kindSel) kindSel.value = cs?.kind ?? '';
      (document.getElementById('edit-fill') as HTMLInputElement).value = cs?.fill ?? '';
      (document.getElementById('edit-stroke') as HTMLInputElement).value = cs?.stroke ?? '';
      (document.getElementById('edit-properties') as HTMLTextAreaElement).value = JSON.stringify(
        {
          stroke: cs?.stroke ?? getCanvasTheme().borderStrong,
          fill: cs?.fill ?? 'rgba(30,41,59,0.45)',
        },
        null,
        2,
      );
      const originEl = document.getElementById('edit-origin');
      if (originEl) originEl.textContent = 'Grouping (view composite)';
      const pop = document.getElementById('edit-popup');
      if (pop) {
        pop.style.display = 'block';
        pop.style.left = screenX + 'px';
        pop.style.top = screenY + 'px';
      }
      applyEditPopupReadonlyState();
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
    prepareEditTypeSelectForCurrent(node.type);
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
        const src = lin?.sourceLayerId ?? '—';
        originEl.textContent =
          activeTl === 'base'
            ? `Origin: base · ${kind}`
            : `Origin: layer “${activeTl}” · ${kind} (sourceLayer: ${src})`;
      } catch {
        originEl.textContent = '';
      }
    }
    const pop = document.getElementById('edit-popup');
    if (pop) {
      pop.style.display = 'block';
      pop.style.left = screenX + 'px';
      pop.style.top = screenY + 'px';
    }
    applyEditPopupReadonlyState();
  }

  /* ------------------------------------------------------------------ */
  /* Connect popup with live SVG preview                                */
  /* ------------------------------------------------------------------ */

  function updateConnectFlowPreview(): void {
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
    const style = FLOW_ARROW_STYLES[flow];
    line.setAttribute('stroke', style.color);
    line.setAttribute('stroke-width', String(style.width * 1.5));
    line.setAttribute('stroke-dasharray', style.dash.length ? style.dash.join(',') : '');
    arrow.setAttribute('fill', style.color);
    lbl.textContent = flow;
  }

  function openConnectPopup(screenX: number, screenY: number): void {
    if (!canEditCanvas()) {
      alert(
        'Switch from Base to a time layer to add relations, or join with write access. The baseline layer is read-only.',
      );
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
      pop.style.display = 'block';
      pop.style.left = screenX + 'px';
      pop.style.top = screenY + 'px';
    }
  }

  function updateEdgeFlowPreview(): void {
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
    const style = FLOW_ARROW_STYLES[flow];
    line.setAttribute('stroke', style.color);
    line.setAttribute('stroke-width', String(style.width * 1.5));
    line.setAttribute('stroke-dasharray', style.dash.length ? style.dash.join(',') : '');
    arrow.setAttribute('fill', style.color);
    lbl.textContent = flow;
  }

  function applyEdgePopupReadonlyState(opts: {
    baseReadonly: boolean;
    inheritedReadonly: boolean;
  }): void {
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
    const hideSave = opts.baseReadonly || (!canEditCanvas() && !ui.canWrite);
    if (save) save.style.display = hideSave ? 'none' : 'block';
    if (del) del.style.display = hideSave || !canEditCanvas() ? 'none' : 'block';
  }

  function openEdgePopup(edge: DiagramEdge, screenX: number, screenY: number): void {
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
    const baseReadonly = isDiagramBaseLayer() || !ui.canWrite;
    const sliceOnly = !baseReadonly && isSliceOnlyRelation(ydoc, activeTl, relId);
    const inheritedReadonly = !baseReadonly && !sliceOnly;

    const originEl = document.getElementById('edge-origin');
    if (originEl) {
      if (baseReadonly) {
        originEl.textContent = 'Base layer is read-only — switch to a time layer to edit.';
      } else if (inheritedReadonly) {
        originEl.textContent =
          'Inherited baseline relation — type/label/properties are read-only; flow and path can still change.';
      } else {
        originEl.textContent = `Relation created in layer “${activeTl}”.`;
      }
    }

    applyEdgePopupReadonlyState({ baseReadonly, inheritedReadonly });
    const pop = document.getElementById('edge-popup');
    if (pop) {
      pop.style.display = 'block';
      pop.style.left = screenX + 'px';
      pop.style.top = screenY + 'px';
    }
  }

  function closeEdgePopup(): void {
    const pop = document.getElementById('edge-popup');
    if (pop) pop.style.display = 'none';
    ui.editingEdgeId = null;
  }

  function deleteEdgeById(edgeId: string): void {
    if (!canEditCanvas()) return;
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
      alert(err instanceof Error ? err.message : String(err));
      return;
    }
    ui.selected.delete(edgeId);
    if (ui.routeEdit?.edgeId === edgeId) exitRouteEdit();
    closeEdgePopup();
    ui.dirty = true;
  }

  /* ------------------------------------------------------------------ */
  /* View bar                                                           */
  /* ------------------------------------------------------------------ */

  function renderViewBar(): void {
    const sel = document.getElementById('view-select') as HTMLSelectElement | null;
    if (!sel) return;
    sel.innerHTML = '';
    for (const v of ui.viewList) {
      const opt = document.createElement('option');
      opt.value = v.id;
      opt.textContent = `${v.name}  (${v.id})`;
      sel.appendChild(opt);
    }
    sel.value = ui.activeViewId;
    updateRoutingButton();
    applyWriteAccessUi();
  }

  function updateRoutingButton(): void {
    const btn = document.getElementById('btn-routing');
    if (!btn) return;
    const routing = getViewEdgeRouting(ydoc, ui.activeViewId);
    btn.classList.toggle('active', routing === 'orthogonal');
    btn.textContent = routing === 'orthogonal' ? 'ELBOW' : 'CURVE';
  }

  function renderTimeLayerBar(): void {
    const host = document.getElementById('time-layer-buttons');
    if (!host) return;
    host.innerHTML = '';
    const mkBtn = (id: string, label: string, active: boolean, onClick: () => void): void => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-sm' + (active ? ' active' : '');
      b.textContent = label;
      b.addEventListener('click', onClick);
      host.appendChild(b);
    };
    mkBtn('base', 'Base', ui.activeTimeLayerId === 'base', () => {
      if (!requireWriteAccess()) return;
      setActiveTimeLayerId(ydoc, 'base');
    });
    for (const tl of ui.timeLayers) {
      const eye = document.createElement('button');
      eye.type = 'button';
      eye.className = 'btn btn-sm';
      eye.textContent = tl.visible ? 'on' : 'off';
      eye.title = tl.visible ? 'Click to hide slice from stack' : 'Click to show slice';
      eye.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (!requireWriteAccess()) return;
        setTimeLayerVisibleInYDoc(ydoc, tl.id, !tl.visible);
      });
      host.appendChild(eye);
      mkBtn(tl.id, tl.label, ui.activeTimeLayerId === tl.id, () => {
        if (!requireWriteAccess()) return;
        setActiveTimeLayerId(ydoc, tl.id);
      });
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn btn-sm';
      del.textContent = '×';
      del.title = `Delete time layer “${tl.label}”`;
      del.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (!requireWriteAccess()) return;
        if (
          !window.confirm(
            `Delete time layer "${tl.label}"?\n\nRemoves all deltas in this slice. The baseline project is unchanged.`,
          )
        ) {
          return;
        }
        try {
          deleteTimeLayerFromYDoc(ydoc, tl.id);
        } catch (err) {
          alert(err instanceof Error ? err.message : String(err));
        }
      });
      host.appendChild(del);
    }
    const hint = document.getElementById('time-layer-hint');
    if (hint) {
      hint.textContent =
        ui.activeTimeLayerId === 'base'
          ? 'Baseline is read-only — select a time layer to edit'
          : ui.compareMode !== 'none'
            ? `Layer “${ui.activeTimeLayerId}” · faint ghost = ${ui.compareMode === 'base' ? 'baseline' : 'previous slice'}`
            : `Overrides go to “${ui.activeTimeLayerId}”`;
    }
    const cmp = document.getElementById('compare-mode-select') as HTMLSelectElement | null;
    if (cmp) cmp.value = ui.compareMode;
    applyWriteAccessUi();
    renderCompareOutput();
    syncCanvasTopToToolbar();
  }

  function renderCompareOutput(): void {
    const out = document.getElementById('compare-output');
    if (!out) return;
    if (ui.compareMode === 'none' || ui.activeTimeLayerId === 'base') {
      out.style.display = 'none';
      out.textContent = '';
      syncCanvasTopToToolbar();
      return;
    }
    try {
      const project = archProjectFromYDoc(ydoc);
      const lines = summarizeTimeLayerCompare(project, ui.activeTimeLayerId, ui.compareMode);
      out.style.display = 'block';
      out.textContent = lines.join('\n');
    } catch {
      out.style.display = 'none';
    }
    syncCanvasTopToToolbar();
  }

  /* ------------------------------------------------------------------ */
  /* Generic modal helpers                                              */
  /* ------------------------------------------------------------------ */

  function openTextModal(opts: {
    title: string;
    initial?: string;
    hint?: string;
    onConfirm: (value: string) => void;
  }): void {
    const overlay = document.getElementById('text-modal');
    if (!overlay) return;
    const titleEl = document.getElementById('text-modal-title');
    const hintEl = document.getElementById('text-modal-hint');
    const input = document.getElementById('text-modal-input') as HTMLInputElement;
    const confirmBtn = document.getElementById('text-modal-confirm');
    const cancelBtn = document.getElementById('text-modal-cancel');
    if (titleEl) titleEl.textContent = opts.title;
    if (hintEl) {
      if (opts.hint) {
        hintEl.textContent = opts.hint;
        hintEl.style.display = 'block';
      } else {
        hintEl.style.display = 'none';
      }
    }
    input.value = opts.initial ?? '';
    overlay.style.display = 'flex';
    setTimeout(() => input.focus(), 0);

    function close(): void {
      overlay!.style.display = 'none';
      confirmBtn?.removeEventListener('click', onConfirm);
      cancelBtn?.removeEventListener('click', onCancel);
      input.removeEventListener('keydown', onKey);
    }
    function onConfirm(): void {
      const value = input.value.trim();
      if (value.length === 0) return;
      close();
      opts.onConfirm(value);
    }
    function onCancel(): void {
      close();
    }
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Enter') onConfirm();
      else if (e.key === 'Escape') onCancel();
    }
    confirmBtn?.addEventListener('click', onConfirm);
    cancelBtn?.addEventListener('click', onCancel);
    input.addEventListener('keydown', onKey);
  }

  function openConfirmModal(opts: {
    title: string;
    body: string;
    onConfirm: () => void;
  }): void {
    const overlay = document.getElementById('confirm-modal');
    if (!overlay) return;
    const titleEl = document.getElementById('confirm-modal-title');
    const bodyEl = document.getElementById('confirm-modal-body');
    const confirmBtn = document.getElementById('confirm-modal-confirm');
    const cancelBtn = document.getElementById('confirm-modal-cancel');
    if (titleEl) titleEl.textContent = opts.title;
    if (bodyEl) bodyEl.textContent = opts.body;
    overlay.style.display = 'flex';
    function close(): void {
      overlay!.style.display = 'none';
      confirmBtn?.removeEventListener('click', onOk);
      cancelBtn?.removeEventListener('click', onCancel);
    }
    function onOk(): void {
      close();
      opts.onConfirm();
    }
    function onCancel(): void {
      close();
    }
    confirmBtn?.addEventListener('click', onOk);
    cancelBtn?.addEventListener('click', onCancel);
  }

  /* ------------------------------------------------------------------ */
  /* Subscriptions                                                      */
  /* ------------------------------------------------------------------ */

  applyWriteAccessUi();
  wireIdentity();

  const unsubDiagram = subscribeDiagram(ydoc, ({ spec, ghostUnderlay, positionGhosts }) => {
    ui.spec = {
      nodes: Array.isArray(spec.nodes) ? spec.nodes : [],
      edges: Array.isArray(spec.edges) ? spec.edges : [],
    };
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
    if (ui.libraryOpen) renderLibrary();
  });

  const unsubViews = subscribeViews(ydoc, (views, activeId) => {
    ui.viewList = views;
    ui.activeViewId = activeId;
    renderViewBar();
    updateBadge();
    if (ui.libraryOpen) renderLibrary();
  });

  const unsubProjectName = subscribeProjectName(ydoc, (name) => {
    ui.projectName = name;
    const badge = document.getElementById('project-badge');
    if (badge) badge.textContent = name;
  });

  const unsubTimeLayers = subscribeTimeLayers(ydoc, (state) => {
    ui.timeLayers = state.layers;
    ui.activeTimeLayerId = state.activeTimeLayerId;
    ui.compareMode = state.compareMode;
    renderTimeLayerBar();
  });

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
              alert(err instanceof Error ? err.message : String(err));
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
    if (!provider) return;
    const vp = viewport();
    forEachAwarenessState((raw, clientId) => {
      const aState = raw as {
        user?: { name: string; color: string };
        cursor?: { x: number; y: number };
      };
      if (clientId === ydoc.clientID) return;
      if (!aState.cursor || !aState.user) return;
      const sc = worldToScreen(vp, aState.cursor.x, aState.cursor.y);
      c.fillStyle = aState.user.color ?? getCanvasTheme().textPrimary;
      c.beginPath();
      c.arc(sc.x, sc.y, 5, 0, Math.PI * 2);
      c.fill();
      c.font = `bold ${11 * vp.scale}px "IBM Plex Mono", monospace`;
      c.fillStyle = aState.user.color ?? getCanvasTheme().textPrimary;
      c.fillText(aState.user.name, sc.x + 10, sc.y - 6);
    });
  }

  function drawConnectPreview(): void {
    if (!ui.connectPreview) return;
    const src = ui.spec.nodes.find((n) => n.id === ui.connectPreview!.startNodeId);
    if (!src) return;
    const vp = viewport();
    const source = worldToScreen(vp, getNodeCenter(src).x, getNodeCenter(src).y);
    c.strokeStyle = getCanvasTheme().selection;
    c.lineWidth = 2 * vp.scale;
    c.setLineDash([6 * vp.scale, 4 * vp.scale]);
    c.beginPath();
    c.moveTo(source.x, source.y);
    c.lineTo(ui.connectPreview.endX, ui.connectPreview.endY);
    c.stroke();
    c.setLineDash([]);
  }

  function drawAlignmentGuides(vp: ReturnType<typeof viewport>): void {
    if (!ui.guides) return;
    c.save();
    c.strokeStyle = getCanvasTheme().brandSignal;
    c.lineWidth = 1;
    c.setLineDash([4, 4]);
    for (const gx of ui.guides.v) {
      const s = worldToScreen(vp, gx, 0);
      c.beginPath();
      c.moveTo(s.x, 0);
      c.lineTo(s.x, canvas.height);
      c.stroke();
    }
    for (const gy of ui.guides.h) {
      const s = worldToScreen(vp, 0, gy);
      c.beginPath();
      c.moveTo(0, s.y);
      c.lineTo(canvas.width, s.y);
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

  /** Agent panel state used by loop()'s proposal preview; full wiring lives below. */
  const agent = {
    open: false,
    enabled: true,
    running: false,
    abort: null as AbortController | null,
    proposal: null as ArchProject | null,
    proposalSpec: null as DiagramSpec | null,
    previewOn: true,
    assistantEl: null as HTMLElement | null,
    assistantText: '',
    sessionId: crypto.randomUUID(),
    modelId: null as string | null,
  };

  function loop(): void {
    if (ui.dirty) {
      const vp = viewport();
      renderDiagram(c, canvas.width, canvas.height, ui.spec, vp, ui.selected, {
        showGrid: ui.showGrid,
        showLegend: ui.showLegend,
        ghostUnderlay:
          agent.previewOn && agent.proposalSpec ? agent.proposalSpec : ui.ghostUnderlay,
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
        c.strokeStyle = getCanvasTheme().selection;
        c.setLineDash([4, 4]);
        c.lineWidth = 1;
        c.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
        c.setLineDash([]);
        c.restore();
      }
      drawResizeHandles(c, vp);
      drawQuickAddGhost(c, vp);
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
    ctx.strokeStyle = getCanvasTheme().handle;
    ctx.lineWidth = Math.max(1.5, 1.5 * vp.scale);
    ctx.strokeRect(origin.x, origin.y, w, h);

    ctx.fillStyle = getCanvasTheme().bgSurface;
    ctx.strokeStyle = getCanvasTheme().handle;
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
      ctx.fillStyle = getCanvasTheme().handle;
      ctx.fill();
      ctx.strokeStyle = getCanvasTheme().bgSurface;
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
    ctx.strokeStyle = getCanvasTheme().handle;
    ctx.fillStyle = getCanvasTheme().bgSubtle;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.fillRect(g.x, g.y, nw * vp.scale, nh * vp.scale);
    ctx.strokeRect(g.x, g.y, nw * vp.scale, nh * vp.scale);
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
      return;
    }
    minimapEl.classList.remove('hidden');
    const mctx = minimapEl.getContext('2d');
    if (!mctx) return;
    const W = minimapEl.width;
    const H = minimapEl.height;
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
    renderDiagram(mctx, W, H, ui.spec, minimapVp, new Set(), { showGrid: false, lod: 'simple' });
    // Viewport rectangle of the main canvas.
    const tl = screenToWorld(viewport(), 0, 0);
    const br = screenToWorld(viewport(), canvas.width, canvas.height);
    const a = worldToScreen(minimapVp, tl.x, tl.y);
    const b = worldToScreen(minimapVp, br.x, br.y);
    mctx.save();
    mctx.strokeStyle = getCanvasTheme().selection;
    mctx.lineWidth = 1.5;
    mctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    mctx.restore();
  }

  function minimapPanTo(ev: MouseEvent): void {
    if (!minimapEl || !minimapVp) return;
    const rect = minimapEl.getBoundingClientRect();
    const mx = ((ev.clientX - rect.left) * minimapEl.width) / (rect.width || 1);
    const my = ((ev.clientY - rect.top) * minimapEl.height) / (rect.height || 1);
    const w = screenToWorld(minimapVp, mx, my);
    ui.offsetX = canvas.width / 2 - w.x * ui.scale;
    ui.offsetY = canvas.height / 2 - w.y * ui.scale;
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
    ui.scale = Math.min(Math.max(Math.min(canvas.width / cw, canvas.height / ch), 0.2), 3);
    ui.offsetX = (canvas.width - (maxX + minX + p * 2) * ui.scale) / 2;
    ui.offsetY = (canvas.height - (maxY + minY + p * 2) * ui.scale) / 2;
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
      const elk = new ELK();
      const graph = {
        id: 'root',
        layoutOptions: {
          'elk.algorithm': 'layered',
          'elk.direction': 'RIGHT',
          'elk.spacing.nodeNode': '48',
          'elk.layered.spacing.nodeNodeBetweenLayers': '96',
        },
        children: nodes.map((n) => ({
          id: n.id,
          width: n.width ?? NODE_WIDTH,
          height: n.height ?? NODE_HEIGHT,
        })),
        edges: ui.spec.edges
          .filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target) && e.source !== e.target)
          .map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
      };
      const res = await elk.layout(graph);
      const moves = (res.children ?? [])
        .filter((c) => typeof c.x === 'number' && typeof c.y === 'number')
        .map((c) => ({ id: c.id, x: c.x!, y: c.y! }));
      if (moves.length === 0) return;
      const activeTl = getActiveTimeLayerId(ydoc);
      if (activeTl === 'base') {
        // Single transaction → single undo step.
        yBatchPatchNodePositions(ydoc, moves);
      } else {
        const syntheticMoves = moves.filter((m) => parseSyntheticCompositeDiagramId(m.id) !== null);
        if (syntheticMoves.length > 0) yBatchPatchNodePositions(ydoc, syntheticMoves);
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
          const spec = diagramSpecFromYDoc(ydoc);
          const proj = archProjectFromYDoc(ydoc);
          const v = proj.views.find((x) => x.id === ui.activeViewId);
          for (const cs of v?.compositeSymbols ?? []) {
            if ((cs.layoutMode ?? 'bundle') !== 'frame') continue;
            const rect = frameRectForGroupFromDiagramSpec(spec, cs.memberElementIds, 24);
            if (rect) patchViewCompositeSymbol(ydoc, ui.activeViewId, cs.id, rect);
          }
        } catch {
          /* best-effort */
        }
        fitView();
      });
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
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
    const room = getRoomName();
    void refreshWhoAmI(room);
    connectCollab(room);
    void refreshAgentEnabled();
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
    dragNode: DiagramNode,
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
          alert(err instanceof Error ? err.message : String(err));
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

    if (ui.routeEdit && canEditCanvas()) {
      const re = ui.spec.edges.find((ed) => ed.id === ui.routeEdit!.edgeId);
      const ends = re ? edgeEndpoints(re) : null;
      if (re && ends) {
        const wpHit = hitTestWaypointIndex(re.waypoints ?? [], w.x, w.y, scale);
        if (wpHit !== null) {
          ui.emptyPointerDown = null;
          ui.marqueeWorld = null;
          ui.routeEdit.dragWaypoint = wpHit;
          ui.dirty = true;
          return;
        }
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
          ui.routeEdit.dragWaypoint = inserted.index;
          ui.emptyPointerDown = null;
          ui.marqueeWorld = null;
          ui.dirty = true;
          return;
        }
      }
      const hitSameEdge =
        re &&
        !hitNode &&
        hitTestEdgeAtWorld(ui.spec, viewport(), w.x, w.y)?.id === re.id;
      if (!hitSameEdge) exitRouteEdit();
    }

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
          ui.connectSource = hitNode.id;
          ui.connectSourceHandle = hid;
        } else if (hitNode.id !== ui.connectSource) {
          const srcN = ui.spec.nodes.find((n) => n.id === ui.connectSource);
          const facing = srcN ? facingHandleIds(srcN, hitNode) : { sourceHandle: 'e', targetHandle: 'w' };
          ui.pendingConnectSrc = ui.connectSource;
          ui.pendingConnectTgt = hitNode.id;
          ui.pendingConnectSrcHandle = ui.connectSourceHandle ?? facing.sourceHandle;
          ui.pendingConnectTgtHandle = hid ?? facing.targetHandle;
          openConnectPopup(e.clientX, e.clientY);
        }
      } else {
        ui.connectSource = null;
        ui.connectSourceHandle = null;
        ui.connectPreview = null;
        ui.dirty = true;
      }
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
        ui.routeEdit = { edgeId: hitEdgeEarly.id, dragWaypoint: inserted.index };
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
      ui.edgeBendPending = null;
      if (!ui.selected.has(hitNode.id)) {
        if (!e.shiftKey) ui.selected.clear();
        ui.selected.add(hitNode.id);
      }
      const syn = parseSyntheticCompositeDiagramId(hitNode.id);
      const allowDrag = ui.canWrite && (syn !== null || !isDiagramBaseLayer());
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
        if (canEditCanvas() && !e.altKey) {
          if (hitEdge.routingMode === 'manual') {
            ui.routeEdit = { edgeId: hitEdge.id, dragWaypoint: null };
          }
          ui.edgeBendPending = {
            edgeId: hitEdge.id,
            sx,
            sy,
            wx: w.x,
            wy: w.y,
          };
        }
      } else {
        ui.emptyPointerDown = { sx, sy, wx: w.x, wy: w.y, shift: e.shiftKey };
      }
    }
    ui.dirty = true;
  });

  canvas.addEventListener('mousemove', (e) => {
    const { sx, sy } = canvasPointerFromEvent(e);
    const w = screenToWorld(viewport(), sx, sy);

    if (provider) {
      try {
        provider.awareness.setLocalStateField('cursor', { x: w.x, y: w.y });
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
      if (isDiagramBaseLayer() && !parseSyntheticCompositeDiagramId(ui.draggingNode.id)) {
        ui.dragging = false;
        ui.draggingNode = null;
        ui.dragFrameNodeId = null;
        return;
      }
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
            yBatchPatchNodePositions(ydoc, syntheticMoves);
          } else {
            for (const m of syntheticMoves) {
              const synParsed = parseSyntheticCompositeDiagramId(m.id);
              if (!synParsed || synParsed.viewId !== ui.activeViewId) continue;
              if (synParsed.mode === 'frame') {
                applyFrameCompositeMoveInTimeLayer(ydoc, ui.activeViewId, activeTl, synParsed, m.x, m.y);
              } else {
                yBatchPatchNodePositions(ydoc, [m]);
              }
            }
          }
        }
        if (activeTl === 'base' && elementMoves.length > 0) {
          yBatchPatchNodePositions(ydoc, elementMoves);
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

    if (ui.edgeBendPending && canEditCanvas()) {
      const pend = ui.edgeBendPending;
      if (Math.hypot(sx - pend.sx, sy - pend.sy) > 6) {
        const edge = ui.spec.edges.find((ed) => ed.id === pend.edgeId);
        const ends = edge ? edgeEndpoints(edge) : null;
        if (edge && ends) {
          const existing =
            edge.routingMode === 'manual' && (edge.waypoints?.length ?? 0) > 0
              ? edge.waypoints!
              : [];
          const inserted = insertWaypointOnRoute(
            ends.src,
            ends.tgt,
            existing,
            w.x,
            w.y,
            edge.sourceHandle,
            edge.targetHandle,
          );
          persistEdgeRoute(edge, {
            routingMode: 'manual',
            waypoints: inserted.waypoints,
            routeAnchors: currentRouteAnchors(
              ends.src,
              ends.tgt,
              edge.sourceHandle,
              edge.targetHandle,
            ),
          });
          ui.routeEdit = { edgeId: edge.id, dragWaypoint: inserted.index };
          ui.edgeBendPending = null;
          canvas.style.cursor = 'grabbing';
          ui.dirty = true;
          return;
        }
        ui.edgeBendPending = null;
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
        openConnectPopup(e.clientX, e.clientY);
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
    if (ui.routeEdit) ui.routeEdit.dragWaypoint = null;
    ui.edgeBendPending = null;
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
            diagramSpecFromYDoc(ydoc),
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
    if (el) el.style.display = 'none';
    ui.contextMenu = null;
  }

  function showContextMenu(screenX: number, screenY: number, kind: 'node' | 'edge', id: string): void {
    const menu = document.getElementById('context-menu');
    if (!menu) return;
    ui.contextMenu = { screenX, screenY, kind, id };
    const edBtn = menu.querySelector('[data-action="edit"]') as HTMLButtonElement | null;
    if (edBtn) edBtn.hidden = false;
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
    menu.style.display = 'block';
    menu.style.left = `${screenX}px`;
    menu.style.top = `${screenY}px`;
  }

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!ui.canWrite) return;
    hideContextMenu();
    const { sx, sy } = canvasPointerFromEvent(e);
    const w = screenToWorld(viewport(), sx, sy);
    if (ui.routeEdit && canEditCanvas()) {
      const re = ui.spec.edges.find((ed) => ed.id === ui.routeEdit!.edgeId);
      if (re) {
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
        openEditPopup(n, screenX, screenY);
      }
      return;
    }
    if (action === 'edit' && kind === 'edge') {
      const ed = ui.spec.edges.find((x) => x.id === id);
      if (ed) openEdgePopup(ed, screenX, screenY);
      return;
    }
    if (action === 'duplicate' && kind === 'node') {
      if (!ui.selected.has(id)) {
        ui.selected.clear();
        ui.selected.add(id);
      }
      duplicateSelection();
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
        const rect = frameRectForGroupFromDiagramSpec(ui.spec, cs.memberElementIds, 24);
        if (!rect) return;
        patchViewCompositeSymbol(ydoc, ui.activeViewId, syn.compositeId, rect);
        ui.dirty = true;
      } catch (err) {
        alert(err instanceof Error ? err.message : String(err));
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
        alert(err instanceof Error ? err.message : String(err));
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
        alert(err instanceof Error ? err.message : String(err));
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
          alert(err instanceof Error ? err.message : String(err));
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
        alert(err instanceof Error ? err.message : String(err));
      }
      return;
    }
    if (action === 'delete' && kind === 'edge') {
      deleteEdgeById(id);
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
      const factor = e.deltaY > 0 ? 0.9 : 1.1;
      const ns = Math.min(Math.max(ui.scale * factor, 0.2), 3);
      const wb = screenToWorld(viewport(), mx, my);
      ui.offsetX = mx - wb.x * ns;
      ui.offsetY = my - wb.y * ns;
      ui.scale = ns;
      ui.dirty = true;
    },
    { passive: false },
  );

  canvas.addEventListener('dblclick', (e) => {
    if (!ui.canWrite) return;
    const { sx, sy } = canvasPointerFromEvent(e);
    const w = screenToWorld(viewport(), sx, sy);
    const hn = hitTestNodeAtWorld(ui.spec, w.x, w.y);
    if (hn) {
      ui.editingNodeId = hn.id;
      openEditPopup(hn, e.clientX, e.clientY);
      return;
    }
    const he = hitTestEdgeAtWorld(ui.spec, viewport(), w.x, w.y);
    if (he) openEdgePopup(he, e.clientX, e.clientY);
  });

  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.code === 'KeyZ') {
      e.preventDefault();
      if (e.shiftKey) runRedo();
      else runUndo();
      return;
    }
    if (mod && e.code === 'KeyY') {
      e.preventDefault();
      runRedo();
      return;
    }
    if (mod && e.code === 'KeyC') {
      if (copySelection()) e.preventDefault();
      return;
    }
    if (mod && e.code === 'KeyV') {
      if (clipboard) {
        e.preventDefault();
        pasteClipboard();
      }
      return;
    }
    if (mod && e.code === 'KeyD') {
      e.preventDefault();
      duplicateSelection();
      return;
    }
    if (mod && e.shiftKey && e.code === 'KeyG') {
      e.preventDefault();
      ungroupSelectedFrames();
      return;
    }
    if (mod && e.code === 'KeyG') {
      e.preventDefault();
      createGroupFromSelection();
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      ui.spaceDown = true;
      canvas.style.cursor = 'grab';
    }
    if (e.code === 'Delete' || e.code === 'Backspace') {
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
            if (!inBaseline) {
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
            if (isSliceOnlyRelation(ydoc, activeTl, relId)) {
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
    if (e.code === 'Escape') {
      ui.selected.clear();
      ui.connectSource = null;
      ui.connectSourceHandle = null;
      ui.connectPreview = null;
      ui.marqueeWorld = null;
      ui.emptyPointerDown = null;
      ui.edgeBendPending = null;
      exitRouteEdit();
      hideContextMenu();
      closeEdgePopup();
      document.getElementById('edit-popup')!.style.display = 'none';
      document.getElementById('connect-popup')!.style.display = 'none';
      ui.editingCompositeContext = null;
      ui.editingNodeId = null;
      ui.dirty = true;
    }
    if (e.code === 'KeyF') fitView();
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
    setZoomAt(ui.scale * 1.2, canvas.width / 2, canvas.height / 2);
  });
  document.getElementById('btn-zoom-out')?.addEventListener('click', () => {
    setZoomAt(ui.scale / 1.2, canvas.width / 2, canvas.height / 2);
  });
  document.getElementById('zoom-label')?.addEventListener('click', () => {
    setZoomAt(1, canvas.width / 2, canvas.height / 2);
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

  document.getElementById('btn-routing')?.addEventListener('click', () => {
    if (!requireWriteAccess()) return;
    const next = getViewEdgeRouting(ydoc, ui.activeViewId) === 'orthogonal' ? 'curved' : 'orthogonal';
    try {
      setViewEdgeRouting(ydoc, ui.activeViewId, next);
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
      return;
    }
    updateRoutingButton();
    ui.dirty = true;
  });

  document.getElementById('btn-legend')?.addEventListener('click', () => {
    ui.showLegend = !ui.showLegend;
    document.getElementById('btn-legend')?.classList.toggle('active', ui.showLegend);
    ui.dirty = true;
  });

  document.getElementById('btn-minimap')?.addEventListener('click', () => {
    ui.showMinimap = !ui.showMinimap;
    document.getElementById('btn-minimap')?.classList.toggle('active', ui.showMinimap);
    ui.dirty = true;
    renderMinimap();
  });

  document.getElementById('btn-auto-layout')?.addEventListener('click', () => {
    void runAutoLayout();
  });

  document.getElementById('btn-select')?.addEventListener('click', () => {
    ui.mode = 'select';
    document.getElementById('btn-select')?.classList.add('active');
    document.getElementById('btn-connect')?.classList.remove('active');
    ui.connectSource = null;
    ui.connectPreview = null;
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
      alert(err instanceof Error ? err.message : String(err));
      return;
    }
    const { memberIds, memberCompositeIds } = collectGroupSelectionMembers(
      project,
      ui.activeViewId,
      ui.spec,
      ui.selected,
    );
    if (memberIds.length === 0 && memberCompositeIds.length === 0) {
      alert('Select at least one element or frame on the canvas.');
      return;
    }
    const pad = 24;
    const onSlice = !isDiagramBaseLayer();
    const frameRect = frameRectForGroupFromDiagramSpec(ui.spec, memberIds, pad, memberCompositeIds);
    if (frameRect === undefined) {
      alert(
        'Could not compute a frame from the current canvas layout. Select elements that are visible on this layer.',
      );
      return;
    }
    const sliceOpts = onSlice
      ? { timeLayerScopeId: ui.activeTimeLayerId, frameRect }
      : { frameRect };
    try {
      createFrameCompositeFromSelection(ydoc, ui.activeViewId, memberIds, {
        label: 'Group',
        padding: pad,
        ...(memberCompositeIds.length > 0 ? { memberCompositeIds } : {}),
        ...sliceOpts,
      });
      ui.selected.clear();
      ui.dirty = true;
      requestPersistToDisk();
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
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
        alert(err instanceof Error ? err.message : String(err));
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
      alert('Select a single grouping frame.');
      return;
    }
    const id = [...ui.selected][0]!;
    const n = ui.spec.nodes.find((x) => x.id === id);
    const g = n?.type === 'GROUPING' ? parseSyntheticCompositeDiagramId(n.id) : null;
    if (g?.mode !== 'frame') {
      alert('Select one grouping frame (dashed underlay) to promote.');
      return;
    }
    if (
      !confirm(
        'Collapse this grouping into a single domain aggregate? Member shapes will be removed from this view (model elements are kept).',
      )
    ) {
      return;
    }
    try {
      promoteFrameCompositeToDomainBundle(ydoc, ui.activeViewId, g.compositeId);
      ui.selected.clear();
      ui.dirty = true;
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    }
  });

  document.getElementById('btn-add-node')?.addEventListener('click', (e) => {
    if (!requireWriteAccess() || !canEditCanvas()) return;
    e.stopPropagation();
    const d = document.getElementById('node-type-dropdown');
    if (d) d.style.display = d.style.display === 'block' ? 'none' : 'block';
  });

  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (!t.closest('#btn-add-node') && !t.closest('#node-type-dropdown')) {
      const d = document.getElementById('node-type-dropdown');
      if (d) d.style.display = 'none';
    }
  });

  /* ------------------------------------------------------------------ */
  /* Library panel toggle + search                                      */
  /* ------------------------------------------------------------------ */

  function bindLibraryToggle(id: string): void {
    document.getElementById(id)?.addEventListener('click', () => {
      setLibraryOpen(!ui.libraryOpen);
    });
  }
  bindLibraryToggle('btn-library');
  bindLibraryToggle('btn-library-viewbar');

  document.getElementById('library-close')?.addEventListener('click', () => {
    setLibraryOpen(false);
  });

  document.getElementById('library-search')?.addEventListener('input', (e) => {
    ui.librarySearch = (e.target as HTMLInputElement).value;
    renderLibrary();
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
        alert(err instanceof Error ? err.message : String(err));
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
          domainLabel: titleVal.trim() || 'Group',
          documentation: descVal.trim() || undefined,
          ...(stroke !== undefined ? { stroke } : {}),
          ...(fill !== undefined ? { fill } : {}),
        });
      } catch (err) {
        alert(err instanceof Error ? err.message : String(err));
        return;
      }
      document.getElementById('edit-popup')!.style.display = 'none';
      ui.editingCompositeContext = null;
      ui.editingNodeId = null;
      return;
    }
    if (isDiagramBaseLayer()) return;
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
      alert(err instanceof Error ? err.message : String(err));
      return;
    }
    if (!typeVal || !(typeVal in ARCH_ELEMENT_TYPES)) {
      alert('Pick a type from the list');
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
      alert(err instanceof Error ? err.message : String(err));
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
      alert('This element is marked for removal in this slice.');
      return;
    }

    const tagsEq =
      JSON.stringify([...(baseEl?.tags ?? [])].sort()) === JSON.stringify([...tagsVal].sort());
    const propsEq = JSON.stringify(baseEl?.properties ?? {}) === JSON.stringify(props);
    const nameEq = (titleVal.trim() || semId) === (baseEl?.name ?? semId);
    const descEq = descVal === (baseEl?.description ?? '');
    const typeEq = typeVal === baseEl?.type;

    try {
      if (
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
      alert(err instanceof Error ? err.message : String(err));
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
        alert(err instanceof Error ? err.message : String(err));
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
      alert(err instanceof Error ? err.message : String(err));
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

  /* ------------------------------------------------------------------ */
  /* Connect popup confirm/cancel + live preview                        */
  /* ------------------------------------------------------------------ */

  document
    .getElementById('connect-relation-type')
    ?.addEventListener('change', updateConnectFlowPreview);
  document
    .getElementById('connect-flow')
    ?.addEventListener('change', updateConnectFlowPreview);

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
        alert(err instanceof Error ? err.message : String(err));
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
          const edge: DiagramEdge = {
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
          yWriteEdge(ydoc, edge);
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
        alert(err instanceof Error ? err.message : String(err));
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
    ?.addEventListener('change', updateEdgeFlowPreview);
  document.getElementById('edge-flow')?.addEventListener('change', updateEdgeFlowPreview);

  document.getElementById('edge-save')?.addEventListener('click', () => {
    if (!requireWriteAccess()) return;
    if (isDiagramBaseLayer()) return;
    if (!ui.editingEdgeId) return;
    const edge = ui.spec.edges.find((e) => e.id === ui.editingEdgeId);
    if (!edge) {
      closeEdgePopup();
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
      alert(err instanceof Error ? err.message : String(err));
      return;
    }

    const activeTl = getActiveTimeLayerId(ydoc);
    const sliceOnly = isSliceOnlyRelation(ydoc, activeTl, relId);
    try {
      if (sliceOnly) {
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
      alert(err instanceof Error ? err.message : String(err));
      return;
    }
    closeEdgePopup();
    ui.dirty = true;
  });

  document.getElementById('edge-delete')?.addEventListener('click', () => {
    if (!ui.editingEdgeId) return;
    deleteEdgeById(ui.editingEdgeId);
  });

  document.getElementById('edge-cancel')?.addEventListener('click', () => {
    closeEdgePopup();
  });

  /* ------------------------------------------------------------------ */
  /* View bar buttons                                                   */
  /* ------------------------------------------------------------------ */

  document.getElementById('view-select')?.addEventListener('change', (e) => {
    if (!requireWriteAccess()) {
      // Restore the dropdown selection because we refused the change.
      (e.target as HTMLSelectElement).value = ui.activeViewId;
      return;
    }
    const next = (e.target as HTMLSelectElement).value;
    if (next && next !== ui.activeViewId) {
      try {
        setActiveViewId(ydoc, next);
      } catch (err) {
        alert(err instanceof Error ? err.message : String(err));
        (e.target as HTMLSelectElement).value = ui.activeViewId;
      }
    }
  });

  document.getElementById('btn-view-new')?.addEventListener('click', () => {
    if (!requireWriteAccess()) return;
    openTextModal({
      title: 'New view',
      hint: 'Name your view (e.g. "Data Flow", "Deployment View").',
      onConfirm: (name) => {
        try {
          const id = createView(ydoc, name);
          setActiveViewId(ydoc, id);
        } catch (err) {
          alert(err instanceof Error ? err.message : String(err));
        }
      },
    });
  });

  document.getElementById('btn-view-rename')?.addEventListener('click', () => {
    if (!requireWriteAccess()) return;
    const current = ui.viewList.find((v) => v.id === ui.activeViewId);
    if (!current) return;
    openTextModal({
      title: 'Rename view',
      initial: current.name,
      onConfirm: (name) => {
        try {
          renameView(ydoc, current.id, name);
        } catch (err) {
          alert(err instanceof Error ? err.message : String(err));
        }
      },
    });
  });

  document.getElementById('btn-view-delete')?.addEventListener('click', () => {
    if (!requireWriteAccess()) return;
    if (ui.viewList.length <= 1) return;
    const current = ui.viewList.find((v) => v.id === ui.activeViewId);
    if (!current) return;
    openConfirmModal({
      title: `Delete view "${current.name}"?`,
      body: 'This removes the layout for this view. Elements and relations stay in the project; their layout in this view is lost.',
      onConfirm: () => {
        try {
          deleteView(ydoc, current.id);
        } catch (err) {
          alert(err instanceof Error ? err.message : String(err));
        }
      },
    });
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
          alert(err instanceof Error ? err.message : String(err));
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
        const project = loadArchProject(text);
        replaceProjectInYDoc(ydoc, project);
      } catch (err) {
        alert(err instanceof Error ? err.message : String(err));
      } finally {
        fileInput.value = '';
      }
    })();
  });

  /* ------------------------------------------------------------------ */
  /* Agent chat panel (side drawer, streaming SSE, preview + apply)     */
  /* ------------------------------------------------------------------ */

  function agentLogEl(): HTMLElement | null {
    return document.getElementById('agent-log');
  }

  function scrollAgentLog(): void {
    const log = agentLogEl();
    if (log) log.scrollTop = log.scrollHeight;
  }

  function agentAddMessage(role: 'user' | 'assistant', text: string): HTMLElement | null {
    const log = agentLogEl();
    if (!log) return null;
    const div = document.createElement('div');
    div.className = `agent-msg ${role}`;
    div.textContent = text;
    log.appendChild(div);
    scrollAgentLog();
    return div;
  }

  function agentAddToolChip(name: string, state: 'call' | 'result' | 'error', summary: string): void {
    const log = agentLogEl();
    if (!log) return;
    const chip = document.createElement('div');
    chip.className = `agent-tool ${state === 'result' ? 'ok' : state === 'error' ? 'fail' : ''}`;
    const label = document.createElement('span');
    label.className = 't-name';
    label.textContent = state === 'call' ? `${name}…` : name;
    chip.appendChild(label);
    if (summary) {
      const sum = document.createElement('span');
      sum.textContent = summary;
      chip.appendChild(sum);
    }
    log.appendChild(chip);
    scrollAgentLog();
  }

  function agentSetStatus(text: string): void {
    const el = document.getElementById('agent-status');
    if (el) el.textContent = text;
  }

  function agentSetRunning(running: boolean): void {
    agent.running = running;
    const send = document.getElementById('agent-send') as HTMLButtonElement | null;
    const stop = document.getElementById('agent-stop') as HTMLButtonElement | null;
    const input = document.getElementById('agent-input') as HTMLTextAreaElement | null;
    if (send) {
      send.disabled = running;
      send.style.display = running ? 'none' : '';
    }
    if (stop) stop.style.display = running ? '' : 'none';
    if (input) input.disabled = running;
  }

  function agentShowProposalBar(): void {
    const bar = document.getElementById('agent-proposal-bar');
    const summary = document.getElementById('agent-proposal-summary');
    if (!bar) return;
    if (agent.proposal) {
      bar.classList.add('visible');
      if (summary) {
        summary.textContent = `${agent.proposal.name} — ${agent.proposal.elements.length} elements · ${agent.proposal.relations.length} relations · ${agent.proposal.views.length} views`;
      }
      agentUpdatePreviewToggle();
    } else {
      bar.classList.remove('visible');
    }
  }

  function agentUpdatePreviewToggle(): void {
    const btn = document.getElementById('agent-preview-toggle');
    if (btn) btn.textContent = agent.previewOn ? 'PREVIEW ON' : 'PREVIEW OFF';
  }

  /** Render the proposal as a ghost overlay so the user can compare before applying. */
  function agentBuildPreview(): void {
    agent.proposalSpec = null;
    if (!agent.proposal) {
      ui.dirty = true;
      return;
    }
    try {
      agent.proposalSpec = resolveRenderModel(agent.proposal, ui.activeViewId);
    } catch {
      agent.proposalSpec = null;
    }
    ui.dirty = true;
  }

  function agentSetProposal(project: ArchProject | null): void {
    agent.proposal = project;
    agentBuildPreview();
    agentShowProposalBar();
  }

  function agentApplyProposal(): void {
    if (!agent.proposal) return;
    if (!requireWriteAccess()) return;
    replaceProjectInYDoc(ydoc, agent.proposal);
    ui.selected.clear();
    agentSetProposal(null);
    agentSetStatus('Applied. Undo with Ctrl+Z.');
    agentAddMessage('assistant', 'Applied the proposed diagram to the room. (Undo with Ctrl+Z.)');
    fitView();
  }

  function agentDiscardProposal(): void {
    agentSetProposal(null);
    agentSetStatus('');
  }

  function selectedElementIdsForAgent(): string[] {
    const ids: string[] = [];
    for (const id of ui.selected) {
      // Synthetic frame/bundle ids are view artifacts, not elements.
      if (parseSyntheticCompositeDiagramId(id) !== null) continue;
      ids.push(id);
    }
    return [...new Set(ids)];
  }

  async function agentSend(): Promise<void> {
    if (!requireWriteAccess() || agent.running) return;
    if (!agent.enabled) {
      agentSetStatus('Agent is not configured on this server.');
      return;
    }
    const input = document.getElementById('agent-input') as HTMLTextAreaElement | null;
    const prompt = input?.value.trim() ?? '';
    if (!prompt) return;
    if (input) input.value = '';

    agentAddMessage('user', prompt);
    agent.assistantText = '';
    agent.assistantEl = agentAddMessage('assistant', '');
    agentSetRunning(true);
    agentSetStatus('Queued…');
    agentSetProposal(null);

    const ac = new AbortController();
    agent.abort = ac;

    try {
      const currentProject = archProjectFromYDoc(ydoc);
      const res = await fetch(`${window.location.origin}/api/agent/diagram`, {
        method: 'POST',
        credentials: 'include',
        signal: ac.signal,
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({
          prompt,
          room: getRoomName(),
          currentProject,
          sessionId: agent.sessionId,
          context: {
            activeViewId: ui.activeViewId,
            activeTimeLayerId: getActiveTimeLayerId(ydoc),
            selectedElementIds: selectedElementIdsForAgent(),
          },
        }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      const handleEvent = (line: string): void => {
        const ev = parseAgentSseLine(line);
        if (!ev) return;
        if (ev.type === 'status') {
          if (ev.phase === 'queued') agentSetStatus('Waiting for the previous run…');
          else if (ev.phase === 'running') agentSetStatus('Working…');
          else if (ev.phase === 'done' && !agent.proposal) agentSetStatus(agent.assistantText ? '' : 'Finished.');
        } else if (ev.type === 'text') {
          agent.assistantText += ev.delta;
          if (agent.assistantEl) agent.assistantEl.textContent = agent.assistantText;
          scrollAgentLog();
        } else if (ev.type === 'tool') {
          agentAddToolChip(ev.name, ev.state, ev.summary ?? '');
        } else if (ev.type === 'proposal') {
          agentSetProposal(ev.archProject);
          agentSetStatus('Proposal ready — review the ghost on the canvas, then Apply or Discard.');
        } else if (ev.type === 'error') {
          agentSetStatus(`Error: ${ev.message}`);
          agentAddMessage('assistant', `Error: ${ev.message}`);
        }
      };

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, idx).trim();
          buffer = buffer.slice(idx + 1);
          if (line) handleEvent(line);
        }
      }
      if (buffer.trim()) handleEvent(buffer.trim());
      if (!agent.proposal && !agent.assistantText) {
        agentSetStatus('Finished without a diagram proposal.');
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        agentSetStatus('Stopped.');
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        agentSetStatus(`Error: ${msg}`);
        if (agent.assistantEl) agent.assistantEl.textContent = agent.assistantText || `Error: ${msg}`;
      }
    } finally {
      agentSetRunning(false);
      agent.abort = null;
      agent.assistantEl = null;
      agent.assistantText = '';
    }
  }

  function setAgentPanelOpen(open: boolean): void {
    agent.open = open;
    const panel = document.getElementById('agent-panel');
    if (panel) panel.classList.toggle('open', open);
    document.getElementById('btn-agent')?.classList.toggle('active', open);
    document.getElementById('btn-agent-fab')?.classList.toggle('active', open);
    if (open && ui.libraryOpen) {
      ui.libraryOpen = false;
      document.getElementById('library-panel')?.classList.remove('open');
      for (const id of ['btn-library', 'btn-library-viewbar']) {
        document.getElementById(id)?.classList.remove('active');
      }
    }
    syncSidePanels();
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
    });
    if (open) {
      void refreshAgentEnabled();
      (document.getElementById('agent-input') as HTMLTextAreaElement | null)?.focus();
    }
  }

  async function refreshAgentEnabled(): Promise<void> {
    try {
      const res = await fetch('/api/workspace');
      const data = (await res.json()) as { agentEnabled?: boolean; agentModel?: string | null };
      agent.enabled = Boolean(data.agentEnabled);
      agent.modelId = data.agentModel?.trim() || null;
    } catch {
      agent.enabled = false;
      agent.modelId = null;
    }
    document.getElementById('agent-panel')?.classList.toggle('disabled', !agent.enabled);
    const llm = agent.enabled && agent.modelId ? agent.modelId : 'off';
    const bar = document.getElementById('agent-model-label');
    if (bar) {
      bar.textContent = `llm: ${llm}`;
      bar.title = agent.enabled
        ? `Diagram agent model: ${llm}`
        : 'Diagram agent is not configured (AGENT_MODEL unset)';
    }
    const panel = document.getElementById('agent-panel-model');
    if (panel) panel.textContent = agent.enabled && agent.modelId ? agent.modelId : '';
    if (!agent.enabled) {
      agentSetStatus('');
    }
  }

  document.getElementById('btn-agent')?.addEventListener('click', () => {
    if (!requireWriteAccess()) return;
    setAgentPanelOpen(!agent.open);
  });
  document.getElementById('btn-agent-fab')?.addEventListener('click', () => {
    if (!requireWriteAccess()) return;
    setAgentPanelOpen(!agent.open);
  });
  document.getElementById('agent-close')?.addEventListener('click', () => setAgentPanelOpen(false));
  document.getElementById('agent-send')?.addEventListener('click', () => void agentSend());
  document.getElementById('agent-stop')?.addEventListener('click', () => agent.abort?.abort());
  document.getElementById('agent-apply')?.addEventListener('click', () => agentApplyProposal());
  document.getElementById('agent-discard')?.addEventListener('click', () => agentDiscardProposal());
  document.getElementById('agent-preview-toggle')?.addEventListener('click', () => {
    agent.previewOn = !agent.previewOn;
    agentUpdatePreviewToggle();
    ui.dirty = true;
  });
  document.getElementById('agent-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void agentSend();
    }
  });
  document.querySelectorAll('.agent-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const input = document.getElementById('agent-input') as HTMLTextAreaElement | null;
      if (input) {
        input.value = chip.getAttribute('data-prompt') ?? '';
        input.focus();
      }
    });
  });

  /* FIT VIEW + CLEAR */

  document.getElementById('btn-fit')?.addEventListener('click', fitView);

  document.getElementById('btn-clear')?.addEventListener('click', () => {
    if (!requireWriteAccess() || !canEditCanvas()) return;
    document.getElementById('clear-modal')!.style.display = 'flex';
  });

  document.getElementById('clear-confirm')?.addEventListener('click', () => {
    if (!requireWriteAccess() || !canEditCanvas()) return;
    clearActiveView(ydoc, ui.activeViewId);
    ui.selected.clear();
    document.getElementById('clear-modal')!.style.display = 'none';
    ui.dirty = true;
  });

  document.getElementById('clear-cancel')?.addEventListener('click', () => {
    document.getElementById('clear-modal')!.style.display = 'none';
  });

  /* PNG export */
  document.getElementById('btn-export')?.addEventListener('click', () => {
    if (!ui.spec.nodes.length) return;
    const { canvas: ec } = renderDiagramExport(ui.spec, { showLegend: ui.showLegend });
    ec.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${exportBasenameStem()}.png`;
      a.click();
      URL.revokeObjectURL(url);
    });
  });

  function downloadText(text: string, mime: string, filename: string): void {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  /* SVG export — same draw code recorded into an SVG context */
  document.getElementById('btn-export-svg')?.addEventListener('click', () => {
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
        { showGrid: false, showLegend: ui.showLegend },
      );
      downloadText(
        svgCtx.getSerializedSvg(true),
        'image/svg+xml;charset=utf-8',
        `${exportBasenameStem()}.svg`,
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    }
  });

  /* Mermaid flowchart export — active view as text */
  function mermaidFromActiveView(): string {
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

  document.getElementById('btn-export-mermaid')?.addEventListener('click', () => {
    if (!ui.spec.nodes.length) return;
    downloadText(mermaidFromActiveView(), 'text/plain;charset=utf-8', `${exportBasenameStem()}.mmd`);
  });

  /* .archjson export — full ArchProject (all views) */
  document.getElementById('btn-export-archjson')?.addEventListener('click', () => {
    try {
      const project = archProjectFromYDoc(ydoc);
      const text = stringifyArchProject(project);
      const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = archjsonDownloadFilename();
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    }
  });

  /* .md export — left-click: active view only. Shift-click: all views. */
  document.getElementById('btn-export-markdown')?.addEventListener('click', (e) => {
    void (async () => {
      const allViews = (e as MouseEvent).shiftKey === true;
      const baseTitle = `Architecture diagram (${ui.projectName || getRoomName()})`;

      let text: string;
      if (allViews) {
        try {
          const project = archProjectFromYDoc(ydoc);
          text = renderArchProjectToMarkdown(project, { baseTitle });
        } catch (err) {
          alert(err instanceof Error ? err.message : 'Invalid project state');
          return;
        }
      } else {
        let validated: DiagramSpec;
        try {
          validated = revalidateSpec(ui.spec);
        } catch (err) {
          alert(err instanceof Error ? err.message : 'Invalid diagram state');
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
      a.download = markdownDownloadFilename();
      a.click();
      URL.revokeObjectURL(url);
    })();
  });

  window.addEventListener('beforeunload', () => {
    unsubDiagram();
    unsubViews();
    unsubProjectName();
    unsubTimeLayers();
    provider?.destroy();
  });
}

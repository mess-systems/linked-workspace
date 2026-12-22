// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Shared editor state and the CollabContext passed to client modules. The mount
 * function builds one context object from its closure; extracted modules read
 * state through it instead of closing over many separate variables.
 */
import type { Doc as YDoc, UndoManager } from 'yjs';
import type { WebsocketProvider } from 'y-websocket';
import {
  emptyRenderView,
  type ArchElement,
  type ArchElementType,
  type ArchProject,
  type ArchRelation,
  type RenderEdge,
  type RenderNode,
  type RenderView,
  type ViewNode,
} from '@linked-workspace/arch-core';
import type { ResizeCorner } from '@linked-workspace/arch-render';
import type { TimelineApi } from './timeline.js';
import type { ProposalPreviewApi } from './proposal-preview.js';
import {
  emptyEditorLayoutState,
  emptyEditorModelState,
  emptyEditorStyleState,
} from './editor-state.js';

/** Diagram-agent panel state (formerly the inline `agent` closure object). */
export function createAgentState() {
  return {
    open: false,
    enabled: true,
    running: false,
    abort: null as AbortController | null,
    proposal: null as ArchProject | null,
    proposalSpec: null as RenderView | null,
    previewOn: true,
    assistantEl: null as HTMLElement | null,
    assistantText: '',
    sessionId: crypto.randomUUID(),
    modelId: null as string | null,
  };
}
export type AgentState = ReturnType<typeof createAgentState>;

export type CopiedNodeSeed = Partial<ViewNode> & { x: number; y: number };
export type ClipboardPayload = {
  elements: ArchElement[];
  /** View placement seed by original element id. */
  seeds: Map<string, CopiedNodeSeed>;
  /** Relations whose both endpoints are inside the copied set. */
  relations: ArchRelation[];
};

/** Mutable canvas/editor state (formerly the inline `ui` closure object). */
/** lw-chg-025: per-target write affordance returned by the server. */
export type WriteAffordance = {
  allowed: boolean;
  layerKind: 'base' | 'override';
  reasonCode?: string;
};

export function createUiState() {
  return {
    selected: new Set<string>(),
    mode: 'select' as 'select' | 'connect',
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    dragging: false,
    draggingNode: null as RenderNode | null,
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
    /** lw-chg-025: write affordance for the current target layer (from /whoami?layer=). */
    writeAffordance: null as WriteAffordance | null,
    /**
     * lw-chg-032 P9 (ADR-022 step 6): the authoritative editor state, split
     * into three separate states - model (L0 semantic), layout (L1 geometry),
     * style (L2 presentation). `spec` below is the DERIVED composition of
     * these three, refreshed only at the render boundary via applyRenderView
     * (editor-state.ts); see that module for the field classification.
     */
    model: emptyEditorModelState(),
    layout: emptyEditorLayoutState(),
    style: emptyEditorStyleState(),
    spec: emptyRenderView(),
    /** lw-chg-026: bumped on every ui.spec replacement; the minimap records the revision it painted. */
    specRevision: 0,
    activeViewId: 'default',
    viewList: [] as { id: string; name: string }[],
    projectName: 'untitled',
    libraryOpen: false,
    librarySearch: '',
    timeLayers: [] as { id: string; label: string; orderIndex: number; visible: boolean }[],
    activeTimeLayerId: 'base',
    compareMode: 'none' as 'none' | 'base' | 'previous',
    /** Draft banner ghost filter: show the whole proposal or only changed elements. */
    draftFilter: 'all' as 'all' | 'changes',
    ghostUnderlay: null as RenderView | null,
    positionGhosts: [] as RenderNode[],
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
    routeEdit: null as {
      edgeId: string;
      dragWaypoint: number | null;
      /** Waypoints captured when a waypoint drag starts; restored on Escape. */
      dragStartWaypoints?: { x: number; y: number }[];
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
}

export type CollabUiState = ReturnType<typeof createUiState>;

/**
 * Context handed to client modules. Mutable `let` closure values (provider, …)
 * are exposed through getters at the build site so modules always read the live
 * value; stable objects (ui, ydoc, undoManager) are shared by reference.
 */
export interface CollabContext {
  /** lw-chg-026: the ui.specRevision the minimap last painted (same-revision guarantee). */
  readonly minimapRevision: number;
  canvas: HTMLCanvasElement;
  ydoc: YDoc;
  undoManager: UndoManager;
  ui: CollabUiState;
  agent: AgentState;
  wsUrl: string;
  provider: WebsocketProvider | null;
  clipboard: ClipboardPayload | null;
  pasteGeneration: number;
  getRoomName: () => string;
  requestPersistToDisk: () => void;
  viewport: () => { offsetX: number; offsetY: number; scale: number };
  requireWriteAccess: () => boolean;
  canEditCanvas: () => boolean;
  copySelection: () => boolean;
  pasteClipboard: () => void;
  duplicateSelection: () => void;
  prepareEditTypeSelectForCurrent: (currentType: ArchElementType) => void;
  exitRouteEdit: () => void;
  applyEditPopupReadonlyState: () => void;
  openEditPopup: (node: RenderNode, screenX: number, screenY: number) => void;
  updateConnectFlowPreview: () => void;
  openConnectPopup: (screenX: number, screenY: number) => void;
  updateEdgeFlowPreview: () => void;
  applyEdgePopupReadonlyState: (opts: { baseReadonly: boolean; inheritedReadonly: boolean }) => void;
  openEdgePopup: (edge: RenderEdge, screenX: number, screenY: number) => void;
  closeEdgePopup: () => void;
  /** lw-chg-032 P5: inline edge label editor over the canvas (design D). */
  openEdgeLabelEditor: (edge: RenderEdge) => void;
  closeEdgeLabelEditor: () => void;
  /** lw-chg-032 P5 AC-31: editor when editable, read-only dialog with the reason otherwise. */
  openEdgeLabelEditorOrDialog: (edge: RenderEdge, clientX?: number, clientY?: number) => void;
  deleteEdgeById: (edgeId: string) => void;
  fitView: () => void;
  /** Switch the active view locally (per-client; never writes shared Y.Doc meta). */
  selectView: (viewId: string) => void;
  syncSidePanels: () => void;
  openDock: (tab: 'agent' | 'library' | 'inspector' | 'history' | 'proposals') => void;
  closeDock: () => void;
  /** L-06: one patch entry point for selection toolbar + Inspector (one Yjs transaction). */
  applySelectionPatch: (patch: Partial<ViewNode>) => void;
  /** L-06: element-type change for the whole selection (per-element validation). */
  applySelectionTypeForSelection: (type: ArchElementType) => void;
  /** lw-chg-001: element field patch (name, description, documentation, labels, properties) for the whole selection. */
  applySelectionElementPatch: (patch: Partial<{ name: string; description?: string; documentation?: string; tags?: string[]; properties?: Record<string, string> }>) => void;
  /** lw-chg-001 AC-2: relation field patch (label, properties) for the selected edge(s). */
  applySelectionRelationPatch: (patch: { label?: string; properties?: Record<string, string> }) => void;
  /** L-06/A8: open the shared color palette anchored at an element. */
  openColorPalette: (target: 'fill' | 'stroke', anchor: HTMLElement) => void;
  dockTab: () => 'agent' | 'library' | 'inspector' | 'history' | 'proposals' | null;
  setLibraryOpen: (open: boolean) => void;
  renderLibrary: () => void;
  setAgentPanelOpen: (open: boolean) => void;
  refreshAgentEnabled: () => Promise<void>;
  applyWriteAccessUi: () => void;
  syncCanvasTopToToolbar: () => void;
  renderViewBar: () => void;
  updateRoutingButton: () => void;
  renderTimeLayerBar: () => void;
  renderCompareOutput: () => void;
  /** lw-chg-031: local timeline playback (per-client; never writes the shared Y.Doc). */
  timeline: TimelineApi;
  /** lw-chg-033 P1/B1: proposal preview override (per-client; never writes the shared Y.Doc). */
  proposalPreview: ProposalPreviewApi;
}

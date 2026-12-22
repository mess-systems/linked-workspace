// SPDX-License-Identifier: AGPL-3.0-only
export { NODE_HEIGHT, NODE_WIDTH } from './constants.js';
export { renderDiagram, renderProjectView } from './canvas.js';
export type { RenderPresentationOptions } from './canvas.js';
export {
  resolveFlow,
  resolveFlowFromRelationType,
  resolveFlowArrowStyle,
} from './flow.js';
export type { FlowArrowStyle } from './flow.js';
export {
  resolveRenderModel,
  resolveRenderModelForView,
} from './render-view.js';
export type { ResolveRenderModelForViewOptions } from './render-view.js';
export { drawShapeCtx, SHAPES } from './shapes/index.js';
export type { Shape, ShapeDecorateFn, ShapePathFn } from './shapes/index.js';
export { renderDiagramExport, computeDiagramExportLayout } from './export.js';
export type { ExportResult, DiagramExportLayout } from './export.js';
export {
  syncCanvasThemeFromDocument,
  resolveCanvasThemeFromCss,
  resolveLiveCanvasTheme,
  resolvePresentation,
  contrastRatio,
  relativeLuminance,
  LIGHT_CANVAS_THEME,
  DARK_CANVAS_THEME,
  resolveCanvasTheme,
  cloneCanvasTheme,
} from './theme.js';
export type { CanvasTheme, ResolvedPresentation } from './theme.js';
export { drawEdge } from './edges.js';
export { drawNode } from './nodes.js';
export { layoutWrappedText } from './text-layout.js';
export { drawGrid } from './grid.js';
export {
  addEdge,
  addNode,
  bringNodeToFront,
  clearDiagram,
  deleteSelectedShapes,
  removeEdge,
  removeNode,
  updateNode,
} from './state.js';
export type { Viewport } from './viewport.js';
export { getNodeCenter, screenToWorld, worldToScreen, nextZoomStep, ZOOM_STEPS, MIN_ZOOM, MAX_ZOOM } from './viewport.js';
export { alignToDevicePx, cssCanvasSize, deviceBorderWidth, devicePixelRatioOf, halfDeviceOffset } from './device-pixel.js';
export { MIN_LABEL_PX } from './constants.js';
export {
  hitTestEdgeAtWorld,
  hitTestEdgeLabelAtWorld,
  hitTestNodeAtWorld,
  hitTestResizeHandleAtWorld,
} from './hit-test.js';
export { edgeLabelRect, edgeLabelsVisibleAt } from './edge-label.js';
export type { EdgeLabelMeasure, EdgeLabelRect } from './edge-label.js';
export { connectPreviewEndpoints, nearestSidePoint } from './connect-preview.js';
export {
  hitTestConnectPortAtWorld,
  hitTestQuickAddAtWorld,
  hitTestResizeCornerAtWorld,
  quickAddCenterWorld,
  quickAddNodeOriginWorld,
  resizeCornerCentersWorld,
} from './selection-chrome.js';
export type { ConnectPortSide, ResizeCorner } from './selection-chrome.js';
export {
  facingHandleIds,
  handleWorldPoint,
  handlesForNode,
  hitTestHandleAtWorld,
} from './handles.js';
export type { HandleDef, HandleSide } from './handles.js';
export {
  computeEdgePath,
  duplicateOffsetMap,
  duplicateOffsetPx,
  orthogonalWorldPoints,
} from './edge-geometry.js';
export type { EdgePath } from './edge-geometry.js';
// lw-chg-032 P8 (ADR-022 step 5): the EdgeRouter strategy interface, the
// section-F grid router, the router registry and the resolver-level wiring
// that attaches routed geometry to render-model edges (tasks 8.1 + 8.6).
export {
  AUTOMATIC_PORT_CORNER_GUTTER,
  BYPASS_CLEARANCE,
  GRID_ROUTER_ID,
  READABLE_PORT_GAP,
  ROUNDED_CORNER_RADIUS,
  createEdgeRouter,
  routeEdges,
  roundedCornerPath,
} from './edge-router.js';
export type {
  EdgeRouter,
  RoutedEdge,
  RouterEdge,
  RouterEdgeStyle,
  RouterInput,
  RouterNode,
  RouterOptions,
  RouterPoint,
  RouterRect,
  RoundedCornerCommand,
} from './edge-router.js';
export {
  DEFAULT_EDGE_ROUTER_ID,
  attachRoutedEdges,
  listEdgeRouterIds,
  registerEdgeRouter,
  resolveEdgeRouter,
  routeSpecEdges,
  unregisterEdgeRouter,
} from './edge-routing.js';
export {
  currentRouteAnchors,
  fullRoutePoints,
  hitTestSegmentMidIndex,
  hitTestWaypointIndex,
  insertWaypointAtSegment,
  insertWaypointOnRoute,
  isRouteStale,
  orthogonalizePoints,
  orthogonalizedInteriorWaypoints,
  removeWaypoint,
  replaceWaypoint,
  seedWaypointsFromOrthogonal,
  seedWaypointsFromStraight,
  segmentMidpoints,
} from './edge-route.js';
export {
  SNAP_GRID,
  SNAP_MIN_H,
  SNAP_MIN_W,
  SNAP_THRESHOLD_SCREEN_PX,
  collectAlignmentTargets,
  nodeAlignmentLines,
  snapNodePosition,
  snapNodeResize,
  snapWaypoint,
} from './snap-align.js';
export type { AlignmentGuides, SnapAlignNode } from './snap-align.js';
export {
  resolveRenderModelWithTimeLayers,
  computePositionGhostNodes,
  computeCompareGhostRenderView,
  lineageMapsForActiveLayer,
} from './time-layer-resolve.js';
export { FONT_MONO, FONT_SANS } from './fonts.js';
export type { PackIconContext, PackIconImages } from './icon-packs.js';

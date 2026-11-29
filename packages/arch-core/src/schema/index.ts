// SPDX-License-Identifier: AGPL-3.0-only
export {
  archPropertiesSchema,
  diagramSpecSchema,
  diagramSpecToArchProject,
  edgeSchema,
  nodeSchema,
  nodeTypeSchema,
  parseArchJson,
  parseArchJsonValue,
  stringifyArchJson,
} from './diagram-spec.js';
export type { DiagramEdge, DiagramNode, DiagramSpec } from './diagram-spec.js';

export {
  ARCH_ASPECTS,
  ARCH_ELEMENT_SEMANTICS,
  ARCH_ELEMENT_TYPES,
  ARCH_RELATION_TYPES,
  DEFAULT_ASPECT_PRESENTATION,
  EDGE_FLOWS,
  EDGE_ROUTING_MODES,
  EDGE_ROUTINGS,
  NODE_KINDS,
  archElementTypeSchema,
  archRelationTypeSchema,
  aspectForElementType,
  edgeFlowSchema,
  edgeRouteAnchorsSchema,
  edgeRoutingModeSchema,
  edgeRoutingSchema,
  edgeWaypointSchema,
  nodeKindSchema,
  resolveFlowFromRelationType,
  resolveKindFromElementType,
} from './arch-types.js';
export type {
  ArchAspect,
  ArchElementType,
  ArchIcon,
  ArchRelationType,
  EdgeFlow,
  EdgeRouteAnchors,
  EdgeRouting,
  EdgeRoutingMode,
  EdgeWaypoint,
  NodeKind,
} from './arch-types.js';

export {
  ARCH_PROJECT_VERSION,
  DEFAULT_VIEW_ID,
  archElementSchema,
  archProjectSchema,
  archRelationSchema,
  archTimeLayerSchema,
  archViewSchema,
  aspectPresentationSchema,
  containerSchema,
  findView,
  parseArchProject,
  parseArchProjectValue,
  presentationLayerSchema,
  stringifyArchProject,
  timeLayerDeltasBlobSchema,
  timeLayerElementDeltaSchema,
  timeLayerRelationDeltaSchema,
  viewCompositeSymbolSchema,
  viewEdgeSchema,
  viewIds,
  viewLayerPatchSchema,
  viewNodeSchema,
} from './arch-project.js';
export type {
  ArchElement,
  ArchProject,
  ArchRelation,
  ArchTimeLayer,
  ArchView,
  ContainerSpec,
  PresentationLayer,
  TimeLayerDeltasBlob,
  TimeLayerElementDelta,
  TimeLayerRelationDelta,
  ViewCompositeSymbol,
  ViewEdge,
  ViewLayerPatch,
  ViewNode,
} from './arch-project.js';

export {
  composeTimeLayeredProject,
  type ComposeTimeLayersOptions,
  type TimeLayerLineageEntry,
  type TimeLayerLineageKind,
} from './compose-time-layers.js';

export { detectArchJsonVersion, loadArchProject, loadArchProjectValue } from './load.js';

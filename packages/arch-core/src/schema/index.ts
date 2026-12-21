// SPDX-License-Identifier: AGPL-3.0-only
export {
  archPropertiesSchema,
  renderViewSchema,
  edgeSchema,
  nodeSchema,
  nodeTypeSchema,
  validateRenderView,
} from './render-model.js';
export type { RenderEdge, RenderNode, RenderView } from './render-model.js';

export {
  CATALOG_PROPERTIES,
  CATALOG_TYPES,
  catalogDefaultSize,
  propertyAllowedValues,
} from './catalog-meta.js';
export type { CatalogPropertyDef, CatalogRelationRule, CatalogTypeMeta } from './catalog-meta.js';

export {
  ARCH_ASPECTS,
  ARCH_ELEMENT_SEMANTICS,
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
  ARCHJSON_SCHEMA_URI,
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
  sortTimeLayers,
  type ComposeTimeLayersOptions,
  type TimeLayerLineageEntry,
  type TimeLayerLineageKind,
} from './compose-time-layers.js';

export { loadArchProject, loadArchProjectValue } from './load.js';

export { semanticFingerprint } from './semantic-fingerprint.js';

export {
  iconPackEntrySchema,
  iconPackManifestSchema,
  resolvePackIcon,
} from './icon-pack.js';
export type { IconPackEntry, IconPackManifest, LoadedIconPack, PackIconHit } from './icon-pack.js';

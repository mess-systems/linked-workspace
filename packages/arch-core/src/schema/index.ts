// SPDX-License-Identifier: AGPL-3.0-only
export {
  archPropertiesSchema,
  renderViewSchema,
  edgeSchema,
  nodeSchema,
  nodeTypeSchema,
  validateRenderView,
} from '../render-model.js';
export type { RenderEdge, RenderNode, RenderView } from '../render-model.js';

export {
  CATALOG_PROPERTIES,
  CATALOG_TYPES,
  catalogDefaultSize,
  propertyAllowedValues,
} from './catalog-meta.js';
export type { CatalogPropertyDef, CatalogRelationRule, CatalogTypeMeta } from './catalog-meta.js';

export {
  loadTypeCatalog,
  ARCH_ASPECTS,
  ARCH_ELEMENT_SEMANTICS,
  ARCH_RELATION_TYPES,
  EDGE_FLOWS,
  archElementTypeSchema,
  archRelationTypeSchema,
  aspectForElementType,
  edgeFlowSchema,
  resolveFlowFromRelationType,
} from './arch-types.js';
export type {
  ArchAspect,
  ArchElementType,
  ArchRelationType,
  EdgeFlow,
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
  evidenceItemSchema,
  externalRefSchema,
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
} from '../arch-project.js';
export type {
  ArchElement,
  ArchProject,
  ArchRelation,
  ArchTimeLayer,
  ArchView,
  ContainerSpec,
  EvidenceItem,
  ExternalRef,
  PresentationLayer,
  TimeLayerDeltasBlob,
  TimeLayerElementDelta,
  TimeLayerRelationDelta,
  ViewCompositeSymbol,
  ViewEdge,
  ViewLayerPatch,
  ViewNode,
} from '../arch-project.js';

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

// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';

/**
 * Semantic type catalog for the workspace (model layer only).
 *
 * Element `type` strings reference {@link ARCH_ELEMENT_SEMANTICS}: **aspect** (layer)
 * and human **label** only. Shape, stroke, fill, and icons belong to **views**
 * (`viewNodes`, `presentationDefaults`, project `aspectPresentation`), not to the
 * semantic element record — see {@link DEFAULT_ASPECT_PRESENTATION} for diagram defaults.
 *
 * Relation types carry optional default **flow** semantics for arrow styling when a
 * viewEdge omits `flow` (meaning of the relation class, not canvas geometry).
 */

export const ARCH_ASPECTS = ['technology', 'application', 'business', 'motivation'] as const;
export type ArchAspect = (typeof ARCH_ASPECTS)[number];

export const NODE_KINDS = [
  'rect',
  'cylinder',
  'hexagon',
  'document',
  'user_avatar',
  'pipe',
] as const;
export type NodeKind = (typeof NODE_KINDS)[number];
export const nodeKindSchema = z.enum(NODE_KINDS);

export const EDGE_FLOWS = ['read', 'write', 'control', 'data', 'async', 'feedback'] as const;
export type EdgeFlow = (typeof EDGE_FLOWS)[number];
export const edgeFlowSchema = z.enum(EDGE_FLOWS);

/** Edge path style: `curved` = quadratic bezier (default), `orthogonal` = Manhattan elbows. */
export const EDGE_ROUTINGS = ['curved', 'orthogonal'] as const;
export type EdgeRouting = (typeof EDGE_ROUTINGS)[number];
export const edgeRoutingSchema = z.enum(EDGE_ROUTINGS);

/** Auto = computed bezier/orthogonal path; manual = stored interior waypoints. */
export const EDGE_ROUTING_MODES = ['auto', 'manual'] as const;
export type EdgeRoutingMode = (typeof EDGE_ROUTING_MODES)[number];
export const edgeRoutingModeSchema = z.enum(EDGE_ROUTING_MODES);

export const edgeWaypointSchema = z.object({
  x: z.number(),
  y: z.number(),
});
export type EdgeWaypoint = z.infer<typeof edgeWaypointSchema>;

/** Handle positions (world) captured when a manual route was last edited. */
export const edgeRouteAnchorsSchema = z.object({
  sx: z.number(),
  sy: z.number(),
  tx: z.number(),
  ty: z.number(),
});
export type EdgeRouteAnchors = z.infer<typeof edgeRouteAnchorsSchema>;

/** Decorative icon overlaid on rect-kind nodes (presentation layer). */
export type ArchIcon =
  | 'hexagon'
  | 'cylinder'
  | 'stack'
  | 'diamond'
  | 'lightning'
  | 'monitor'
  | 'cloud';

const ARCH_ICON_VALUES = [
  'hexagon',
  'cylinder',
  'stack',
  'diamond',
  'lightning',
  'monitor',
  'cloud',
] as const satisfies readonly ArchIcon[];

export const archIconSchema = z.enum(ARCH_ICON_VALUES);

export type ElementSemanticDef = {
  aspect: ArchAspect;
  label: string;
};

/**
 * Canonical semantic element kinds in the bundled example catalog (business,
 * application and technology layers). Aspects follow those layers;
 * `{@link ARCH_ASPECTS}` still includes `motivation` for presentation defaults only.
 *
 * Also includes **`DOMAIN_AGGREGATE`**, **`GROUPING`** (view symbols) and **legacy alias** types
 * (`SERVICE`, `DATABASE`, …) for older fixtures.
 *
 * No presentation here; alias {@link ARCH_ELEMENT_TYPES} keeps older imports.
 */
export const ARCH_ELEMENT_SEMANTICS = {
  // Business layer — bundled example catalog
  BUSINESS_ACTOR: { aspect: 'business', label: 'Business Actor' },
  BUSINESS_ROLE: { aspect: 'business', label: 'Business Role' },
  BUSINESS_COLLABORATION: { aspect: 'business', label: 'Business Collaboration' },
  BUSINESS_INTERFACE: { aspect: 'business', label: 'Business Interface' },
  BUSINESS_PROCESS: { aspect: 'business', label: 'Business Process' },
  BUSINESS_FUNCTION: { aspect: 'business', label: 'Business Function' },
  BUSINESS_INTERACTION: { aspect: 'business', label: 'Business Interaction' },
  BUSINESS_EVENT: { aspect: 'business', label: 'Business Event' },
  BUSINESS_SERVICE: { aspect: 'business', label: 'Business Service' },
  BUSINESS_OBJECT: { aspect: 'business', label: 'Business Object' },
  CONTRACT: { aspect: 'business', label: 'Contract' },
  REPRESENTATION: { aspect: 'business', label: 'Representation' },
  PRODUCT: { aspect: 'business', label: 'Product' },

  // Application layer — bundled example catalog
  APPLICATION_COMPONENT: { aspect: 'application', label: 'Application Component' },
  APPLICATION_COLLABORATION: { aspect: 'application', label: 'Application Collaboration' },
  APPLICATION_INTERFACE: { aspect: 'application', label: 'Application Interface' },
  APPLICATION_FUNCTION: { aspect: 'application', label: 'Application Function' },
  APPLICATION_INTERACTION: { aspect: 'application', label: 'Application Interaction' },
  APPLICATION_PROCESS: { aspect: 'application', label: 'Application Process' },
  APPLICATION_EVENT: { aspect: 'application', label: 'Application Event' },
  APPLICATION_SERVICE: { aspect: 'application', label: 'Application Service' },
  DATA_OBJECT: { aspect: 'application', label: 'Data Object' },

  // Technology layer — bundled example catalog
  NODE: { aspect: 'technology', label: 'Node' },
  DEVICE: { aspect: 'technology', label: 'Device' },
  SYSTEM_SOFTWARE: { aspect: 'technology', label: 'System Software' },
  TECHNOLOGY_COLLABORATION: { aspect: 'technology', label: 'Technology Collaboration' },
  TECHNOLOGY_INTERFACE: { aspect: 'technology', label: 'Technology Interface' },
  PATH: { aspect: 'technology', label: 'Path' },
  COMMUNICATION_NETWORK: { aspect: 'technology', label: 'Communication Network' },
  TECHNOLOGY_FUNCTION: { aspect: 'technology', label: 'Technology Function' },
  TECHNOLOGY_PROCESS: { aspect: 'technology', label: 'Technology Process' },
  TECHNOLOGY_INTERACTION: { aspect: 'technology', label: 'Technology Interaction' },
  TECHNOLOGY_EVENT: { aspect: 'technology', label: 'Technology Event' },
  TECHNOLOGY_SERVICE: { aspect: 'technology', label: 'Technology Service' },
  ARTIFACT: { aspect: 'technology', label: 'Artifact' },
  EQUIPMENT: { aspect: 'technology', label: 'Equipment' },
  FACILITY: { aspect: 'technology', label: 'Facility' },
  DISTRIBUTION_NETWORK: { aspect: 'technology', label: 'Distribution Network' },
  MATERIAL: { aspect: 'technology', label: 'Material' },

  /** View-only aggregate symbol (diagramming); not a core catalog element. */
  DOMAIN_AGGREGATE: { aspect: 'application', label: 'Domain aggregate' },

  /** View-only movable frame that keeps member elements visible (see `ViewCompositeSymbol.layoutMode: 'frame'`). */
  GROUPING: { aspect: 'application', label: 'Grouping' },

  // Legacy alias names (keep existing `.archjson` valid; prefer Core types above).
  SERVICE: { aspect: 'application', label: 'Service' },
  DATABASE: { aspect: 'technology', label: 'Database' },
  QUEUE: { aspect: 'technology', label: 'Queue' },
  GATEWAY: { aspect: 'application', label: 'Gateway' },
  CACHE: { aspect: 'technology', label: 'Cache' },
  CLIENT: { aspect: 'business', label: 'Client' },
  EXTERNAL: { aspect: 'application', label: 'External System' },
} as const satisfies Record<string, ElementSemanticDef>;

/** @deprecated Use {@link ARCH_ELEMENT_SEMANTICS}; name kept for imports. */
export const ARCH_ELEMENT_TYPES = ARCH_ELEMENT_SEMANTICS;

export type ArchElementType = keyof typeof ARCH_ELEMENT_SEMANTICS;

const archElementTypeNames = Object.keys(ARCH_ELEMENT_SEMANTICS) as [
  ArchElementType,
  ...ArchElementType[],
];
export const archElementTypeSchema = z.enum(archElementTypeNames);

/** Last-resort diagram defaults per aspect when view/project omit presentation. */
export type AspectPresentationDefaults = {
  kind: NodeKind;
  stroke: string;
  fill: string;
  icon: ArchIcon | null;
};

/** Light-theme brand defaults (mess.systems tokens). Live canvas may override via CSS theme. */
export const DEFAULT_ASPECT_PRESENTATION: Record<ArchAspect, AspectPresentationDefaults> = {
  technology: {
    kind: 'rect',
    stroke: '#2E7D5B',
    fill: '#FFFFFF',
    icon: null,
  },
  application: {
    kind: 'rect',
    stroke: '#0B5CAD',
    fill: '#FFFFFF',
    icon: null,
  },
  business: {
    kind: 'rect',
    stroke: '#8A5A12',
    fill: '#FFFFFF',
    icon: null,
  },
  motivation: {
    kind: 'rect',
    stroke: '#424A53',
    fill: '#FFFFFF',
    icon: null,
  },
};

type RelationTypeDef = {
  label: string;
  flow: EdgeFlow;
};

export const ARCH_RELATION_TYPES = {
  SERVING: { label: 'serves', flow: 'read' },
  FLOW: { label: 'flows to', flow: 'data' },
  TRIGGERING: { label: 'triggers', flow: 'control' },
  COMPOSITION: { label: 'composes', flow: 'control' },
  AGGREGATION: { label: 'aggregates', flow: 'control' },
  ASSIGNMENT: { label: 'assigned to', flow: 'control' },
  REALIZATION: { label: 'realizes', flow: 'control' },
  ACCESS: { label: 'accesses', flow: 'data' },
  INFLUENCE: { label: 'influences', flow: 'control' },
  ASSOCIATION: { label: 'associated', flow: 'data' },
} as const satisfies Record<string, RelationTypeDef>;

export type ArchRelationType = keyof typeof ARCH_RELATION_TYPES;

const archRelationTypeNames = Object.keys(ARCH_RELATION_TYPES) as [
  ArchRelationType,
  ...ArchRelationType[],
];
export const archRelationTypeSchema = z.enum(archRelationTypeNames);

export function resolveFlowFromRelationType(type: ArchRelationType): EdgeFlow {
  return ARCH_RELATION_TYPES[type].flow;
}

export function aspectForElementType(type: ArchElementType): ArchAspect {
  return ARCH_ELEMENT_SEMANTICS[type].aspect;
}

/** @deprecated Presentation is view-driven; use aspect defaults + viewNode fields. */
export function resolveKindFromElementType(type: ArchElementType): NodeKind {
  return DEFAULT_ASPECT_PRESENTATION[ARCH_ELEMENT_SEMANTICS[type].aspect].kind;
}

export const archPropertiesSchema = z
  .record(z.string().min(1, 'property key cannot be empty'), z.string())
  .superRefine((obj, ctx) => {
    if (Object.keys(obj).length > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'At most 100 properties allowed per element, relation, view node, or view edge',
      });
    }
  });

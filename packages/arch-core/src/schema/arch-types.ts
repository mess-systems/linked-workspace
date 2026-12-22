// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';

/**
 * Semantic type catalog for the workspace (model layer L0 only).
 *
 * Element `type` strings reference {@link ARCH_ELEMENT_SEMANTICS}: **aspect** (layer)
 * and human **label** only. Shape, stroke, fill, and icons belong to **views**
 * (`viewNodes`, `presentationDefaults`, project `aspectPresentation`), not to the
 * semantic element record. The presentation vocabulary (node kinds, edge routings,
 * icons, aspect presentation defaults) lives in the presentation module
 * (`../presentation/`, ADR-022 layer L2); model modules must not import it
 * (enforced by scripts/check-boundaries.ts).
 *
 * Relation types carry optional default **flow** semantics for arrow styling when a
 * viewEdge omits `flow` (meaning of the relation class, not canvas geometry).
 * `flow` stays semantic here per ADR-022 decision 3; only its arrowhead rendering
 * moves to the presentation profile.
 */

export const ARCH_ASPECTS = ['technology', 'application', 'business', 'motivation'] as const;
export type ArchAspect = (typeof ARCH_ASPECTS)[number];

export const EDGE_FLOWS = ['read', 'write', 'control', 'data', 'async', 'feedback'] as const;
export type EdgeFlow = (typeof EDGE_FLOWS)[number];
export const edgeFlowSchema = z.enum(EDGE_FLOWS);

export type ElementSemanticDef = {
  aspect: ArchAspect;
  label: string;
};

/**
 * Canonical semantic element kinds in the bundled example catalog (business,
 * application and technology layers). Aspects follow those layers;
 * `{@link ARCH_ASPECTS}` still includes `motivation` for presentation defaults only.
 *
 * Also includes **`DOMAIN_AGGREGATE`** and **`GROUPING`** (view symbols).
 *
 * No presentation here; canvas defaults live in the presentation module
 * (`../presentation/vocabulary.js`, `DEFAULT_ASPECT_PRESENTATION`).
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
} as const satisfies Record<string, ElementSemanticDef>;

export type ArchElementType = keyof typeof ARCH_ELEMENT_SEMANTICS;

const archElementTypeNames = Object.keys(ARCH_ELEMENT_SEMANTICS) as [
  ArchElementType,
  ...ArchElementType[],
];
export const archElementTypeSchema = z.enum(archElementTypeNames);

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

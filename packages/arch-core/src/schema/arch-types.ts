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

export const ARCH_ASPECTS = ['common', 'business', 'application', 'technology', 'motivation', 'strategy', 'implementation', 'composite'] as const;
export type ArchAspect = (typeof ARCH_ASPECTS)[number];

export const EDGE_FLOWS = ['read', 'write', 'control', 'data', 'async', 'feedback'] as const;
export type EdgeFlow = (typeof EDGE_FLOWS)[number];
export const edgeFlowSchema = z.enum(EDGE_FLOWS);

export type ElementSemanticDef = {
  aspect: ArchAspect;
  label: string;
};

// [impl->req~LW-FR-META-003~1] One build-time selection for browser, server and CLI.
import catalog from '../../../../metamodel/archimate-4.json' with { type: 'json' };

export function loadTypeCatalog(input: unknown) {
  const key = z.string().regex(/^[A-Z][A-Z0-9_]*$/);
  const entries = <T extends z.ZodTypeAny>(schema: T) =>
    z.record(key, schema).refine((items) => Object.keys(items).length > 0);
  return z.object({
    elements: entries(z.object({ aspect: z.enum(ARCH_ASPECTS), label: z.string().min(1) })),
    relations: entries(z.object({ label: z.string().min(1), flow: edgeFlowSchema })),
  }).parse(input);
}

const active = loadTypeCatalog(catalog);
export const ARCH_ELEMENT_SEMANTICS = active.elements;
export const ARCH_RELATION_TYPES = active.relations;
export type ArchElementType = string;
export type ArchRelationType = string;
export const archElementTypeSchema = z.enum(Object.keys(active.elements) as [string, ...string[]]);
export const archRelationTypeSchema = z.enum(Object.keys(active.relations) as [string, ...string[]]);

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

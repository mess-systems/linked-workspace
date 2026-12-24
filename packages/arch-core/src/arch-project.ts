// SPDX-License-Identifier: AGPL-3.0-only
import { groupingError } from './grouping.js';
import { z } from 'zod';
import {
  archElementTypeSchema,
  archPropertiesSchema,
  archRelationTypeSchema,
  edgeFlowSchema,
} from './schema/arch-types.js';
import {
  archIconSchema,
  edgeRouteAnchorsSchema,
  edgeRoutingModeSchema,
  edgeRoutingSchema,
  edgeWaypointSchema,
  nodeKindSchema,
  presentationProfileSchema,
} from './presentation/index.js';

export const DEFAULT_VIEW_ID = 'default';

/** Absolute URI of the published JSON Schema revision declared by `$schema`. */
export const ARCHJSON_SCHEMA_URI = 'https://mess.systems/schemas/linked-workspace/archjson/1.json';

/** Diagram defaults shared by aspect (optional project-level presentation layer). */
export const presentationLayerSchema = z.object({
  kind: nodeKindSchema.optional(),
  stroke: z.string().optional(),
  fill: z.string().optional(),
  icon: archIconSchema.nullable().optional(),
});
export type PresentationLayer = z.infer<typeof presentationLayerSchema>;

export const aspectPresentationSchema = z
  .object({
    technology: presentationLayerSchema.optional(),
    application: presentationLayerSchema.optional(),
    business: presentationLayerSchema.optional(),
    common: presentationLayerSchema.optional(),
    strategy: presentationLayerSchema.optional(),
    implementation: presentationLayerSchema.optional(),
    composite: presentationLayerSchema.optional(),
    motivation: presentationLayerSchema.optional(),
  })
  .optional();

/** lw-chg-034 Pillar 1: external reference (Backstage metadata.links shape). */
export const externalRefSchema = z.object({
  type: z.enum(['repo', 'terraform', 'helm', 'ansible', 'docker', 'openmetadata', 'runbook', 'dashboard', 'issue', 'pr']),
  title: z.string().min(1),
  url: z.string().min(1),
});
export type ExternalRef = z.infer<typeof externalRefSchema>;

/** lw-chg-034 Pillar 1: flat W3C PROV-O-aligned evidence item (no RDF/JSON-LD). */
export const evidenceItemSchema = z.object({
  source: z.string().min(1),
  artifact: z.string().min(1),
  observedAt: z.string().min(1),
  generatedBy: z.string().optional(),
  verifiedBy: z.string().optional(),
  verifiedAt: z.string().optional(),
  note: z.string().optional(),
  confidence: z.number().min(0).max(1).optional(),
});
export type EvidenceItem = z.infer<typeof evidenceItemSchema>;

/** Semantic element — identity + ArchiMate-style `type` + names; no layout or canvas styling. */
export const archElementSchema = z.object({
  id: z.string().min(1),
  type: archElementTypeSchema,
  memberIds: z.array(z.string().min(1)).optional(),
  name: z.string().min(1),
  description: z.string().optional(),
  /** Long-form documentation (markdown-friendly); not shown as subtitle on canvas. */
  documentation: z.string().optional(),
  tags: z.array(z.string().min(1)).optional(),
  properties: archPropertiesSchema.optional(),
  /** lw-chg-034 Pillar 1: service-catalog metadata (Backstage/OTel/PROV-O aligned). */
  owner: z.string().optional(),
  lifecycle: z.enum(['experimental', 'production', 'deprecated']).optional(),
  trustBoundary: z.string().optional(),
  resourceAttrs: z.record(z.string(), z.string()).optional(),
  externalRefs: z.array(externalRefSchema).optional(),
  evidence: z.array(evidenceItemSchema).optional(),
});
export type ArchElement = z.infer<typeof archElementSchema>;

/** Semantic relation — `type` (e.g. SERVING) + `source`/`target` element ids. */
export const archRelationSchema = z.object({
  id: z.string().min(1),
  type: archRelationTypeSchema,
  source: z.string().min(1),
  target: z.string().min(1),
  label: z.string().optional(),
  properties: archPropertiesSchema.optional(),
});
export type ArchRelation = z.infer<typeof archRelationSchema>;

/** View-side projection of a model element (layout + presentation overrides). */
export const viewNodeSchema = z.object({
  id: z.string().min(1).optional(),
  elementId: z.string().min(1),
  x: z.number(),
  y: z.number(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  kind: nodeKindSchema.optional(),
  /** Body fill inside the shape (diagramming layer). */
  fill: z.string().optional(),
  /** Outline / accent stroke (diagramming layer). */
  stroke: z.string().optional(),
  icon: archIconSchema.nullable().optional(),
  sublabel: z.string().optional(),
  /** Title size in CSS pixels; omitted uses the renderer default (13). */
  fontSize: z.number().positive().optional(),
});
export type ViewNode = z.infer<typeof viewNodeSchema>;

/** `bundle` = collapsed DOMAIN_AGGREGATE; `frame` = members stay visible inside a GROUPING frame. */
export const viewCompositeLayoutModeSchema = z.enum(['bundle', 'frame']);
export type ViewCompositeLayoutMode = z.infer<typeof viewCompositeLayoutModeSchema>;

/** Domain-facing aggregate on the canvas; bundles semantic elements for one familiar concept. */
export const viewCompositeSymbolSchema = z
  .object({
    id: z.string().min(1),
    domainLabel: z.string().min(1),
    documentation: z.string().optional(),
    x: z.number(),
    y: z.number(),
    width: z.number().positive(),
    height: z.number().positive(),
    kind: nodeKindSchema.optional(),
    stroke: z.string().optional(),
    fill: z.string().optional(),
    icon: archIconSchema.nullable().optional(),
    memberElementIds: z.array(z.string().min(1)).default([]),
    /** Nested frame composites (layoutMode `frame` only). */
    memberCompositeIds: z.array(z.string().min(1)).optional(),
    layoutMode: viewCompositeLayoutModeSchema.optional(),
    /** When true on a frame, members are hidden but positions are preserved for expand. */
    collapsed: z.boolean().optional(),
    /**
     * When set, this composite is only drawn for that time-slice id (hidden on Base and other slices).
     * Omitted = visible on Base and every composed slice (“global” groups).
     */
    timeLayerScopeId: z.string().min(1).optional(),
  })
  .superRefine((cs, ctx) => {
    const members = cs.memberElementIds.length + (cs.memberCompositeIds?.length ?? 0);
    if (members < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Composite "${cs.id}" must have at least one member element or nested composite`,
      });
    }
  });
export type ViewCompositeSymbol = z.infer<typeof viewCompositeSymbolSchema>;

/** View-side projection of a model relation (label + optional flow override). */
export const viewEdgeSchema = z.object({
  id: z.string().min(1).optional(),
  relationId: z.string().min(1),
  source: z.string().min(1).optional(),
  target: z.string().min(1).optional(),
  label: z.string().optional(),
  flow: edgeFlowSchema.optional(),
  dashed: z.boolean().optional(),
  /** Named connection handle on the source node (`n`/`e`/`s`/`w` or type-specific). */
  sourceHandle: z.string().min(1).optional(),
  /** Named connection handle on the target node. */
  targetHandle: z.string().min(1).optional(),
  /** Per-edge path style; overrides the view's `edgeRouting` when set. */
  routing: edgeRoutingSchema.optional(),
  /** Omit / `auto` = computed path; `manual` = use `waypoints`. */
  routingMode: edgeRoutingModeSchema.optional(),
  /** Interior vertices (world px) for manual routing; endpoints are live handle points. */
  waypoints: z.array(edgeWaypointSchema).optional(),
  /** Handle positions when the manual route was last edited (stale detection). */
  routeAnchors: edgeRouteAnchorsSchema.optional(),
});
export type ViewEdge = z.infer<typeof viewEdgeSchema>;

export const containerSchema = z.object({
  id: z.string().min(1),
  label: z.string(),
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
});
export type ContainerSpec = z.infer<typeof containerSchema>;

export const archViewSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  style: z.number().int().min(1).max(7).optional(),
  /** Presentation profile reference (ADR-022 L2); resolved against project `presentationProfiles` and the built-in profiles. */
  profileId: z.string().min(1).optional(),
  /** Path style for all edges in this view (`orthogonal` elbows by default, `straight` = one segment). */
  edgeRouting: edgeRoutingSchema.optional(),
  containers: z.array(containerSchema).optional(),
  /** Fallback presentation for this view when a viewNode omits fields. */
  presentationDefaults: presentationLayerSchema.optional(),
  /** Domain aggregates (hide member viewNodes and draw one symbol). */
  compositeSymbols: z.array(viewCompositeSymbolSchema).optional(),
  viewNodes: z.array(viewNodeSchema),
  viewEdges: z.array(viewEdgeSchema),
});
export type ArchView = z.infer<typeof archViewSchema>;

/** Per-view layout overrides applied by a time layer (delta). */
export const viewLayerPatchSchema = z.object({
  viewNodePatches: z
    .array(
      z.object({
        elementId: z.string().min(1),
        patch: viewNodeSchema.partial(),
      }),
    )
    .optional(),
});
export type ViewLayerPatch = z.infer<typeof viewLayerPatchSchema>;

const elementPatchBodySchema = archElementSchema.partial().omit({ id: true });
const relationPatchBodySchema = archRelationSchema.partial().omit({ id: true });

/** Delta on an element for a time-based architecture layer (stable `id` across layers). */
export const timeLayerElementDeltaSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('add'), element: archElementSchema }),
  z.object({
    op: z.literal('patch'),
    id: z.string().min(1),
    patch: elementPatchBodySchema,
  }),
  z.object({ op: z.literal('remove'), id: z.string().min(1) }),
  z.object({ op: z.literal('deprecate'), id: z.string().min(1) }),
]);
export type TimeLayerElementDelta = z.infer<typeof timeLayerElementDeltaSchema>;

export const timeLayerRelationDeltaSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('add'), relation: archRelationSchema }),
  z.object({
    op: z.literal('patch'),
    id: z.string().min(1),
    patch: relationPatchBodySchema,
  }),
  z.object({ op: z.literal('remove'), id: z.string().min(1) }),
  z.object({ op: z.literal('deprecate'), id: z.string().min(1) }),
]);
export type TimeLayerRelationDelta = z.infer<typeof timeLayerRelationDeltaSchema>;

/** Ordered time slice; `orderIndex` sorts layers (lower = earlier evolution). */
export const archTimeLayerSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  orderIndex: z.number().int(),
  /** When false, this slice is skipped when composing the stack (collab / UI toggle). */
  visible: z.boolean().optional(),
  elementDeltas: z.array(timeLayerElementDeltaSchema).default([]),
  relationDeltas: z.array(timeLayerRelationDeltaSchema).default([]),
  /** Keys are view ids; patches merge into that view's `viewNodes` by `elementId`. */
  viewPatches: z.record(z.string(), viewLayerPatchSchema).optional(),
});
export type ArchTimeLayer = z.infer<typeof archTimeLayerSchema>;

/** Payload stored under each Yjs time-layer map as JSON (`deltasJson`). */
export const timeLayerDeltasBlobSchema = z.object({
  elementDeltas: z.array(timeLayerElementDeltaSchema).default([]),
  relationDeltas: z.array(timeLayerRelationDeltaSchema).default([]),
  viewPatches: z.record(z.string(), viewLayerPatchSchema).optional(),
});
export type TimeLayerDeltasBlob = z.infer<typeof timeLayerDeltasBlobSchema>;

const baseProjectSchema = z.object({
  /** Schema revision marker; a different URI is rejected, never rewritten. */
  $schema: z.literal(ARCHJSON_SCHEMA_URI).optional(),
  name: z.string().min(1),
  /** Optional defaults for all views when viewNode / view.presentationDefaults omit fields. */
  presentationDefaults: presentationLayerSchema.optional(),
  /** Per-aspect defaults (diagramming BC); merges under view defaults. */
  aspectPresentation: aspectPresentationSchema,
  /** Named presentation profiles (ADR-022 L2); views reference one with `profileId`. */
  presentationProfiles: z.array(presentationProfileSchema).optional(),
  elements: z.array(archElementSchema),
  relations: z.array(archRelationSchema),
  views: z.array(archViewSchema).min(1, 'project must have at least one view'),
  /** Optional evolution slices; base project is the present architecture. */
  timeLayers: z.array(archTimeLayerSchema).optional(),
});

export const archProjectSchema = baseProjectSchema.superRefine((data, ctx) => {
  const elementIds = new Set<string>();
  for (const e of data.elements) {
    if (elementIds.has(e.id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Duplicate element id: ${e.id}`,
      });
    }
    elementIds.add(e.id);
  }

  const error = groupingError(data.elements);
  if (error) ctx.addIssue({
    code: z.ZodIssueCode.custom, path: ['elements'], params: error,
    message: error.code + ': ' + error.id,
  });

  const relationIds = new Set<string>();
  for (const r of data.relations) {
    if (relationIds.has(r.id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Duplicate relation id: ${r.id}`,
      });
    }
    relationIds.add(r.id);
    if (!elementIds.has(r.source)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Relation ${r.id} references missing source element: ${r.source}`,
      });
    }
    if (!elementIds.has(r.target)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Relation ${r.id} references missing target element: ${r.target}`,
      });
    }
  }

  /** Slice-only relations (time-layer `add`) may own viewEdges for route/flow layout. */
  const viewEdgeRelationIds = new Set(relationIds);
  /** Slice-only elements (time-layer `add`) may appear in frame composite member lists. */
  const compositeMemberElementIds = new Set(elementIds);
  for (const layer of data.timeLayers ?? []) {
    for (const d of layer.relationDeltas) {
      if (d.op === 'add') viewEdgeRelationIds.add(d.relation.id);
    }
    for (const d of layer.elementDeltas) {
      if (d.op === 'add') compositeMemberElementIds.add(d.element.id);
    }
  }

  const viewIds = new Set<string>();
  for (const v of data.views) {
    if (viewIds.has(v.id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Duplicate view id: ${v.id}`,
      });
    }
    viewIds.add(v.id);

    const composites = v.compositeSymbols ?? [];
    const compositeById = new Map(composites.map((c) => [c.id, c]));
    const seenCompositeIds = new Set<string>();
    const claimedMember = new Map<string, string>();
    const claimedCompositeMember = new Map<string, string>();
    for (const cs of composites) {
      if (seenCompositeIds.has(cs.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `View ${v.id}: duplicate composite symbol id: ${cs.id}`,
        });
      }
      seenCompositeIds.add(cs.id);
      for (const mid of cs.memberElementIds) {
        if (!compositeMemberElementIds.has(mid)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `View ${v.id}: composite "${cs.id}" references missing element: ${mid}`,
          });
        }
        const prev = claimedMember.get(mid);
        if (prev !== undefined) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `View ${v.id}: element ${mid} cannot appear in two composites (${prev} and ${cs.id})`,
          });
        }
        claimedMember.set(mid, cs.id);
      }
      for (const cid of cs.memberCompositeIds ?? []) {
        if (!compositeById.has(cid)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `View ${v.id}: composite "${cs.id}" references missing nested composite: ${cid}`,
          });
        }
        if (cid === cs.id) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `View ${v.id}: composite "${cs.id}" cannot contain itself`,
          });
        }
        const prev = claimedCompositeMember.get(cid);
        if (prev !== undefined) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `View ${v.id}: composite ${cid} cannot appear in two parent frames (${prev} and ${cs.id})`,
          });
        }
        claimedCompositeMember.set(cid, cs.id);
      }
    }
    for (const cs of composites) {
      const visited = new Set<string>();
      const stack = [...(cs.memberCompositeIds ?? [])];
      while (stack.length > 0) {
        const cur = stack.pop()!;
        if (cur === cs.id || visited.has(cur)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `View ${v.id}: composite "${cs.id}" has a cyclic nested-composite reference`,
          });
          break;
        }
        visited.add(cur);
        const child = compositeById.get(cur);
        if (child) stack.push(...(child.memberCompositeIds ?? []));
      }
    }

    const vnIds = new Set<string>();
    /** Accepts `vn.id`, `vn.elementId`, and composite ids for viewEdge endpoint refs. */
    const vnEndpointRefs = new Set<string>();
    /** viewNode id (local id or element id) → backing element id */
    const vnElementById = new Map<string, string>();
    for (const vn of v.viewNodes) {
      const claimed = claimedMember.get(vn.elementId);
      if (claimed !== undefined) {
        const cs = compositeById.get(claimed);
        const mode = cs?.layoutMode ?? 'bundle';
        if (mode === 'bundle') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `View ${v.id}: viewNode for element "${vn.elementId}" conflicts with composite "${claimed}"`,
          });
        }
      }
      if (!elementIds.has(vn.elementId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `View ${v.id}: viewNode references missing element: ${vn.elementId}`,
        });
      }
      const vnId = vn.id ?? vn.elementId;
      if (vnIds.has(vnId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `View ${v.id}: duplicate viewNode id: ${vnId}`,
        });
      }
      vnIds.add(vnId);
      vnEndpointRefs.add(vnId);
      vnEndpointRefs.add(vn.elementId);
      vnElementById.set(vnId, vn.elementId);
      vnElementById.set(vn.elementId, vn.elementId);
    }

    for (const mid of claimedMember.keys()) {
      vnIds.add(mid);
      vnEndpointRefs.add(mid);
      vnElementById.set(mid, mid);
    }
    for (const cs of composites) {
      const cid = `composite:${v.id}:${cs.id}`;
      vnIds.add(cid);
      vnEndpointRefs.add(cid);
      if ((cs.layoutMode ?? 'bundle') === 'frame') {
        const fid = `groupframe:${v.id}:${cs.id}`;
        vnIds.add(fid);
        vnEndpointRefs.add(fid);
      }
    }

    // Time-layer placements: slice-only elements live in viewPatches, not baseline viewNodes.
    for (const layer of data.timeLayers ?? []) {
      const patch = layer.viewPatches?.[v.id];
      for (const row of patch?.viewNodePatches ?? []) {
        vnEndpointRefs.add(row.elementId);
        vnElementById.set(row.elementId, row.elementId);
      }
    }

    const veIds = new Set<string>();
    for (const ve of v.viewEdges) {
      if (!viewEdgeRelationIds.has(ve.relationId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `View ${v.id}: viewEdge references missing relation: ${ve.relationId}`,
        });
      }
      const veId = ve.id ?? ve.relationId;
      if (veIds.has(veId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `View ${v.id}: duplicate viewEdge id: ${veId}`,
        });
      }
      veIds.add(veId);

      const relation =
        data.relations.find((r) => r.id === ve.relationId) ??
        (data.timeLayers ?? [])
          .flatMap((l) => l.relationDeltas)
          .find((d): d is Extract<typeof d, { op: 'add' }> => d.op === 'add' && d.relation.id === ve.relationId)
          ?.relation;
      const sourceVnId = ve.source ?? relation?.source;
      const targetVnId = ve.target ?? relation?.target;
      if (sourceVnId !== undefined && !vnEndpointRefs.has(sourceVnId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `View ${v.id}: viewEdge ${veId} references missing source viewNode: ${sourceVnId}`,
        });
      }
      if (targetVnId !== undefined && !vnEndpointRefs.has(targetVnId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `View ${v.id}: viewEdge ${veId} references missing target viewNode: ${targetVnId}`,
        });
      }
      if (relation && sourceVnId !== undefined) {
        const sourceElementId = vnElementById.get(sourceVnId);
        if (sourceElementId !== undefined && sourceElementId !== relation.source) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `View ${v.id}: viewEdge ${veId} source viewNode ${sourceVnId} maps to element ${sourceElementId}, but relation ${relation.id} expects source element ${relation.source}`,
          });
        }
      }
      if (relation && targetVnId !== undefined) {
        const targetElementId = vnElementById.get(targetVnId);
        if (targetElementId !== undefined && targetElementId !== relation.target) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `View ${v.id}: viewEdge ${veId} target viewNode ${targetVnId} maps to element ${targetElementId}, but relation ${relation.id} expects target element ${relation.target}`,
          });
        }
      }
    }
  }

  if (data.timeLayers && data.timeLayers.length > 0) {
    const layerIds = new Set<string>();
    for (const tl of data.timeLayers) {
      if (layerIds.has(tl.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate time layer id: ${tl.id}`,
        });
      }
      layerIds.add(tl.id);
    }
  }
});

export type ArchProject = z.infer<typeof archProjectSchema>;

/** Error with a stable machine-readable `code` (B-05: toasts localize by code). */
export function codedError(code: string, message: string): Error & { code: string } {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  return e;
}

export function parseArchProjectValue(value: unknown): ArchProject {
  const r = archProjectSchema.safeParse(value);
  if (!r.success) {
    const msg = r.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ');
    throw codedError('invalid_arch_project', `Invalid arch project: ${msg}`);
  }
  return r.data;
}

export function parseArchProject(raw: string): ArchProject {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw codedError('invalid_json', 'Invalid JSON in .archjson');
  }
  return parseArchProjectValue(parsed);
}

export function stringifyArchProject(project: ArchProject): string {
  return JSON.stringify({ $schema: ARCHJSON_SCHEMA_URI, ...project }, null, 2) + '\n';
}

/**
 * Look up a view by id (defaults to `'default'` when `viewId` is omitted).
 * If that id is missing and `viewId` was omitted, returns the project's first
 * view so callers that have not pinned a view id still get a deterministic layout.
 */
export function findView(project: ArchProject, viewId?: string): ArchView {
  const wanted = viewId ?? DEFAULT_VIEW_ID;
  const exact = project.views.find((v) => v.id === wanted);
  if (exact) return exact;
  if (viewId === undefined && project.views.length > 0) {
    return project.views[0]!;
  }
  throw new Error(
    `View not found: ${wanted}. Available views: ${project.views.map((v) => v.id).join(', ')}`,
  );
}

export function viewIds(project: ArchProject): string[] {
  return project.views.map((v) => v.id);
}

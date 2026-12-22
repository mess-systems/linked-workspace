// SPDX-License-Identifier: AGPL-3.0-only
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
} from './presentation/index.js';

/** Render-time node type (semantic element types plus view-only symbols). */
export const nodeTypeSchema = archElementTypeSchema;

export { archPropertiesSchema };

export const timeLayerVisualSchema = z.enum(['emphasis', 'muted', 'deprecated', 'ghost']);

export const nodeSchema = z.object({
  id: z.string().min(1),
  type: nodeTypeSchema,
  title: z.string(),
  subtitle: z.string(),
  x: z.number(),
  y: z.number(),
  properties: archPropertiesSchema.optional(),
  /** Canvas shape from the view resolver (never from semantic type alone). */
  kind: nodeKindSchema.optional(),
  /** Diagramming: body fill inside the shape. */
  bodyFill: z.string().optional(),
  /** Diagramming: outline / accent color. */
  strokeColor: z.string().optional(),
  decorativeIcon: archIconSchema.nullable().optional(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  /** Title size in CSS pixels; omitted uses the renderer default (13). */
  fontSize: z.number().positive().optional(),
  /** Semantic element id when resolved from `ArchProject` (time-layer lineage). */
  archElementId: z.string().optional(),
  /** Inherited vs active time-slice emphasis for canvas rendering. */
  timeLayerVisual: timeLayerVisualSchema.optional(),
  /** Frame composite is visually collapsed (members hidden, positions preserved). */
  collapsed: z.boolean().optional(),
});

const edgeLayoutFields = {
  sourceHandle: z.string().min(1).optional(),
  targetHandle: z.string().min(1).optional(),
  routingMode: edgeRoutingModeSchema.optional(),
  waypoints: z.array(edgeWaypointSchema).optional(),
  routeAnchors: edgeRouteAnchorsSchema.optional(),
};

/**
 * In-memory routed edge geometry (lw-chg-032 P8.6, ADR-022 step 5).
 *
 * Attached to a `RenderEdge` by the arch-render router wiring
 * (`attachRoutedEdges`) when the view resolver builds the render model.
 * World coordinates. Derived data: never persisted to `.archjson`, never
 * written to the Y.Doc (the write paths pick their fields explicitly), but
 * preserved by in-memory revalidation so drawing, hit testing and export all
 * read the same routed polyline.
 */
export const routedEdgeSchema = z.object({
  /** World polyline; the first point is the source port, the last the target port. */
  points: z.array(z.object({ x: z.number(), y: z.number() })),
  sourcePort: z.object({ x: z.number(), y: z.number() }),
  targetPort: z.object({ x: z.number(), y: z.number() }),
  /** Router-placed label rectangle in world units, or null (legacy placement). */
  labelRect: z
    .object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() })
    .nullable(),
  manual: z.boolean(),
  style: z.enum(['orthogonal', 'straight']),
});
export type RenderEdgeRoute = z.infer<typeof routedEdgeSchema>;

const edgeInputSchema = z.object({
  id: z.string().min(1).optional(),
  source: z.string().min(1),
  target: z.string().min(1),
  label: z.string(),
  properties: archPropertiesSchema.optional(),
  relationType: archRelationTypeSchema.optional(),
  flow: edgeFlowSchema.optional(),
  routing: edgeRoutingSchema.optional(),
  ...edgeLayoutFields,
  routed: routedEdgeSchema.optional(),
});

export const edgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  label: z.string(),
  properties: archPropertiesSchema.optional(),
  /** Optional ArchiMate relation type carried into the render model. */
  relationType: archRelationTypeSchema.optional(),
  /** Optional explicit arrow flow override; defaults from `relationType`. */
  flow: edgeFlowSchema.optional(),
  /** Path style (from the view's `edgeRouting` or a per-edge override); default `orthogonal`. */
  routing: edgeRoutingSchema.optional(),
  /** Semantic relation id when resolved from `ArchProject`. */
  archRelationId: z.string().optional(),
  timeLayerVisual: timeLayerVisualSchema.optional(),
  ...edgeLayoutFields,
  /** In-memory routed geometry from the edge-router wiring; never persisted. */
  routed: routedEdgeSchema.optional(),
});

/**
 * Internal resolved render model: the drawable nodes/edges produced by the view
 * resolver and consumed by the draw pipeline. Not a file format — `.archjson`
 * is always an `ArchProject`.
 */
export const renderViewSchema = z
  .object({
    nodes: z.array(nodeSchema),
    edges: z.array(edgeInputSchema),
  })
  .superRefine((data, ctx) => {
    const nodeIds = new Set<string>();
    for (const n of data.nodes) {
      if (nodeIds.has(n.id)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Duplicate node id: ${n.id}` });
        return;
      }
      nodeIds.add(n.id);
    }
    const edgeIds = new Set<string>();
    for (let i = 0; i < data.edges.length; i++) {
      const e = data.edges[i];
      if (e.id) {
        if (edgeIds.has(e.id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Duplicate edge id: ${e.id}`,
          });
        }
        edgeIds.add(e.id);
      }
      if (!nodeIds.has(e.source)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Edge[${i}] references missing source node: ${e.source}`,
        });
      }
      if (!nodeIds.has(e.target)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Edge[${i}] references missing target node: ${e.target}`,
        });
      }
    }
  })
  .transform((data): RenderView => {
    const edges: RenderEdge[] = data.edges.map((e, i) => {
      const id = e.id ?? `e_import_${i}_${e.source}_${e.target}`;
      const base: RenderEdge = { id, source: e.source, target: e.target, label: e.label };
      if (e.properties !== undefined) base.properties = e.properties;
      if (e.relationType !== undefined) base.relationType = e.relationType;
      if (e.flow !== undefined) base.flow = e.flow;
      if (e.routing !== undefined) base.routing = e.routing;
      if (e.routed !== undefined) base.routed = e.routed;
      copyEdgeLayout(e, base);
      return base;
    });
    return { nodes: data.nodes, edges };
  });

export type RenderNode = z.infer<typeof nodeSchema>;
export type RenderEdge = z.infer<typeof edgeSchema>;
export type RenderView = {
  nodes: RenderNode[];
  edges: RenderEdge[];
};

type EdgeLayoutFields = {
  sourceHandle?: string;
  targetHandle?: string;
  routingMode?: RenderEdge['routingMode'];
  waypoints?: RenderEdge['waypoints'];
  routeAnchors?: RenderEdge['routeAnchors'];
};

function copyEdgeLayout(from: EdgeLayoutFields, to: EdgeLayoutFields): void {
  if (from.sourceHandle !== undefined) to.sourceHandle = from.sourceHandle;
  if (from.targetHandle !== undefined) to.targetHandle = from.targetHandle;
  if (from.routingMode !== undefined) to.routingMode = from.routingMode;
  if (from.waypoints !== undefined) to.waypoints = from.waypoints.map((p) => ({ x: p.x, y: p.y }));
  if (from.routeAnchors !== undefined) to.routeAnchors = { ...from.routeAnchors };
}

/** Validate an in-memory render model (duplicate ids, dangling edges). Internal use. */
export function validateRenderView(value: unknown): RenderView {
  const r = renderViewSchema.safeParse(value);
  if (!r.success) {
    const msg = r.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ');
    throw new Error(`Invalid render model: ${msg}`);
  }
  const edgeIds = new Set<string>();
  for (const e of r.data.edges) {
    if (edgeIds.has(e.id)) {
      throw new Error(`Duplicate edge id: ${e.id}`);
    }
    edgeIds.add(e.id);
  }
  const nodeIds = new Set(r.data.nodes.map((n) => n.id));
  for (const e of r.data.edges) {
    if (nodeIds.has(e.id)) {
      throw new Error(`Edge id collides with node id: ${e.id}`);
    }
  }
  return r.data;
}

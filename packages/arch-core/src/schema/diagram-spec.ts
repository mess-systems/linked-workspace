// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';
import {
  ARCH_PROJECT_VERSION,
  DEFAULT_VIEW_ID,
  parseArchProjectValue,
  type ArchProject,
  type ArchElement,
  type ArchRelation,
  type ViewEdge,
  type ViewNode,
} from './arch-project.js';
import {
  archElementTypeSchema,
  archIconSchema,
  archPropertiesSchema,
  archRelationTypeSchema,
  edgeFlowSchema,
  edgeRouteAnchorsSchema,
  edgeRoutingModeSchema,
  edgeRoutingSchema,
  edgeWaypointSchema,
  nodeKindSchema,
} from './arch-types.js';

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
  /** Semantic element id when resolved from v2 `ArchProject` (time-layer lineage). */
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
  /** Path style (from the view's `edgeRouting` or a per-edge override); default `curved`. */
  routing: edgeRoutingSchema.optional(),
  /** Semantic relation id when resolved from v2 `ArchProject`. */
  archRelationId: z.string().optional(),
  timeLayerVisual: timeLayerVisualSchema.optional(),
  ...edgeLayoutFields,
});

/** Flat diagram for Canvas / PNG / collab — **no** `version` field (distinct from `.archjson` `ArchProject`). */
export const diagramSpecSchema = z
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
  .transform((data): DiagramSpec => {
    const used = new Set<string>(data.nodes.map((n) => n.id));
    const edges: DiagramEdge[] = data.edges.map((e, i) => {
      const id = e.id ?? `e_import_${i}_${e.source}_${e.target}`;
      used.add(id);
      const base: DiagramEdge = { id, source: e.source, target: e.target, label: e.label };
      if (e.properties !== undefined) base.properties = e.properties;
      if (e.relationType !== undefined) base.relationType = e.relationType;
      if (e.flow !== undefined) base.flow = e.flow;
      if (e.routing !== undefined) base.routing = e.routing;
      copyEdgeLayout(e, base);
      return base;
    });
    return { nodes: data.nodes, edges };
  });

export type DiagramNode = z.infer<typeof nodeSchema>;
export type DiagramEdge = z.infer<typeof edgeSchema>;
export type DiagramSpec = {
  nodes: DiagramNode[];
  edges: DiagramEdge[];
};

type EdgeLayoutFields = {
  sourceHandle?: string;
  targetHandle?: string;
  routingMode?: DiagramEdge['routingMode'];
  waypoints?: DiagramEdge['waypoints'];
  routeAnchors?: DiagramEdge['routeAnchors'];
};

function copyEdgeLayout(from: EdgeLayoutFields, to: EdgeLayoutFields): void {
  if (from.sourceHandle !== undefined) to.sourceHandle = from.sourceHandle;
  if (from.targetHandle !== undefined) to.targetHandle = from.targetHandle;
  if (from.routingMode !== undefined) to.routingMode = from.routingMode;
  if (from.waypoints !== undefined) to.waypoints = from.waypoints.map((p) => ({ x: p.x, y: p.y }));
  if (from.routeAnchors !== undefined) to.routeAnchors = { ...from.routeAnchors };
}

/** Convert a flat canvas spec (collab / legacy pipeline) into a validated v2 {@link ArchProject}. */
export function diagramSpecToArchProject(spec: DiagramSpec, name: string): ArchProject {
  const elements: ArchElement[] = spec.nodes.map((n) => {
    const el: ArchElement = {
      id: n.id,
      type: n.type,
      name: n.title.length > 0 ? n.title : n.id,
    };
    if (n.subtitle && n.subtitle.length > 0) el.description = n.subtitle;
    if (n.properties && Object.keys(n.properties).length > 0) el.properties = { ...n.properties };
    return el;
  });

  const relations: ArchRelation[] = spec.edges.map((e) => {
    const rel: ArchRelation = {
      id: e.id,
      type: e.relationType ?? 'SERVING',
      source: e.source,
      target: e.target,
    };
    if (e.label && e.label.length > 0) rel.label = e.label;
    if (e.properties && Object.keys(e.properties).length > 0) rel.properties = { ...e.properties };
    return rel;
  });

  const viewNodes: ViewNode[] = spec.nodes.map((n) => {
    const vn: ViewNode = {
      elementId: n.id,
      x: n.x,
      y: n.y,
    };
    if (n.kind !== undefined) vn.kind = n.kind;
    if (n.bodyFill !== undefined) vn.fill = n.bodyFill;
    if (n.strokeColor !== undefined) vn.stroke = n.strokeColor;
    if (n.decorativeIcon !== undefined) vn.icon = n.decorativeIcon;
    if (n.width !== undefined) vn.width = n.width;
    if (n.height !== undefined) vn.height = n.height;
    if (n.fontSize !== undefined) vn.fontSize = n.fontSize;
    return vn;
  });

  const viewEdges: ViewEdge[] = spec.edges.map((e) => {
    const ve: ViewEdge = { relationId: e.id };
    if (e.flow !== undefined) ve.flow = e.flow;
    if (e.routing !== undefined) ve.routing = e.routing;
    copyEdgeLayout(e, ve);
    return ve;
  });

  return parseArchProjectValue({
    version: ARCH_PROJECT_VERSION,
    name,
    elements,
    relations,
    views: [
      {
        id: DEFAULT_VIEW_ID,
        name: 'Default',
        viewNodes,
        viewEdges,
      },
    ],
  });
}

export function parseArchJson(raw: string): DiagramSpec {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new Error('Invalid JSON in .archjson');
  }
  return parseArchJsonValue(parsed);
}

export function parseArchJsonValue(value: unknown): DiagramSpec {
  const r = diagramSpecSchema.safeParse(value);
  if (!r.success) {
    const msg = r.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ');
    throw new Error(`Invalid diagram: ${msg}`);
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

export function stringifyArchJson(spec: DiagramSpec): string {
  return JSON.stringify(spec, null, 2) + '\n';
}

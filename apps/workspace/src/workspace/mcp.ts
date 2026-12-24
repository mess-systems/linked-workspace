// SPDX-License-Identifier: AGPL-3.0-only
/**
 * MCP canvas server (lw-chg-004-mcp-canvas-snapshot-act, LW-FR-AGT-010..014,
 * LW-FR-ACC-009): built on the official MCP TypeScript SDK
 * (`@modelcontextprotocol/server` 2.x, MCP specification revision 2026-07-28).
 *
 * Transports:
 *   - Streamable HTTP at /mcp in the workspace process (see main.ts);
 *   - stdio via `mess-arch mcp --workspace <dir>` (serveMcpStdio).
 *
 * Tools: `canvas_snapshot`, `canvas_act` (with optional dryRun), plus the
 * lw-chg-013 lifecycle tools `list_models`, `get_model`, `proposal_list`,
 * `proposal_get`, and `validate_operations`, plus the read-only
 * lw-chg-017 `render_png` (one view as a PNG image), plus the lw-chg-032 P7.6
 * `set_view_profile` (ADR-022 decision 5): the one direct agent write, which
 * sets only a view's presentation profile reference and never touches L0 model
 * data. canvas_act never changes the model or the canvas unless a person
 * accepts the proposal.
 *
 * Provenance: the principal comes from the AuthProvider (an MCP session
 * without an authenticated principal is an `agent` principal whose id is the
 * client name), the client name/version from the MCP initialization envelope.
 * The caller cannot set either.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createMcpHandler, Server, type McpHttpHandler } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import type { AuthProvider, PolicyEngine, Principal } from '@linked-workspace/arch-access';
import { renderArchJsonToPngBuffer } from '@linked-workspace/arch-render/headless';
import { bindRequirements, requirementModuleSchema, effectiveRequirements, ARCH_ELEMENT_SEMANTICS, ARCH_RELATION_TYPES, BUILT_IN_PROFILES, CATALOG_TYPES, findView, propertyAllowedValues, stringifyArchProject, type ArchProject, type LoadedIconPack } from '@linked-workspace/arch-core';
import { CATALOG_DOC } from './policy-resource.js';
import { z } from 'zod/v4';
import type { Doc as YDoc } from 'yjs';
import { archProjectFromYDoc, ensureDocShape } from '@linked-workspace/arch-collab';
import { listModels, readModel, writeModel } from './models.js';
import { publish } from './events.js';
import { modelNotFound, type WorkspaceError } from './errors.js';
import { type AuditLog } from './audit.js';
import { scanForSecrets } from './secret-scan.js';
import { buildDocsIndex, type DocsIndex } from './docs-index.js';
import {
  applyOperations,
  CANVAS_OPERATIONS,
  catalogTypes,
  validateOperations,
  validateProvenance,
  type OperationResult,
} from './canvas-ops.js';
import { validateLayout } from './layout-validation.js';
import {
  countOpenProposals,
  createProposal,
  isModelCreateProposalStale,
  isProposalStale,
  listModelCreateProposals,
  listProposals,
  openProposalLimit,
  readProposal,
  revisionOfProject,
  type Proposal,
  type ProposalOperation,
} from './proposals.js';
import { createImportProposal, createModelCreateProposal } from './proposal-document.js';
import type { WorkspaceError as WsError } from './errors.js';

export const MCP_SERVER_NAME = 'linked-workspace';
export const MCP_SERVER_VERSION = '0.2.0';

const CLIENT_INFO_META_KEY = 'io.modelcontextprotocol/clientInfo';

export type CanvasMcpDeps = {
  archjsonDir: string;
  pagesDir: string;
  auth: AuthProvider;
  policy: PolicyEngine;
  audit: AuditLog;
  /** lw-chg-017: repository fonts for render_png; when unset, system fonts are used. */
  /** lw-chg-014: shipped templates for model_create; preview PNG needs fontsDir. */
  templatesDir?: string;
  fontsDir?: string;
  /** lw-chg-020: validated icon packs for render_png / proposal previews (AC-2 in headless export). */
  iconPacks?: LoadedIconPack[];
  /**
   * Live Yjs room for a model id, if one is open in this process.
   * When set, model reads prefer the room state over the file on disk
   * so MCP tools see the same revision as the live canvas.
   */
  getRoom?: (modelId: string) => YDoc | undefined;
};

export type McpClientInfo = { name: string; version: string };

/**
 * Read the authoritative current model state: the live Yjs room when one is
 * open in this process, otherwise the file on disk. This keeps MCP tools
 * (get_model, canvas_act, proposal preview/diff) consistent with the live
 * canvas so proposals are not falsely flagged stale and diffs do not report
 * live room nodes as REMOVED.
 */
export async function readCurrentModel(deps: Pick<CanvasMcpDeps, 'archjsonDir' | 'getRoom'>, modelId: string): Promise<ArchProject | null> {
  const ydoc = deps.getRoom?.(modelId);
  if (ydoc) {
    try {
      ensureDocShape(ydoc);
      return archProjectFromYDoc(ydoc);
    } catch {
      /* fall through to disk on transient invalid room state */
    }
  }
  return readModel(deps.archjsonDir, modelId);
}

type Session = {
  principal: Principal;
  clientInfo: McpClientInfo | null;
  transport: 'http' | 'stdio';
};

/** Extract clientInfo from a parsed JSON-RPC body (modern envelope or legacy initialize params). */
export function extractClientInfo(body: unknown): McpClientInfo | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as { method?: unknown; params?: Record<string, unknown> };
  const meta = (b.params?._meta ?? null) as Record<string, unknown> | null;
  const fromEnvelope = meta?.[CLIENT_INFO_META_KEY];
  if (fromEnvelope && typeof fromEnvelope === 'object') {
    const c = fromEnvelope as { name?: unknown; version?: unknown };
    if (typeof c.name === 'string' && typeof c.version === 'string') return { name: c.name, version: c.version };
  }
  if (b.method === 'initialize') {
    const c = b.params?.clientInfo as { name?: unknown; version?: unknown } | undefined;
    if (c && typeof c.name === 'string' && typeof c.version === 'string') return { name: c.name, version: c.version };
  }
  return null;
}

/**
 * Principal for an MCP session: the authenticated principal when the
 * AuthProvider authenticated the caller; otherwise an `agent` principal whose
 * id is the MCP client name (never the local human principal).
 */
export function mcpPrincipal(authed: Principal, clientInfo: McpClientInfo | null): Principal {
  if (authed.authenticated) return authed;
  return {
    type: 'agent',
    id: clientInfo?.name ?? 'mcp-client',
    role: 'agent',
    authenticated: false,
  };
}

/** Authenticate a web/Node request's headers through the AuthProvider. */
export async function authenticateHeaders(
  auth: AuthProvider,
  headers: Record<string, string | string[] | undefined>,
): Promise<Principal> {
  return auth.authenticate({ headers } as never);
}

const SNAPSHOT_INCLUDE = ['elements', 'relations', 'layout', 'view', 'catalog'] as const;
const snapshotIncludeSchema = z.enum(SNAPSHOT_INCLUDE);

/** lw-chg-015 AC-5: compact catalog — label and layer per type; details via describe_type. */
function compactCatalog() {
  return {
    elements: Object.entries(ARCH_ELEMENT_SEMANTICS).map(([type, def]) => ({
      type,
      label: def.label,
      layer: def.aspect,
    })),
    relations: Object.entries(ARCH_RELATION_TYPES).map(([type, def]) => ({ type, label: def.label })),
    describe:
      'Use the describe_type tool with {"type": "<TYPE>"} for one type: allowed relations with direction, property keys with allowed values, default size and an example.',
  };
}

const describeTypeInputSchema = z.object({
  type: z.string().min(1),
});

/** lw-chg-015 AC-1: describe one catalog type. Unknown type → null (caller errors with the catalog). */
function describeType(type: string) {
  const sem = (ARCH_ELEMENT_SEMANTICS as Record<string, { aspect: string; label: string }>)[type];
  const meta = CATALOG_TYPES[type];
  if (!sem || !meta) return null;
  const values: Record<string, string[]> = {};
  for (const key of meta.properties.optional) {
    const allowed = propertyAllowedValues(key);
    if (allowed) values[key] = allowed;
  }
  return {
    type,
    label: sem.label,
    layer: sem.aspect,
    allowedRelations: meta.allowedRelations,
    properties: { required: meta.properties.required, optional: meta.properties.optional, values },
    defaultSize: meta.defaultSize,
    example: meta.example,
  };
}

const snapshotInputSchema = z.object({
  modelId: z.string().min(1),
  viewId: z.string().min(1).optional(),
  /** Omitted means the full snapshot (all include keys). */
  include: z.array(snapshotIncludeSchema).optional(),
});

const snapshotOutputSchema = z.object({
  modelId: z.string(),
  viewId: z.string(),
  revision: z.string(),
  elements: z
    .array(
      z.object({
        id: z.string(),
        type: z.string(),
        name: z.string(),
        description: z.string().optional(),
        documentation: z.string().optional(),
        memberIds: z.array(z.string()).optional(),
        tags: z.array(z.string()).optional(),
        properties: z.record(z.string(), z.string()).optional(),
      }),
    )
    .optional(),
  relations: z
    .array(
      z.object({
        id: z.string(),
        type: z.string(),
        source: z.string(),
        target: z.string(),
        label: z.string().optional(),
        properties: z.record(z.string(), z.string()).optional(),
      }),
    )
    .optional(),
  layout: z
    .array(
      z.object({
        ref: z.string(),
        x: z.number(),
        y: z.number(),
        w: z.number().optional(),
        h: z.number().optional(),
        /** Innermost view container that contains this node's center, when any. */
        container: z.string().optional(),
      }),
    )
    .optional(),
  view: z
    .object({
      id: z.string(),
      name: z.string(),
      description: z.string().optional(),
      style: z.number().optional(),
      edgeRouting: z.string().optional(),
      containers: z.array(z.record(z.string(), z.unknown())).optional(),
      compositeSymbols: z.array(z.record(z.string(), z.unknown())).optional(),
      presentationDefaults: z.record(z.string(), z.unknown()).optional(),
      viewNodes: z.array(z.record(z.string(), z.unknown())).optional(),
      viewEdges: z.array(z.record(z.string(), z.unknown())).optional(),
    })
    .optional(),
  presentationDefaults: z.record(z.string(), z.unknown()).optional(),
  aspectPresentation: z.record(z.string(), z.unknown()).optional(),
  catalog: z
    .object({
      elements: z.array(z.object({ type: z.string(), label: z.string(), layer: z.string() })),
      relations: z.array(z.object({ type: z.string(), label: z.string() })),
      describe: z.string(),
    })
    .optional(),
  operations: z.array(z.string()),
  pendingProposals: z.array(
    z.object({ id: z.string(), author: z.object({ kind: z.string(), id: z.string() }), status: z.string() }),
  ),
});

const evidenceSchema = z.object({
  kind: z.string().min(1),
  ref: z.string().min(1),
  observedAt: z.string().optional(),
  note: z.string().max(4000).optional(),
});

// lw-chg-033 P4/E2: discriminated union so tools/list exposes per-operation
// required fields. Each variant marks its own required fields.
const opBase = {
  tempId: z.string().regex(/^[A-Za-z0-9._-]+$/).optional(),
  confidence: z.number().min(0).max(1).optional(),
  evidence: z.array(evidenceSchema).max(50).optional(),
};

const TYPE_DESCRIPTION =
  'UPPER_SNAKE_CASE catalog id (e.g. APPLICATION_COMPONENT, SERVING, FLOW). Use describe_type to inspect allowed values, or canvas_snapshot with include=["catalog"] to list all types.';

const SET_DESCRIPTION =
  'Fields to set on the element. Supported keys: name, description, documentation, tags, properties, memberIds (array of element IDs for GROUPING). Use { properties: { "key": "value" } } for custom properties (string values only).';

const operationSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('add_element'),
    type: z.string().min(1).describe(TYPE_DESCRIPTION),
    name: z.string().min(1).max(200),
    description: z.string().max(4000).optional(),
    set: z.record(z.string(), z.unknown()).optional().describe(SET_DESCRIPTION),
    ...opBase,
  }),
  z.object({
    op: z.literal('update_element'),
    ref: z.string().min(1),
    set: z.record(z.string(), z.unknown()).describe(SET_DESCRIPTION),
    ...opBase,
  }),
  z.object({
    op: z.literal('add_relation'),
    type: z.string().min(1).describe(TYPE_DESCRIPTION),
    source: z.string().min(1),
    target: z.string().min(1),
    ...opBase,
  }),
  z.object({
    op: z.literal('remove'),
    ref: z.string().min(1),
    ...opBase,
  }),
  z.object({
    op: z.literal('place'),
    ref: z.string().min(1),
    x: z.number().optional(),
    y: z.number().optional(),
    w: z.number().positive().optional(),
    h: z.number().positive().optional(),
    strategy: z.enum(['below', 'right', 'inside', 'row', 'grid']).optional(),
    anchor: z.string().min(1).optional(),
    gap: z.number().optional(),
    refs: z.array(z.string().min(1)).max(200).optional(),
    ...opBase,
  }),
  z.object({
    op: z.literal('auto_layout'),
    container: z.string().min(1).optional(),
    ...opBase,
  }),
  // lw-chg-033 P4/E4: new view/composite operations.
  z.object({
    op: z.literal('update_view'),
    viewId: z.string().min(1),
    name: z.string().min(1).max(200).optional(),
    description: z.string().max(4000).optional(),
    edgeRouting: z.enum(['orthogonal', 'straight']).optional(),
    ...opBase,
  }),
  z.object({
    op: z.literal('upsert_composite'),
    id: z.string().min(1),
    label: z.string().min(1).max(200),
    x: z.number(),
    y: z.number(),
    width: z.number().positive(),
    height: z.number().positive(),
    refs: z.array(z.string().min(1)).max(200).optional(),
    ...opBase,
  }),
  z.object({
    op: z.literal('remove_composite'),
    id: z.string().min(1),
    ...opBase,
  }),
]);

const actInputSchema = z.object({
  modelId: z.string().min(1),
  viewId: z.string().min(1).optional(),
  baseRevision: z.string().regex(/^sha256:[0-9a-f]{64}$/),
  reason: z.string().max(4000),
  source: z.object({
    kind: z.enum(['agent', 'collector', 'import', 'human']),
    confidence: z.number().min(0).max(1).optional(),
  }),
  operations: z.array(operationSchema).max(200),
  /** When true, validate and preview only; create no proposal and no audit allow. */
  dryRun: z.boolean().optional(),
  /** lw-chg-016 AC-1/AC-2: repeat-safe calls; the key is stored with the proposal. */
  idempotencyKey: z.string().regex(/^[A-Za-z0-9._-]{1,128}$/).optional(),
  /** lw-chg-033 P4/E3: include full model JSON preview. Defaults to false (compact). */
  includePreview: z.boolean().optional(),
});

const opResultSchema = z.object({
  ok: z.boolean(),
  id: z.string().optional(),
  error: z.string().optional(),
  hint: z.string().optional(),
  warnings: z.array(z.object({ code: z.string(), ref: z.string(), message: z.string() })).optional(),
});

const actOutputSchema = z.object({
  proposalId: z.string().optional(),
  status: z.enum(['pending', 'dry_run']).optional(),
  dryRun: z.boolean().optional(),
  results: z.array(opResultSchema),
  preview: z.record(z.string(), z.unknown()),
  warnings: z.array(z.object({ code: z.string(), ref: z.string(), message: z.string() })),
  conflicts: z.array(z.string()),
});

const listModelsInputSchema = z.object({});
const getModelInputSchema = z.object({
  modelId: z.string().min(1),
  viewId: z.string().min(1).optional(),
});
const proposalListInputSchema = z.object({
  modelId: z.string().min(1).optional(),
  status: z.enum(['pending', 'all']).optional(),
});
const proposalGetInputSchema = z.object({
  modelId: z.string().min(1),
  proposalId: z.string().min(1),
});
const validateOperationsInputSchema = z.object({
  modelId: z.string().min(1),
  viewId: z.string().min(1).optional(),
  operations: z.array(operationSchema).max(200),
  /** lw-chg-033 P4/E3: include full model JSON preview. Defaults to false (compact). */
  includePreview: z.boolean().optional(),
});
const renderPngInputSchema = z.object({
  modelId: z.string().min(1),
  viewId: z.string().min(1).optional(),
  /** lw-chg-033 P1/B3: render a pending proposal instead of the live model. */
  proposalId: z.string().min(1).optional(),
});
/**
 * lw-chg-032 P7.6 (ADR-022 decision 5): set_view_profile writes only the
 * view's profile reference. modelId scopes the write like every other tool
 * (views are per-model; an unscoped write would be ambiguous).
 */
const setViewProfileInputSchema = z.object({
  modelId: z.string().min(1),
  viewId: z.string().min(1),
  profileId: z.string().min(1),
});

// lw-chg-034 Pillar 1 (AC-4): impact_analysis input.
const impactAnalysisInputSchema = z.object({
  modelId: z.string().min(1),
  elementId: z.string().min(1),
  direction: z.enum(['upstream', 'downstream', 'both']).optional(),
  maxDepth: z.number().int().min(1).max(10).optional(),
});

// lw-chg-034 Pillar 2 (AC-7): doc tool inputs.
const docListInputSchema = z.object({
  nodeId: z.string().min(1).optional(),
  viewId: z.string().min(1).optional(),
  kind: z.enum(['adr', 'note']).optional(),
  status: z.string().min(1).optional(),
});
const docGetInputSchema = z.object({
  path: z.string().min(1),
});
const docSearchInputSchema = z.object({
  query: z.string().min(1),
});

type ToolResult = {
  content: ({ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string })[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};
const sourceSchema = z.object({
  kind: z.enum(['agent', 'collector', 'import', 'human']),
  confidence: z.number().min(0).max(1).optional(),
});

// lw-chg-034 AC-8: doc_propose - agent-authored doc create/update via proposal.
const docProposeInputSchema = z.object({
  modelId: z.string().min(1),
  path: z.string().min(1).describe('Target path relative to docs/, e.g. "adr/ADR-001-x.md" or "notes/overview.md". Must start with "adr/" or "notes/".'),
  content: z.string().min(1).describe('Markdown content for the doc.'),
  reason: z.string().max(4000),
  source: sourceSchema,
});

/** lw-chg-014 AC-4: model_create needs a name and exactly one of templateId / archjson. */
const modelCreateInputSchema = z.object({
  name: z.string().min(1).max(200),
  templateId: z.string().regex(/^[A-Za-z0-9._-]+$/).optional(),
  archjson: z.string().min(1).optional(),
  reason: z.string().max(4000),
  source: sourceSchema,
  idempotencyKey: z.string().regex(/^[A-Za-z0-9._-]{1,128}$/).optional(),
});

/** lw-chg-014 AC-5/AC-9: canvas_import carries a whole document against one base revision. */
const canvasImportInputSchema = z.object({
  modelId: z.string().min(1),
  baseRevision: z.string().regex(/^sha256:[0-9a-f]{64}$/),
  archjson: z.string().min(1).optional(),
  requirements: requirementModuleSchema.optional(),
  reason: z.string().max(4000),
  source: sourceSchema,
  idempotencyKey: z.string().regex(/^[A-Za-z0-9._-]{1,128}$/).optional(),
});

/**
 * One error shape for MCP tools (lw-chg-010): isError: true with the error
 * object as structuredContent and its message as text content.
 */
function toolErrorShape(err: { code: string; message: string; hint?: string; details?: Record<string, unknown>; doc?: string }): ToolResult {
  return {
    content: [{ type: 'text', text: err.message }],
    structuredContent: err as unknown as Record<string, unknown>,
    isError: true,
  };
}

/** Read the clientInfo visible to a tool call: envelope first (modern era), then the pinned initialize (stdio). */
function clientInfoAtCall(extra: unknown, server: { getClientVersion(): McpClientInfo | undefined }, fallback: McpClientInfo | null): McpClientInfo | null {
  const env = (extra as { mcpReq?: { envelope?: Record<string, unknown> } } | undefined)?.mcpReq?.envelope;
  const fromEnvelope = env?.[CLIENT_INFO_META_KEY];
  if (fromEnvelope && typeof fromEnvelope === 'object') {
    const c = fromEnvelope as { name?: unknown; version?: unknown };
    if (typeof c.name === 'string' && typeof c.version === 'string') return { name: c.name, version: c.version };
  }
  const pinned = server.getClientVersion();
  if (pinned && typeof pinned.name === 'string' && typeof pinned.version === 'string') {
    return { name: pinned.name, version: pinned.version };
  }
  return fallback;
}

async function mcpModelNotFound(deps: CanvasMcpDeps): Promise<WorkspaceError> {
  const models = await listModels(deps.archjsonDir);
  return modelNotFound(models.map((m) => ({ id: m.id, name: m.name })));
}

/** Innermost view container whose bounds contain the node center, if any. */
function containerOfNode(
  containers: NonNullable<ArchProject['views'][number]['containers']> | undefined,
  vn: { x: number; y: number; width?: number; height?: number },
): string | undefined {
  if (!containers || containers.length === 0) return undefined;
  const cx = vn.x + (vn.width ?? 160) / 2;
  const cy = vn.y + (vn.height ?? 64) / 2;
  let best: { id: string; area: number } | undefined;
  for (const c of containers) {
    if (cx < c.x || cy < c.y || cx > c.x + c.width || cy > c.y + c.height) continue;
    const area = c.width * c.height;
    if (!best || area < best.area) best = { id: c.id, area };
  }
  return best?.id;
}

async function buildSnapshot(deps: CanvasMcpDeps, session: Session, args: z.infer<typeof snapshotInputSchema>) {
  const project = await readCurrentModel(deps, args.modelId);
  if (!project) return { kind: 'error' as const, error: await mcpModelNotFound(deps) };
  const canEdit = await deps.policy.allow({
    action: 'write',
    principal: session.principal,
    resource: { kind: 'mcp', tool: 'canvas_act' },
  });
  const view = findView(project, args.viewId);
  // lw-chg-013: omitted include means the full snapshot (all keys).
  const include = new Set(args.include ?? [...SNAPSHOT_INCLUDE]);
  const revision = revisionOfProject(project);
  const pending = (await listProposals(deps.archjsonDir, args.modelId))
    .filter((p) => p.status === 'pending')
    .map((p) => ({
      id: p.id,
      author: { kind: p.provenance.principal.kind, id: p.provenance.principal.id },
      status: p.status,
    }));
  const snapshot: Record<string, unknown> = {
    modelId: args.modelId,
    viewId: view.id,
    revision,
    operations: canEdit ? [...CANVAS_OPERATIONS] : [],
    pendingProposals: pending,
  };
  if (include.has('catalog')) {
    snapshot.catalog = compactCatalog();
  }
  if (include.has('elements')) {
    snapshot.elements = project.elements.map((e) => ({
      id: e.id,
      type: e.type,
      name: e.name,
      ...(e.description !== undefined ? { description: e.description } : {}),
      ...(e.documentation !== undefined ? { documentation: e.documentation } : {}),
      ...(e.memberIds ? { memberIds: e.memberIds } : {}),
      ...(e.tags !== undefined ? { tags: e.tags } : {}),
      ...(e.properties !== undefined ? { properties: e.properties } : {}),
    }));
  }
  if (include.has('relations')) {
    snapshot.relations = project.relations.map((r) => ({
      id: r.id,
      type: r.type,
      source: r.source,
      target: r.target,
      ...(r.label !== undefined ? { label: r.label } : {}),
      ...(r.properties !== undefined ? { properties: r.properties } : {}),
    }));
  }
  if (include.has('layout')) {
    snapshot.layout = view.viewNodes.map((vn) => {
      const container = containerOfNode(view.containers, vn);
      return {
        ref: vn.elementId,
        x: vn.x,
        y: vn.y,
        ...(vn.width !== undefined ? { w: vn.width } : {}),
        ...(vn.height !== undefined ? { h: vn.height } : {}),
        ...(container !== undefined ? { container } : {}),
      };
    });
  }
  if (include.has('view')) {
    snapshot.view = {
      id: view.id,
      name: view.name,
      ...(view.description !== undefined ? { description: view.description } : {}),
      ...(view.style !== undefined ? { style: view.style } : {}),
      ...(view.edgeRouting !== undefined ? { edgeRouting: view.edgeRouting } : {}),
      ...(view.containers !== undefined ? { containers: view.containers } : {}),
      ...(view.compositeSymbols !== undefined ? { compositeSymbols: view.compositeSymbols } : {}),
      ...(view.presentationDefaults !== undefined ? { presentationDefaults: view.presentationDefaults } : {}),
      // Full view projections so snapshotToArchjson can round-trip (AC-2).
      viewNodes: view.viewNodes,
      viewEdges: view.viewEdges,
    };
    // Project-level presentation lives beside the view so round-trip can restore it.
    if (project.presentationDefaults !== undefined) {
      snapshot.presentationDefaults = project.presentationDefaults;
    }
    if (project.aspectPresentation !== undefined) {
      snapshot.aspectPresentation = project.aspectPresentation;
    }
  }
  return { kind: 'ok' as const, snapshot };
}

/** Map stored proposal status to the MCP lifecycle vocabulary (pending | accepted | rejected). */
function mcpProposalStatus(p: Proposal): 'pending' | 'accepted' | 'rejected' {
  if (p.status === 'accepted') return 'accepted';
  if (p.status === 'rejected') return 'rejected';
  return 'pending';
}

async function proposalPublicView(archjsonDir: string, p: Proposal, currentRevision: string | null) {
  // lw-chg-033 P3/D5: decided proposals are never stale. The stored 'stale'
  // status and the computed staleness helpers both short-circuit for
  // non-pending proposals.
  const stale = p.status === 'stale' || isProposalStale(p, currentRevision) || (await isModelCreateProposalStale(archjsonDir, p));
  return {
    id: p.id,
    modelId: p.modelId,
    kind: p.kind ?? 'operations',
    status: mcpProposalStatus(p),
    stale,
    author: p.provenance.principal,
    client: p.provenance.client,
    reason: p.provenance.reason,
    baseRevision: p.baseRevision ?? null,
    ...(p.name !== undefined ? { name: p.name } : {}),
    ...(p.templateId !== undefined ? { templateId: p.templateId } : {}),
    ...(p.diffSummary !== undefined ? { diffSummary: p.diffSummary } : {}),
    createdAt: p.provenance.createdAt,
    decision: p.decidedBy
      ? { principal: p.decidedBy, decidedAt: p.decidedAt ?? null }
      : null,
    results: p.results,
  };
}

/** Tool descriptors for tools/list (JSON Schema from the zod v4 schemas). */
function toolDescriptors(canEdit: boolean, canSetViewProfile: boolean) {
  const snapshot = {
    name: 'canvas_snapshot',
    title: 'Canvas snapshot',
    description:
      'Full view of one model: elements (with tags and documentation), relations (with labels), layout with container membership, view metadata, catalog, allowed operations, and pending proposals. Gate fields with include; omit include for all. Read-only.',
    inputSchema: z.toJSONSchema(snapshotInputSchema) as { type: 'object'; [k: string]: unknown },
  };
  const listModels = {
    name: 'list_models',
    title: 'List models',
    description: 'List models the caller may read: id, name, views, revision.',
    inputSchema: z.toJSONSchema(listModelsInputSchema) as { type: 'object'; [k: string]: unknown },
  };
  const getModel = {
    name: 'get_model',
    title: 'Get model',
    description:
      'Return the whole document, or one view with the same fidelity as canvas_snapshot when viewId is set. Read-only.',
    inputSchema: z.toJSONSchema(getModelInputSchema) as { type: 'object'; [k: string]: unknown },
  };
  const proposalList = {
    name: 'proposal_list',
    title: 'List proposals',
    description: 'List proposals for a model with status, stale, author, client, decision and timestamps. Read-only.',
    inputSchema: z.toJSONSchema(proposalListInputSchema) as { type: 'object'; [k: string]: unknown },
  };
  const proposalGet = {
    name: 'proposal_get',
    title: 'Get proposal',
    description: 'Return one proposal by id with status, stale, author, client, decision and timestamps. Read-only.',
    inputSchema: z.toJSONSchema(proposalGetInputSchema) as { type: 'object'; [k: string]: unknown },
  };
  const describeTypeTool = {
    name: 'describe_type',
    title: 'Describe a type',
    description:
      'Describe one element type from the catalog: label, layer, allowed relations with direction, required and optional property keys with allowed values, default node size and one example. Read-only.',
    inputSchema: z.toJSONSchema(describeTypeInputSchema) as { type: 'object'; [k: string]: unknown },
  };
  const validateOps = {
    name: 'validate_operations',
    title: 'Validate operations',
    description:
      'Run the same validation and preview as canvas_act without creating a proposal or audit entry. Needs edit access.',
    inputSchema: z.toJSONSchema(validateOperationsInputSchema) as { type: 'object'; [k: string]: unknown },
  };
  const act = {
    name: 'canvas_act',
    title: 'Canvas act (proposal)',
    description:
      'Validate operations and create ONE proposal (or dryRun: true for validate-and-preview only). Operations: add_element, update_element, add_relation, remove, place, auto_layout. Never changes the model file; a person accepts the proposal in the review panel.',
    inputSchema: z.toJSONSchema(actInputSchema) as { type: 'object'; [k: string]: unknown },
    outputSchema: z.toJSONSchema(actOutputSchema) as { type: 'object'; [k: string]: unknown },
  };
  const renderPng = {
    name: 'render_png',
    title: 'Render view to PNG',
    description:
      'Render one view of a model to a PNG image (returned as image content). viewId omitted means the first view. Read-only.',
    inputSchema: z.toJSONSchema(renderPngInputSchema) as { type: 'object'; [k: string]: unknown },
  };
  const modelCreate = {
    name: 'model_create',
    title: 'Create model (proposal)',
    description:
      'Propose a NEW model: input {name, templateId? | archjson, reason, source}. Exactly one of templateId (a shipped template id) or archjson (the whole document as a string). Creates a model_create proposal with the full document, a diff summary and a rendered PNG preview; never creates the model. A person accepts it in the review panel. The target model id is <templateId>-<slug of name> (templateId "custom" for a raw document).',
    inputSchema: z.toJSONSchema(modelCreateInputSchema) as { type: 'object'; [k: string]: unknown },
  };
  const canvasImport = {
    name: 'canvas_import',
    title: 'Import document (proposal)',
    description:
      'Propose replacing a model with a whole .archjson document as ONE proposal against one baseRevision: {modelId, baseRevision, archjson, reason, source}. Supply requirements {module, bind: element IDs, items: requirement metadata} instead of archjson to bind a module. Not limited by the 200-operation cap; bounded by LW_IMPORT_MAX_BYTES (TOO_LARGE over the limit). Carries a diff summary and a rendered preview. A stale proposal cannot be accepted. A person accepts it in the review panel.',
    inputSchema: z.toJSONSchema(canvasImportInputSchema) as { type: 'object'; [k: string]: unknown },
  };
  const setViewProfile = {
    name: 'set_view_profile',
    title: 'Set view presentation profile',
    description:
      'Set the presentation profile reference of one view: {modelId, viewId, profileId}. Writes ONLY the view\'s profileId in the .archjson file (ADR-022 decision 5); elements, relations and every other model byte stay untouched (the semantic fingerprint of the model is unchanged). A direct write, not a proposal. profileId must be a known id: a project presentationProfiles id or a built-in (brand, plain).',
    inputSchema: z.toJSONSchema(setViewProfileInputSchema) as { type: 'object'; [k: string]: unknown },
  };
  // lw-chg-034 Pillar 1 (AC-4): read-only impact analysis over the dependency graph.
  const impactAnalysis = {
    name: 'impact_analysis',
    title: 'Impact analysis',
    description:
      'Read-only upstream/downstream dependency analysis for one element: {modelId, elementId, direction?, maxDepth?}. Returns impacted elements/relations with hop distance, crossed trustBoundary transitions, affected owner values, effectiveRequirements with grouping and module sources, and linked docs/ entries. Never mutates the model.',
    inputSchema: z.toJSONSchema(impactAnalysisInputSchema) as { type: 'object'; [k: string]: unknown },
  };
  // lw-chg-034 Pillar 2 (AC-7): read-only docs knowledge tools.
  const docList = {
    name: 'doc_list',
    title: 'List architecture docs',
    description:
      'List docs/ ADR and note entries with optional filtering by nodeId, viewId, kind (adr|note), status. Read-only.',
    inputSchema: z.toJSONSchema(docListInputSchema) as { type: 'object'; [k: string]: unknown },
  };
  const docGet = {
    name: 'doc_get',
    title: 'Get architecture doc',
    description: 'Return one docs/ entry by path with frontmatter refs and linked nodes/views. Read-only.',
    inputSchema: z.toJSONSchema(docGetInputSchema) as { type: 'object'; [k: string]: unknown },
  };
  const docSearch = {
    name: 'doc_search',
    title: 'Search architecture docs',
    description: 'Search docs/ entries by title or body text. Read-only.',
    inputSchema: z.toJSONSchema(docSearchInputSchema) as { type: 'object'; [k: string]: unknown },
  };
  // lw-chg-034 AC-8: proposal-gated doc create/update.
  const docPropose = {
    name: 'doc_propose',
    title: 'Propose doc create/update',
    description:
      'Propose creating or updating a docs/ entry (ADR or note) via the proposal review path: {modelId, path, content, reason, source}. Path must be relative to docs/ and start with "adr/" or "notes/". Content passes the secret-scan gate. Creates a pending proposal; a human accepts or rejects it before anything is written to docs/. Never writes directly.',
    inputSchema: z.toJSONSchema(docProposeInputSchema) as { type: 'object'; [k: string]: unknown },
  };
  const readTools = [snapshot, listModels, getModel, proposalList, proposalGet, describeTypeTool, renderPng, impactAnalysis, docList, docGet, docSearch];
  const writeTools = canEdit ? [validateOps, act, modelCreate, canvasImport, docPropose] : [];
  // lw-chg-032 P7.6: set_view_profile is gated on its own policy decision, not
  // on canvas_act edit access (ADR-022 decision 5: the OPA policy allows this
  // write for the agent role even when proposal writes are denied).
  return canSetViewProfile ? [...readTools, ...writeTools, setViewProfile] : [...readTools, ...writeTools];
}

type CallToolParams = { name: string; arguments?: Record<string, unknown> };

async function handleSnapshot(deps: CanvasMcpDeps, session: Session, rawArgs: unknown): Promise<ToolResult> {
  const parsed = snapshotInputSchema.safeParse(rawArgs);
  if (!parsed.success) return toolErrorShape({ code: 'VALIDATION_FAILED', message: `Invalid canvas_snapshot arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`, hint: 'Fix the arguments and retry.' });
  const built = await buildSnapshot(deps, session, parsed.data);
  if (built.kind === 'error') {
    return toolErrorShape(built.error as unknown as WorkspaceError);
  }
  return {
    content: [{ type: 'text', text: JSON.stringify(built.snapshot) }],
    structuredContent: built.snapshot,
  };
}

/** Canonical JSON (sorted keys) so equal bodies hash equal regardless of key order. */
function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v as Record<string, unknown>).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson((v as Record<string, unknown>)[k])}`).join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

function bodyHashOf(args: Record<string, unknown>): string {
  const { idempotencyKey: _drop, ...rest } = args;
  return `sha256:${createHash('sha256').update(canonicalJson(rest), 'utf8').digest('hex')}`;
}

/** lw-chg-016 post-merge: the stored proposal of this principal + key (optionally of one kind). */
function idempotentHit(proposals: Proposal[], key: string, principal: Principal, kind?: string): Proposal | undefined {
  return proposals.find(
    (p) =>
      p.idempotencyKey === key &&
      (kind === undefined || p.kind === kind) &&
      p.provenance.principal.kind === principal.type &&
      p.provenance.principal.id === principal.id,
  );
}

function idempotencyConflict(key: string, hit: Proposal): ToolResult {
  return toolErrorShape({
    code: 'CONFLICT',
    message: `idempotencyKey "${key}" was already used with a different body`,
    hint: 'Use a new idempotencyKey for a new request; the stored proposal is unchanged.',
    details: { proposalId: hit.id },
  });
}

export { isStaleModuleGraphError } from './mcp-errors.js';

/**
 * lw-chg-021 AC-9 (F9): the model-facing text is a short summary; the preview PNG
 * travels as an image content block and stays in structuredContent for clients.
 */
function documentProposalResult(output: Record<string, unknown>, previewPng?: string | null): ToolResult {
  const { preview: _preview, ...summary } = output;
  const content: ToolResult['content'] = [{ type: 'text', text: JSON.stringify(summary) }];
  if (previewPng) content.push({ type: 'image', data: previewPng, mimeType: 'image/png' });
  return { content, structuredContent: output };
}

async function handleAct(deps: CanvasMcpDeps, session: Session, rawArgs: unknown, clientInfo: McpClientInfo | null): Promise<ToolResult> {
  const parsed = actInputSchema.safeParse(rawArgs);
  if (!parsed.success) return toolErrorShape({ code: 'VALIDATION_FAILED', message: `Invalid canvas_act arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`, hint: 'Fix the arguments and retry.' });
  const args = parsed.data;

  // lw-chg-034 Pillar 1 (AC-3): secret-scan gate before any proposal is created.
  const secretFindings = scanForSecrets(args.operations);
  if (secretFindings.length > 0) {
    return toolErrorShape({
      code: 'SECRET_DETECTED',
      message: `Secret-scan gate: ${secretFindings.length} potential secret(s) detected in operations.`,
      hint: 'Remove secret values from operation payloads. Findings name field paths only, never secret values.',
      details: { findings: secretFindings },
    });
  }

  const principal: Principal = { ...session.principal, id: clientInfo?.name ?? session.principal.id };
  const project = await readCurrentModel(deps, args.modelId);
  if (!project) return toolErrorShape(await mcpModelNotFound(deps));
  // LW-FR-ACC-009: a direct call without edit gets the same denial as a canvas write.
  // lw-chg-022 AC-1/AC-2: the current model, the proposed operations and the
  // catalog go into the policy input as data, so graph rules can deny with a
  // reason code; the content hash is the cache revision (AC-4).
  const decision = await deps.policy.decide({
    action: 'write',
    principal,
    resource: {
      kind: 'mcp',
      tool: 'canvas_act',
      modelId: args.modelId,
      model: project,
      operations: args.operations,
      catalog: CATALOG_DOC,
    },
    revision: revisionOfProject(project),
  });
  if (!decision.allowed) {
    await deps.audit.deny(principal, 'mcp:canvas_act', 'canvas_act', 'mcp', {
      decisionId: decision.decisionId,
      reasonCode: decision.reasonCode,
      rule: decision.rule,
    });
    return toolErrorShape({
      code: 'FORBIDDEN',
      message: decision.reasonCode ? `Forbidden by policy (${decision.reasonCode})` : 'Forbidden by policy',
      hint: 'Ask a principal with write access to call canvas_act.',
    });
  }

  // lw-chg-016 AC-1/AC-2: idempotency dedupe by principal + key, stored on the
  // proposal file so a repeat after a restart returns the same proposal.
  const idemKey = args.idempotencyKey;
  let idemHash: string | null = null;
  if (idemKey) {
    idemHash = bodyHashOf(args as Record<string, unknown>);
    const hit = (await listProposals(deps.archjsonDir, args.modelId)).find(
      (p) =>
        p.idempotencyKey === idemKey &&
        p.provenance.principal.kind === principal.type &&
        p.provenance.principal.id === principal.id,
    );
    if (hit) {
      if (hit.bodyHash !== idemHash) {
        return toolErrorShape({
          code: 'CONFLICT',
          message: `idempotencyKey "${idemKey}" was already used with a different body`,
          hint: 'Use a new idempotencyKey for a new request; the stored proposal is unchanged.',
          details: { proposalId: hit.id },
        });
      }
      // Same key + same body: return the stored proposal, no new audit entry.
      const output = {
        proposalId: hit.id,
        status: hit.status,
        results: hit.results ?? [],
        preview: {},
        warnings: [],
        conflicts: [] as string[],
        idempotentReplay: true,
      };
      return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output };
    }
  }

  // Provenance is validated server-side; the caller cannot set the principal.
  const provErr = validateProvenance({
    source: args.source as { kind: string; confidence?: number },
    operations: args.operations as ProposalOperation[],
  });
  if (provErr) return toolErrorShape({ code: 'VALIDATION_FAILED', message: provErr, hint: 'Fix the provenance fields and retry.' });

  const dryRun = args.dryRun === true;

  // LW-FR-AGT-014: open proposal limit per principal (skipped for dryRun).
  if (!dryRun) {
    const limit = openProposalLimit();
    const open = await countOpenProposals(deps.archjsonDir, args.modelId, { kind: principal.type, id: principal.id });
    if (open >= limit) {
      const msg = `Open proposal limit reached: ${open} of ${limit} allowed for this principal`;
      await deps.audit.deny(principal, 'mcp:canvas_act', `limit:${limit}`, 'mcp');
      return toolErrorShape({ code: 'PROPOSAL_LIMIT', message: msg, hint: 'Wait for a pending proposal to be accepted or rejected.' });
    }
  }

  // Atomic validation: any failing operation rejects the whole call.
  const outcome = validateOperations(project, args.viewId, args.operations as ProposalOperation[]);
  if (!outcome.ok) {
    const detail = outcome.errors.map((e) => `index ${e.index}: ${e.message}`).join('; ');
    return toolErrorShape({
      code: 'VALIDATION_FAILED',
      message: `canvas_act rejected, no proposal created. ${detail}`,
      hint: 'Fix the operations and retry.',
      details: { results: outcome.results, errors: outcome.errors },
    });
  }

  const { preview, results } = await applyOperations(project, args.viewId, args.operations as ProposalOperation[]);
  const warnings = validateLayout(preview, args.viewId);

  if (dryRun) {
    // lw-chg-033 P4/E3: compact response by default; full preview only on opt-in.
    const includePreview = args.includePreview === true;
    const output: Record<string, unknown> = {
      dryRun: true as const,
      status: 'dry_run' as const,
      results,
      warnings,
      conflicts: [] as string[],
    };
    if (includePreview) {
      output.preview = preview as unknown as Record<string, unknown>;
    } else {
      output.counts = {
        elements: preview.elements.length,
        relations: preview.relations.length,
        views: preview.views.length,
      };
    }
    return {
      content: [{ type: 'text', text: JSON.stringify(output) }],
      structuredContent: output,
    };
  }

  const proposal = await createProposal(deps.archjsonDir, {
    modelId: args.modelId,
    baseRevision: args.baseRevision,
    operations: args.operations as ProposalOperation[],
    // Store the resolved preview so resolveProposalProject never re-applies
    // operations (which would duplicate elements after the base model changes).
    resolvedProject: preview,
    ...(idemKey ? { idempotencyKey: idemKey, bodyHash: idemHash ?? undefined } : {}),
    provenance: {
      principal: { kind: principal.type, id: principal.id },
      client: clientInfo,
      transport: session.transport,
      createdAt: new Date().toISOString(),
      source: { kind: args.source.kind },
      reason: args.reason,
    },
    status: 'pending',
    results,
  });
  await deps.audit.allow(principal, 'mcp:canvas_act', `proposal:${proposal.id}`, 'mcp');
  // lw-chg-033 P4/E3: compact response by default; full preview only on opt-in.
  const includePreview = args.includePreview === true;
  const output: Record<string, unknown> = {
    proposalId: proposal.id,
    status: 'pending' as const,
    results,
    warnings,
    conflicts: [] as string[],
  };
  if (includePreview) {
    output.preview = preview as unknown as Record<string, unknown>;
  } else {
    output.counts = {
      elements: preview.elements.length,
      relations: preview.relations.length,
      views: preview.views.length,
    };
  }
  return {
    content: [{ type: 'text', text: JSON.stringify(output) }],
    structuredContent: output,
  };
}

/** lw-chg-015 AC-1: describe_type returns the full metadata of one catalog type. */
async function handleDescribeType(deps: CanvasMcpDeps, rawArgs: unknown): Promise<ToolResult> {
  const parsed = describeTypeInputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return toolErrorShape({
      code: 'VALIDATION_FAILED',
      message: `Invalid describe_type arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      hint: 'Pass {"type": "<TYPE>"} with a type from the canvas_snapshot catalog.',
    });
  }
  const described = describeType(parsed.data.type);
  if (!described) {
    return toolErrorShape({
      code: 'VALIDATION_FAILED',
      message: `type "${parsed.data.type}" is not in the catalog`,
      hint: 'Call canvas_snapshot with include ["catalog"] and pick a type from it.',
      details: { catalog: Object.keys(CATALOG_TYPES) },
    });
  }
  return { content: [{ type: 'text', text: JSON.stringify(described) }], structuredContent: described as unknown as Record<string, unknown> };
}

/** lw-chg-014 AC-1/AC-4: model_create stores a model_create proposal, never a model. */
async function handleModelCreate(deps: CanvasMcpDeps, session: Session, rawArgs: unknown, clientInfo: McpClientInfo | null): Promise<ToolResult> {
  const parsed = modelCreateInputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return toolErrorShape({ code: 'VALIDATION_FAILED', message: `Invalid model_create arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`, hint: 'Fix the arguments and retry.' });
  }
  const args = parsed.data;
  const principal: Principal = { ...session.principal, id: clientInfo?.name ?? session.principal.id };
  const allowed = await deps.policy.allow({
    action: 'write',
    principal,
    resource: { kind: 'mcp', tool: 'model_create' },
  });
  if (!allowed) {
    await deps.audit.deny(principal, 'mcp:model_create', 'model_create', 'mcp');
    return toolErrorShape({ code: 'FORBIDDEN', message: 'Forbidden by policy', hint: 'Ask a principal with write access to call model_create.' });
  }
  // lw-chg-016 post-merge AC-1/AC-2: same key + same body replays the stored proposal.
  const idemKey = args.idempotencyKey;
  let idemHash: string | null = null;
  if (idemKey) {
    idemHash = bodyHashOf(args as Record<string, unknown>);
    const hit = idempotentHit(await listModelCreateProposals(deps.archjsonDir), idemKey, principal, 'model_create');
    if (hit) {
      if (hit.bodyHash !== idemHash) return idempotencyConflict(idemKey, hit);
      const output = {
        proposalId: hit.id,
        modelId: hit.modelId,
        kind: 'model_create',
        status: hit.status,
        diffSummary: hit.diffSummary,
        preview: hit.previewPng ? { format: 'png', base64: hit.previewPng } : null,
        idempotentReplay: true,
      };
      return documentProposalResult(output, hit.previewPng);
    }
  }
  try {
    const { proposal, modelId } = await createModelCreateProposal({
      archjsonDir: deps.archjsonDir,
      templatesDir: deps.templatesDir,
      fontsDir: deps.fontsDir,
      name: args.name,
      templateId: args.templateId,
      archjsonRaw: args.archjson,
      reason: args.reason,
      sourceKind: args.source.kind,
      principal: { kind: principal.type, id: principal.id },
      client: clientInfo,
      transport: session.transport,
      ...(idemKey ? { idempotencyKey: idemKey, bodyHash: idemHash ?? undefined } : {}),
    });
    await deps.audit.allow(principal, 'mcp:model_create', `proposal:${proposal.id}`, 'mcp');
    const output = {
      proposalId: proposal.id,
      modelId,
      kind: 'model_create',
      status: 'pending' as const,
      diffSummary: proposal.diffSummary,
      preview: proposal.previewPng ? { format: 'png', base64: proposal.previewPng } : null,
    };
    return documentProposalResult(output, proposal.previewPng);
  } catch (e) {
    const we = e as WsError;
    if (we && typeof we.code === 'string') return toolErrorShape(we);
    throw e;
  }
}

/** lw-chg-014 AC-5/AC-7/AC-9: canvas_import stores one whole-document proposal. */
async function handleCanvasImport(deps: CanvasMcpDeps, session: Session, rawArgs: unknown, clientInfo: McpClientInfo | null): Promise<ToolResult> {
  const parsed = canvasImportInputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return toolErrorShape({ code: 'VALIDATION_FAILED', message: `Invalid canvas_import arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`, hint: 'Fix the arguments and retry.' });
  }
  const args = parsed.data;

  // lw-chg-034 Pillar 1 (AC-3): secret-scan gate on the imported document.
  if (!!args.archjson === !!args.requirements) {
    return toolErrorShape({ code: 'VALIDATION_FAILED', message: 'Supply either archjson or requirements.' });
  }
  let payload: unknown = args.requirements;
  if (args.archjson) {
    try { payload = JSON.parse(args.archjson); }
    catch { return toolErrorShape({ code: 'VALIDATION_FAILED', message: 'Invalid import JSON.' }); }
  }
  const importFindings = scanForSecrets(payload);
  if (importFindings.length > 0) {
    return toolErrorShape({
      code: 'SECRET_DETECTED',
      message: `Secret-scan gate: ${importFindings.length} potential secret(s) detected in the imported document.`,
      hint: 'Remove secret values before importing. Findings name field paths only, never secret values.',
      details: { findings: importFindings },
    });
  }

  const principal: Principal = { ...session.principal, id: clientInfo?.name ?? session.principal.id };
  const allowed = await deps.policy.allow({
    action: 'write',
    principal,
    resource: { kind: 'mcp', tool: 'canvas_import' },
  });
  if (!allowed) {
    await deps.audit.deny(principal, 'mcp:canvas_import', 'canvas_import', 'mcp');
    return toolErrorShape({ code: 'FORBIDDEN', message: 'Forbidden by policy', hint: 'Ask a principal with write access to call canvas_import.' });
  }
  // lw-chg-016 post-merge AC-1/AC-2: same key + same body replays the stored proposal.
  const idemKey = args.idempotencyKey;
  let idemHash: string | null = null;
  if (idemKey) {
    idemHash = bodyHashOf(args as Record<string, unknown>);
    const hit = idempotentHit(await listProposals(deps.archjsonDir, args.modelId), idemKey, principal, 'import');
    if (hit) {
      if (hit.bodyHash !== idemHash) return idempotencyConflict(idemKey, hit);
      const output = {
        proposalId: hit.id,
        modelId: args.modelId,
        kind: 'import',
        status: hit.status,
        diffSummary: hit.diffSummary,
        preview: hit.previewPng ? { format: 'png', base64: hit.previewPng } : null,
        idempotentReplay: true,
      };
      return documentProposalResult(output, hit.previewPng);
    }
  }
  try {
    const current = await readCurrentModel(deps, args.modelId);
    if (!current) return toolErrorShape(await mcpModelNotFound(deps));
    let archjsonRaw = args.archjson;
    if (args.requirements) {
      if (revisionOfProject(current) !== args.baseRevision) {
        return toolErrorShape({ code: 'STALE_PROPOSAL', message: 'Refresh the model before importing.' });
      }
      try { archjsonRaw = stringifyArchProject(bindRequirements(current, args.requirements)); }
      catch { return toolErrorShape({ code: 'VALIDATION_FAILED', message: 'Invalid requirement bindings or adoption.' }); }
    }
    const proposal = await createImportProposal({
      current,
      archjsonDir: deps.archjsonDir,
      fontsDir: deps.fontsDir,
      modelId: args.modelId,
      baseRevision: args.baseRevision,
      archjsonRaw: archjsonRaw!,
      reason: args.reason,
      sourceKind: args.source.kind,
      principal: { kind: principal.type, id: principal.id },
      client: clientInfo,
      transport: session.transport,
      ...(idemKey ? { idempotencyKey: idemKey, bodyHash: idemHash ?? undefined } : {}),
    });
    await deps.audit.allow(principal, 'mcp:canvas_import', `proposal:${proposal.id}`, 'mcp');
    const output = {
      proposalId: proposal.id,
      modelId: args.modelId,
      kind: 'import',
      status: 'pending' as const,
      diffSummary: proposal.diffSummary,
      preview: proposal.previewPng ? { format: 'png', base64: proposal.previewPng } : null,
    };
    return documentProposalResult(output, proposal.previewPng);
  } catch (e) {
    const we = e as WsError;
    if (we && typeof we.code === 'string') return toolErrorShape(we);
    throw e;
  }
}

async function handleListModels(deps: CanvasMcpDeps): Promise<ToolResult> {
  const models = await listModels(deps.archjsonDir);
  const out = [];
  for (const m of models) {
    const project = await readCurrentModel(deps, m.id);
    out.push({
      id: m.id,
      name: m.name,
      views: m.views,
      revision: project ? revisionOfProject(project) : null,
    });
  }
  return { content: [{ type: 'text', text: JSON.stringify({ models: out }) }], structuredContent: { models: out } };
}

async function handleGetModel(deps: CanvasMcpDeps, session: Session, rawArgs: unknown): Promise<ToolResult> {
  const parsed = getModelInputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return toolErrorShape({
      code: 'VALIDATION_FAILED',
      message: `Invalid get_model arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      hint: 'Fix the arguments and retry.',
    });
  }
  const { modelId, viewId } = parsed.data;
  if (viewId) {
    const built = await buildSnapshot(deps, session, { modelId, viewId });
    if (built.kind === 'error') return toolErrorShape(built.error as unknown as WorkspaceError);
    return {
      content: [{ type: 'text', text: JSON.stringify(built.snapshot) }],
      structuredContent: built.snapshot,
    };
  }
  const project = await readCurrentModel(deps, modelId);
  if (!project) return toolErrorShape(await mcpModelNotFound(deps));
  const body = { modelId, revision: revisionOfProject(project), project };
  return { content: [{ type: 'text', text: JSON.stringify(body) }], structuredContent: body as unknown as Record<string, unknown> };
}

async function handleProposalList(deps: CanvasMcpDeps, rawArgs: unknown): Promise<ToolResult> {
  const parsed = proposalListInputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return toolErrorShape({
      code: 'VALIDATION_FAILED',
      message: `Invalid proposal_list arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      hint: 'Fix the arguments and retry.',
    });
  }

  // lw-chg-033 P4/E1: modelId is optional. When omitted, list proposals across
  // all models plus pending model_create proposals.
  if (!parsed.data.modelId) {
    const allProposals: { p: Proposal; current: string | null }[] = [];
    const models = await listModels(deps.archjsonDir);
    for (const m of models) {
      const project = await readCurrentModel(deps, m.id);
      const current = project ? revisionOfProject(project) : null;
      const props = await listProposals(deps.archjsonDir, m.id);
      allProposals.push(...props.map((p) => ({ p, current })));
    }
    const creates = await listModelCreateProposals(deps.archjsonDir);
    allProposals.push(...creates.map((p) => ({ p, current: null })));

    let filtered = allProposals;
    if (parsed.data.status === 'pending') {
      filtered = allProposals.filter(({ p }) => p.status === 'pending' || p.status === 'stale');
    }
    const proposals = await Promise.all(
      filtered.map(({ p, current }) => proposalPublicView(deps.archjsonDir, p, current)),
    );
    return {
      content: [{ type: 'text', text: JSON.stringify({ proposals }) }],
      structuredContent: { proposals },
    };
  }

  const project = await readCurrentModel(deps, parsed.data.modelId);
  if (!project) {
    // lw-chg-021 AC-8 (F8): a model_create proposal's target id may not exist yet;
    // resolve it like REST does instead of answering MODEL_NOT_FOUND.
    const creates = (await listModelCreateProposals(deps.archjsonDir)).filter((p) => p.modelId === parsed.data.modelId);
    if (creates.length === 0) return toolErrorShape(await mcpModelNotFound(deps));
    const proposals = await Promise.all(creates.map((p) => proposalPublicView(deps.archjsonDir, p, null)));
    return {
      content: [{ type: 'text', text: JSON.stringify({ proposals }) }],
      structuredContent: { proposals },
    };
  }
  const current = revisionOfProject(project);
  let proposalList = await listProposals(deps.archjsonDir, parsed.data.modelId);
  if (parsed.data.status === 'pending') {
    proposalList = proposalList.filter((p) => p.status === 'pending' || p.status === 'stale');
  }
  const proposals = await Promise.all(
    proposalList.map((p) => proposalPublicView(deps.archjsonDir, p, current)),
  );
  return {
    content: [{ type: 'text', text: JSON.stringify({ proposals }) }],
    structuredContent: { proposals },
  };
}

async function handleProposalGet(deps: CanvasMcpDeps, rawArgs: unknown): Promise<ToolResult> {
  const parsed = proposalGetInputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return toolErrorShape({
      code: 'VALIDATION_FAILED',
      message: `Invalid proposal_get arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      hint: 'Fix the arguments and retry.',
    });
  }
  const project = await readCurrentModel(deps, parsed.data.modelId);
  if (!project) {
    // lw-chg-021 AC-8 (F8): read back a model_create proposal by its target id.
    const create = (await listModelCreateProposals(deps.archjsonDir)).find(
      (p) => p.modelId === parsed.data.modelId && p.id === parsed.data.proposalId,
    );
    if (!create) return toolErrorShape(await mcpModelNotFound(deps));
    const view = await proposalPublicView(deps.archjsonDir, create, null);
    return { content: [{ type: 'text', text: JSON.stringify(view) }], structuredContent: view };
  }
  const proposal = await readProposal(deps.archjsonDir, parsed.data.modelId, parsed.data.proposalId);
  if (!proposal) {
    return toolErrorShape({
      code: 'NOT_FOUND',
      message: `Proposal not found: ${parsed.data.proposalId}`,
      hint: 'List proposals with proposal_list and retry with a known id.',
    });
  }
  const view = await proposalPublicView(deps.archjsonDir, proposal, revisionOfProject(project));
  return { content: [{ type: 'text', text: JSON.stringify(view) }], structuredContent: view };
}

async function handleValidateOperations(
  deps: CanvasMcpDeps,
  session: Session,
  rawArgs: unknown,
): Promise<ToolResult> {
  const parsed = validateOperationsInputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return toolErrorShape({
      code: 'VALIDATION_FAILED',
      message: `Invalid validate_operations arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      hint: 'Fix the arguments and retry.',
    });
  }
  const principal = session.principal;
  const allowed = await deps.policy.allow({
    action: 'write',
    principal,
    resource: { kind: 'mcp', tool: 'validate_operations' },
  });
  if (!allowed) {
    await deps.audit.deny(principal, 'mcp:validate_operations', 'validate_operations', 'mcp');
    return toolErrorShape({
      code: 'FORBIDDEN',
      message: 'Forbidden by policy',
      hint: 'Ask a principal with edit access to call validate_operations.',
    });
  }
  const project = await readCurrentModel(deps, parsed.data.modelId);
  if (!project) return toolErrorShape(await mcpModelNotFound(deps));
  const ops = parsed.data.operations as ProposalOperation[];
  const outcome = validateOperations(project, parsed.data.viewId, ops);
  if (!outcome.ok) {
    // lw-chg-033 P3/D3: set isError: true on validation failure, matching canvas_act.
    return {
      content: [{ type: 'text', text: JSON.stringify({ ok: false, results: outcome.results }) }],
      structuredContent: { ok: false, results: outcome.results },
      isError: true,
    };
  }
  const { preview, results } = await applyOperations(project, parsed.data.viewId, ops);
  const warnings = validateLayout(preview, parsed.data.viewId);
  // lw-chg-033 P4/E3: compact response by default; full preview only on opt-in.
  const includePreview = parsed.data.includePreview === true;
  const output: Record<string, unknown> = {
    ok: true,
    results,
    warnings,
  };
  if (includePreview) {
    output.preview = preview as unknown as Record<string, unknown>;
  } else {
    output.counts = {
      elements: preview.elements.length,
      relations: preview.relations.length,
      views: preview.views.length,
    };
  }
  return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output };
}

/**
 * lw-chg-033 P1/B2: resolve the proposed ArchProject for a proposal id.
 * - model_create / import: the stored proposal document directly.
 * - operations: apply operations on a copy of the base model.
 * Returns null when the proposal or its base model cannot be resolved.
 * Shared by the UI preview endpoint and the MCP render_png extension (B3),
 * so both surfaces agree on what a proposal means.
 */
export type StructuredDiffItem = {
  id: string;
  name: string;
  type: string;
};

export type StructuredDiff = {
  added: { elements: StructuredDiffItem[]; relations: StructuredDiffItem[]; views: StructuredDiffItem[] };
  changed: { elements: StructuredDiffItem[]; relations: StructuredDiffItem[]; views: StructuredDiffItem[] };
  removed: { elements: StructuredDiffItem[]; relations: StructuredDiffItem[]; views: StructuredDiffItem[] };
};

/** lw-chg-033 P1/B4: compute a structured diff between base and preview projects. */
export function computeStructuredDiff(base: ArchProject | null, preview: ArchProject): StructuredDiff {
  const diff: StructuredDiff = {
    added: { elements: [], relations: [], views: [] },
    changed: { elements: [], relations: [], views: [] },
    removed: { elements: [], relations: [], views: [] },
  };

  const baseElements = new Map((base?.elements ?? []).map((e) => [e.id, e]));
  const baseRelations = new Map((base?.relations ?? []).map((r) => [r.id, r]));
  const baseViews = new Map((base?.views ?? []).map((v) => [v.id, v]));

  for (const el of preview.elements) {
    const b = baseElements.get(el.id);
    if (!b) {
      diff.added.elements.push({ id: el.id, name: el.name, type: el.type });
    } else if (JSON.stringify(b) !== JSON.stringify(el)) {
      diff.changed.elements.push({ id: el.id, name: el.name, type: el.type });
    }
  }
  for (const [id, b] of baseElements) {
    if (!preview.elements.some((e) => e.id === id)) {
      diff.removed.elements.push({ id, name: b.name, type: b.type });
    }
  }

  for (const rel of preview.relations) {
    const b = baseRelations.get(rel.id);
    if (!b) {
      diff.added.relations.push({ id: rel.id, name: rel.label ?? rel.id, type: rel.type });
    } else if (JSON.stringify(b) !== JSON.stringify(rel)) {
      diff.changed.relations.push({ id: rel.id, name: rel.label ?? rel.id, type: rel.type });
    }
  }
  for (const [id, b] of baseRelations) {
    if (!preview.relations.some((r) => r.id === id)) {
      diff.removed.relations.push({ id, name: b.label ?? id, type: b.type });
    }
  }

  for (const v of preview.views) {
    const b = baseViews.get(v.id);
    if (!b) {
      diff.added.views.push({ id: v.id, name: v.name, type: 'view' });
    } else if (JSON.stringify(b) !== JSON.stringify(v)) {
      diff.changed.views.push({ id: v.id, name: v.name, type: 'view' });
    }
  }
  for (const [id, b] of baseViews) {
    if (!preview.views.some((v) => v.id === id)) {
      diff.removed.views.push({ id, name: b.name, type: 'view' });
    }
  }

  return diff;
}

export async function resolveProposalProject(
  deps: CanvasMcpDeps,
  modelId: string,
  proposalId: string,
): Promise<{ project: ArchProject; viewIds: string[]; base: ArchProject | null; diff: StructuredDiff } | null> {
  // Try the model's proposal directory first, then model_create proposals.
  let proposal = await readProposal(deps.archjsonDir, modelId, proposalId);
  if (!proposal) {
    const creates = await listModelCreateProposals(deps.archjsonDir);
    proposal = creates.find((p) => p.modelId === modelId && p.id === proposalId) ?? null;
  }
  if (!proposal) return null;

  const kind = proposal.kind ?? 'operations';
  if (kind === 'model_create' || kind === 'import') {
    if (!proposal.document) return null;
    const base = kind === 'import' ? await readCurrentModel(deps, modelId) : null;
    return {
      project: proposal.document,
      viewIds: proposal.document.views.map((v) => v.id),
      base,
      diff: computeStructuredDiff(base, proposal.document),
    };
  }

  // operations: prefer the stored resolved preview (applied exactly once at
  // creation time). Fall back to re-applying only for legacy proposals that
  // predate the resolvedProject field.
  const base = await readCurrentModel(deps, modelId);
  if (!base) return null;
  if (proposal.resolvedProject) {
    return {
      project: proposal.resolvedProject,
      viewIds: proposal.resolvedProject.views.map((v) => v.id),
      base,
      diff: computeStructuredDiff(base, proposal.resolvedProject),
    };
  }
  const { preview } = await applyOperations(base, undefined, proposal.operations as ProposalOperation[]);
  return {
    project: preview,
    viewIds: preview.views.map((v) => v.id),
    base,
    diff: computeStructuredDiff(base, preview),
  };
}

/** lw-chg-017 AC-4: render one view of a model to PNG image content. */
async function handleRenderPng(deps: CanvasMcpDeps, rawArgs: unknown): Promise<ToolResult> {
  const parsed = renderPngInputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return toolErrorShape({
      code: 'VALIDATION_FAILED',
      message: `Invalid render_png arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      hint: 'Fix the arguments and retry.',
    });
  }

  // lw-chg-033 P1/B3: when proposalId is given, render the pending proposal
  // instead of the live model. Works for model_create (model does not exist
  // yet), import, and operations proposals (applied on a copy).
  if (parsed.data.proposalId) {
    const resolved = await resolveProposalProject(deps, parsed.data.modelId, parsed.data.proposalId);
    if (!resolved) {
      return toolErrorShape({
        code: 'NOT_FOUND',
        message: `Proposal not found or cannot be resolved: ${parsed.data.proposalId}`,
        hint: 'List proposals with proposal_list and retry with a known id.',
      });
    }
    const viewId = parsed.data.viewId ?? resolved.viewIds[0];
    if (parsed.data.viewId && !resolved.viewIds.includes(parsed.data.viewId)) {
      return toolErrorShape({
        code: 'NOT_FOUND',
        message: `View not found: ${parsed.data.viewId}`,
        hint: `Known views: ${resolved.viewIds.join(', ')}.`,
      });
    }
    const png = await renderArchJsonToPngBuffer(stringifyArchProject(resolved.project), {
      viewId: viewId ?? undefined,
      fontsDir: deps.fontsDir,
      iconPacks: deps.iconPacks,
    });
    const structured = {
      modelId: parsed.data.modelId,
      proposalId: parsed.data.proposalId,
      viewId: viewId ?? null,
      bytes: png.length,
      sha256: `sha256:${createHash('sha256').update(png).digest('hex')}`,
    };
    return {
      content: [
        { type: 'image', data: png.toString('base64'), mimeType: 'image/png' },
        { type: 'text', text: JSON.stringify(structured) },
      ],
      structuredContent: structured,
    };
  }

  const project = await readCurrentModel(deps, parsed.data.modelId);
  if (!project) return toolErrorShape(await mcpModelNotFound(deps));
  const viewId = parsed.data.viewId ?? project.views[0]?.id;
  if (parsed.data.viewId && !project.views.some((v) => v.id === parsed.data.viewId)) {
    return toolErrorShape({
      code: 'NOT_FOUND',
      message: `View not found: ${parsed.data.viewId}`,
      hint: `Known views: ${project.views.map((v) => v.id).join(', ')}.`,
    });
  }
  const png = await renderArchJsonToPngBuffer(stringifyArchProject(project), {
    viewId: viewId ?? undefined,
    fontsDir: deps.fontsDir,
    iconPacks: deps.iconPacks,
  });
  const structured = {
    modelId: parsed.data.modelId,
    viewId: viewId ?? null,
    bytes: png.length,
    sha256: `sha256:${createHash('sha256').update(png).digest('hex')}`,
  };
  return {
    content: [
      { type: 'image', data: png.toString('base64'), mimeType: 'image/png' },
      { type: 'text', text: JSON.stringify(structured) },
    ],
    structuredContent: structured,
  };
}

/**
 * Revision hash of a project, same formula as `revisionOfProject` in
 * proposals.ts. Kept local on purpose: the set_view_profile code path must
 * stay free of model-write modules (ADR-022 decision 5), and scripts/check-boundaries.ts
 * fails the build when it is not.
 */
function revisionHashOf(project: ArchProject): string {
  return `sha256:${createHash('sha256').update(stringifyArchProject(project), 'utf8').digest('hex')}`;
}

/**
 * lw-chg-032 P7.6 (ADR-022 decision 5): set the presentation profile reference
 * of one view. The ONLY field written is the view's `profileId`; elements,
 * relations and all other model data stay untouched (the unit test proves the
 * semantic fingerprint is unchanged and the saved file differs only in the
 * profile reference). This is a direct file-level write through models.ts,
 * deliberately NOT the proposal model and NOT the one write path (write-path.ts):
 * those can carry arbitrary L0 changes, which this tool must never do.
 *
 * Unknown profileId is rejected on write. `resolveProfile` stays lenient on
 * read (an unknown id in a hand-edited file falls back to the default
 * built-in), but a write tool must not silently accept a typo that would
 * resolve to `brand`; the error lists the known ids instead.
 */
async function handleSetViewProfile(
  deps: CanvasMcpDeps,
  session: Session,
  rawArgs: unknown,
  clientInfo: McpClientInfo | null,
): Promise<ToolResult> {
  const parsed = setViewProfileInputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return toolErrorShape({
      code: 'VALIDATION_FAILED',
      message: `Invalid set_view_profile arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      hint: 'Pass {"modelId": "...", "viewId": "...", "profileId": "..."} and retry.',
    });
  }
  const args = parsed.data;
  const principal: Principal = { ...session.principal, id: clientInfo?.name ?? session.principal.id };
  const project = await readCurrentModel(deps, args.modelId);
  if (!project) return toolErrorShape(await mcpModelNotFound(deps));
  const view = project.views.find((v) => v.id === args.viewId);
  if (!view) {
    return toolErrorShape({
      code: 'NOT_FOUND',
      message: `View not found: ${args.viewId}`,
      hint: `Known views: ${project.views.map((v) => v.id).join(', ')}.`,
    });
  }
  // Policy decision before any write. The resource carries no model and no
  // operations on purpose: the tool changes no L0 data, so the graph rules
  // have nothing to evaluate and cannot deny on pre-existing model content.
  const decision = await deps.policy.decide({
    action: 'write',
    principal,
    resource: {
      kind: 'mcp',
      tool: 'set_view_profile',
      modelId: args.modelId,
      viewId: args.viewId,
      profileId: args.profileId,
    },
    revision: revisionHashOf(project),
  });
  if (!decision.allowed) {
    await deps.audit.deny(principal, 'mcp:set_view_profile', `model:${args.modelId}:view:${args.viewId}`, 'mcp', {
      decisionId: decision.decisionId,
      reasonCode: decision.reasonCode,
      rule: decision.rule,
    });
    return toolErrorShape({
      code: 'FORBIDDEN',
      message: decision.reasonCode ? `Forbidden by policy (${decision.reasonCode})` : 'Forbidden by policy',
      hint: 'Ask a principal with write access to call set_view_profile.',
    });
  }
  // Known ids: project-level presentationProfiles plus the built-in profiles.
  const knownProfileIds = [
    ...(project.presentationProfiles ?? []).map((p) => p.id),
    ...BUILT_IN_PROFILES.map((p) => p.id),
  ];
  if (!knownProfileIds.includes(args.profileId)) {
    return toolErrorShape({
      code: 'VALIDATION_FAILED',
      message: `Unknown profileId "${args.profileId}"`,
      hint: `Known profile ids: ${knownProfileIds.join(', ')}.`,
      details: { knownProfileIds },
    });
  }
  // The one and only write: the view's profile reference. Nothing else changes.
  const patched: ArchProject = {
    ...project,
    views: project.views.map((v) => (v.id === args.viewId ? { ...v, profileId: args.profileId } : v)),
  };
  await writeModel(deps.archjsonDir, args.modelId, patched, principal.id);
  await deps.audit.allow(principal, 'mcp:set_view_profile', `model:${args.modelId}:view:${args.viewId}:profile:${args.profileId}`, 'mcp');
  const revision = revisionHashOf(patched);
  // lw-chg-016 AC-5 convention: every successful write announces the new revision.
  publish('models.changed', { id: args.modelId, revision, source: 'mcp' });
  const output = {
    modelId: args.modelId,
    viewId: args.viewId,
    profileId: args.profileId,
    previousProfileId: view.profileId ?? null,
    revision,
  };
  return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output };
}

/** Build initialize instructions: workspace name, model list, propose-then-review. */
export async function buildMcpInstructions(deps: CanvasMcpDeps): Promise<string> {
  const models = await listModels(deps.archjsonDir);
  const modelLines =
    models.length === 0
      ? '- (no models yet)'
      : models.map((m) => `- ${m.id} (${m.name})`).join('\n');
  return [
    `You are connected to the ${MCP_SERVER_NAME} workspace MCP server.`,
    'Models in this workspace:',
    modelLines,
    'Workflow: explore with list_models, get_model and canvas_snapshot; validate with validate_operations or canvas_act dryRun; propose changes with canvas_act, propose a whole-document replacement with canvas_import, or propose a new model with model_create; a human reviews and accepts or rejects the proposal. Do not expect canvas_act, canvas_import or model_create to change the live model by themselves. Change how a view looks with set_view_profile: it writes only the view\'s presentation profile reference and never changes model data.',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// lw-chg-034 Pillar 1 (AC-4): impact_analysis - read-only dependency analysis.
// ---------------------------------------------------------------------------

async function handleImpactAnalysis(deps: CanvasMcpDeps, rawArgs: unknown): Promise<ToolResult> {
  const parsed = impactAnalysisInputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return toolErrorShape({ code: 'VALIDATION_FAILED', message: `Invalid impact_analysis arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`, hint: 'Fix the arguments and retry.' });
  }
  const { modelId, elementId, direction = 'both', maxDepth = 3 } = parsed.data;
  const project = await readCurrentModel(deps, modelId);
  if (!project) return toolErrorShape(await mcpModelNotFound(deps));

  const el = project.elements.find((e) => e.id === elementId);
  if (!el) {
    return toolErrorShape({ code: 'NOT_FOUND', message: `Element not found: ${elementId}`, hint: 'List elements with canvas_snapshot and retry with a known id.' });
  }

  // BFS over the relation graph.
  const visited = new Set<string>([elementId]);
  const impacted: { id: string; name: string; type: string; hop: number; direction: string; owner?: string; trustBoundary?: string }[] = [];
  const crossedBoundaries: { from: string; to: string; viaRelation: string }[] = [];
  const owners = new Set<string>();
  if (el.owner) owners.add(el.owner);

  const elMap = new Map(project.elements.map((e) => [e.id, e]));
  let frontier = [elementId];
  for (let depth = 1; depth <= maxDepth; depth++) {
    const next: string[] = [];
    for (const currentId of frontier) {
      const current = elMap.get(currentId);
      if (!current) continue;
      for (const rel of project.relations) {
        let neighborId: string | null = null;
        let dir: string = '';
        if ((direction === 'downstream' || direction === 'both') && rel.source === currentId) {
          neighborId = rel.target;
          dir = 'downstream';
        } else if ((direction === 'upstream' || direction === 'both') && rel.target === currentId) {
          neighborId = rel.source;
          dir = 'upstream';
        }
        if (!neighborId || visited.has(neighborId)) continue;
        visited.add(neighborId);
        const neighbor = elMap.get(neighborId);
        if (!neighbor) continue;
        impacted.push({
          id: neighbor.id,
          name: neighbor.name,
          type: neighbor.type,
          hop: depth,
          direction: dir,
          ...((neighbor as unknown as { owner?: string }).owner ? { owner: (neighbor as unknown as { owner: string }).owner } : {}),
          ...((neighbor as unknown as { trustBoundary?: string }).trustBoundary ? { trustBoundary: (neighbor as unknown as { trustBoundary: string }).trustBoundary } : {}),
        });
        if (neighbor.owner) owners.add(neighbor.owner);
        // Detect trust boundary crossings.
        const curTb = (current as unknown as { trustBoundary?: string }).trustBoundary;
        const nTb = (neighbor as unknown as { trustBoundary?: string }).trustBoundary;
        if (curTb && nTb && curTb !== nTb) {
          crossedBoundaries.push({ from: curTb, to: nTb, viaRelation: rel.id });
        }
        next.push(neighborId);
      }
    }
    frontier = next;
    if (frontier.length === 0) break;
  }

  // Linked docs (Pillar 2 integration).
  let linkedDocs: unknown[] = [];
  try {
    const docsRoot = join(deps.archjsonDir, '..', '..', 'docs');
    const index = await buildDocsIndex(docsRoot);
    const allDocs = new Map<string, unknown>();
    for (const id of visited) {
      for (const doc of index.byNode.get(id) ?? []) {
        allDocs.set(doc.path, { path: doc.path, kind: doc.kind, title: doc.title, status: doc.status });
      }
    }
    linkedDocs = [...allDocs.values()];
  } catch {
    // Docs index unavailable; return empty.
  }

  const output = {
    modelId,
    elementId,
    direction,
    maxDepth,
    effectiveRequirements: effectiveRequirements(project, elementId),
    impactedCount: impacted.length,
    impacted,
    crossedTrustBoundaries: crossedBoundaries,
    affectedOwners: [...owners].sort(),
    linkedDocs,
  };
  return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output };
}

// ---------------------------------------------------------------------------
// lw-chg-034 Pillar 2 (AC-7): doc_list / doc_get / doc_search - read-only.
// ---------------------------------------------------------------------------

function docsRootOf(deps: CanvasMcpDeps): string {
  return join(deps.archjsonDir, '..', '..', 'docs');
}

async function handleDocList(deps: CanvasMcpDeps, rawArgs: unknown): Promise<ToolResult> {
  const parsed = docListInputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return toolErrorShape({ code: 'VALIDATION_FAILED', message: `Invalid doc_list arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}` });
  }
  const index = await buildDocsIndex(docsRootOf(deps));
  let docs = index.docs;
  if (parsed.data.nodeId) docs = docs.filter((d) => d.nodes.includes(parsed.data.nodeId!));
  if (parsed.data.viewId) docs = docs.filter((d) => d.views.includes(parsed.data.viewId!));
  if (parsed.data.kind) docs = docs.filter((d) => d.kind === parsed.data.kind);
  if (parsed.data.status) docs = docs.filter((d) => d.status === parsed.data.status);
  const output = { docs: docs.map((d) => ({ path: d.path, kind: d.kind, title: d.title, status: d.status, stale: d.stale, nodes: d.nodes, views: d.views })) };
  return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output };
}

async function handleDocGet(deps: CanvasMcpDeps, rawArgs: unknown): Promise<ToolResult> {
  const parsed = docGetInputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return toolErrorShape({ code: 'VALIDATION_FAILED', message: `Invalid doc_get arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}` });
  }
  const index = await buildDocsIndex(docsRootOf(deps));
  const doc = index.docs.find((d) => d.path === parsed.data.path);
  if (!doc) {
    return toolErrorShape({ code: 'NOT_FOUND', message: `Doc not found: ${parsed.data.path}`, hint: 'List docs with doc_list and retry with a known path.' });
  }
  let body = '';
  try {
    body = await readFile(join(docsRootOf(deps), doc.path), 'utf8');
  } catch {
    // Body unavailable; return metadata only.
  }
  const output = { ...doc, body };
  return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output as unknown as Record<string, unknown> };
}

async function handleDocSearch(deps: CanvasMcpDeps, rawArgs: unknown): Promise<ToolResult> {
  const parsed = docSearchInputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return toolErrorShape({ code: 'VALIDATION_FAILED', message: `Invalid doc_search arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}` });
  }
  const query = parsed.data.query.toLowerCase();
  const index = await buildDocsIndex(docsRootOf(deps));
  const results = index.docs.filter((d) => d.title.toLowerCase().includes(query) || d.path.toLowerCase().includes(query));
  const output = { query: parsed.data.query, results: results.map((d) => ({ path: d.path, kind: d.kind, title: d.title })) };
  return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output };
}

// ---------------------------------------------------------------------------
// lw-chg-034 AC-8: doc_propose - agent-authored doc create/update via proposal.
// ---------------------------------------------------------------------------

async function handleDocPropose(
  deps: CanvasMcpDeps,
  session: Session,
  rawArgs: unknown,
  clientInfo: McpClientInfo | null,
): Promise<ToolResult> {
  const parsed = docProposeInputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return toolErrorShape({ code: 'VALIDATION_FAILED', message: `Invalid doc_propose arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`, hint: 'Fix the arguments and retry.' });
  }
  const args = parsed.data;

  // Path safety: must be relative, under adr/ or notes/, no traversal.
  const normalizedPath = args.path.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalizedPath.startsWith('adr/') && !normalizedPath.startsWith('notes/')) {
    return toolErrorShape({
      code: 'VALIDATION_FAILED',
      message: `Invalid doc path: "${args.path}". Must start with "adr/" or "notes/".`,
      hint: 'Use a path like "adr/ADR-001-title.md" or "notes/overview.md".',
    });
  }
  if (normalizedPath.includes('..')) {
    return toolErrorShape({
      code: 'VALIDATION_FAILED',
      message: `Invalid doc path: "${args.path}". Path traversal is not allowed.`,
      hint: 'Use a relative path under adr/ or notes/ without ".." segments.',
    });
  }

  // AC-8: secret-scan gate on the doc content before any proposal is created.
  const findings = scanForSecrets({ path: normalizedPath, content: args.content });
  if (findings.length > 0) {
    return toolErrorShape({
      code: 'SECRET_DETECTED',
      message: `Secret-scan gate: ${findings.length} potential secret(s) detected in doc content.`,
      hint: 'Remove secret values from the doc content. Findings name field paths only, never secret values.',
      details: { findings },
    });
  }

  const principal: Principal = { ...session.principal, id: clientInfo?.name ?? session.principal.id };
  const allowed = await deps.policy.allow({
    action: 'write',
    principal,
    resource: { kind: 'mcp', tool: 'doc_propose' },
  });
  if (!allowed) {
    await deps.audit.deny(principal, 'mcp:doc_propose', 'doc_propose', 'mcp');
    return toolErrorShape({ code: 'FORBIDDEN', message: 'Forbidden by policy', hint: 'Ask a principal with write access to call doc_propose.' });
  }

  // Verify the model exists (doc proposals are scoped to a model for listing).
  const project = await readCurrentModel(deps, args.modelId);
  if (!project) return toolErrorShape(await mcpModelNotFound(deps));

  // Create a doc proposal. Nothing is written to docs/ until a human accepts.
  const proposal = await createProposal(deps.archjsonDir, {
    modelId: args.modelId,
    kind: 'doc',
    operations: [],
    docPath: normalizedPath,
    docContent: args.content,
    provenance: {
      principal: { kind: principal.type, id: principal.id },
      client: clientInfo,
      transport: session.transport,
      createdAt: new Date().toISOString(),
      source: { kind: args.source.kind },
      reason: args.reason,
    },
    status: 'pending',
    results: [],
  });
  await deps.audit.allow(principal, 'mcp:doc_propose', `proposal:${proposal.id}`, 'mcp');

  const output = {
    proposalId: proposal.id,
    status: 'pending' as const,
    docPath: normalizedPath,
    message: 'Doc proposal created. A human must accept it before the doc is written to docs/.',
  };
  return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output };
}

/** Build one MCP server instance for one serving unit (one HTTP request or one stdio connection). */
export async function createCanvasMcpServer(deps: CanvasMcpDeps, session: Session): Promise<Server> {
  const instructions = await buildMcpInstructions(deps);
  const server = new Server(
    { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
    { capabilities: { tools: {}, resources: {}, prompts: {} }, instructions },
  );

  const canRead = await deps.policy.allow({
    action: 'read',
    principal: session.principal,
    resource: { kind: 'mcp', tool: 'canvas_snapshot' },
  });
  const canEdit = await deps.policy.allow({
    action: 'write',
    principal: session.principal,
    resource: { kind: 'mcp', tool: 'canvas_act' },
  });
  // lw-chg-032 P7.6 (ADR-022 decision 5): set_view_profile is listed when the
  // policy allows this specific write, independently of canvas_act access.
  const canSetViewProfile = await deps.policy.allow({
    action: 'write',
    principal: session.principal,
    resource: { kind: 'mcp', tool: 'set_view_profile' },
  });

  server.setRequestHandler('tools/list', async () => ({
    tools: canRead ? toolDescriptors(canEdit, canSetViewProfile) : [],
  }));

  // lw-chg-033 P3/D2: resources and prompts discovery so standard clients
  // never get -32601 during auto-discovery.
  server.setRequestHandler('resources/list', async () => ({
    resources: [
      {
        uri: 'archjson://schema/v1',
        name: 'archjson JSON Schema v1',
        description: 'The published JSON Schema for .archjson files',
        mimeType: 'application/schema+json',
      },
    ],
  }));

  server.setRequestHandler('resources/read', async (request) => {
    const uri = (request.params as { uri?: string }).uri;
    if (uri === 'archjson://schema/v1') {
      return {
        contents: [
          {
            uri,
            mimeType: 'application/schema+json',
            text: JSON.stringify({
              $schema: 'https://json-schema.org/draft/2020-12/schema',
              $id: 'https://mess.systems/schemas/linked-workspace/archjson/1.json',
              title: 'linked-workspace ArchProject',
              description: 'Single .archjson format. See schemas/archjson/1.json in the repository for the full schema.',
            }),
          },
        ],
      };
    }
    throw new Error(`Unknown resource: ${uri}`);
  });

  server.setRequestHandler('prompts/list', async () => ({ prompts: [] }));

  server.setRequestHandler('tools/call', async (request, ctx) => {
    const params = request.params as CallToolParams;
    const clientInfo = clientInfoAtCall(ctx, server, session.clientInfo) ?? session.clientInfo;
    const requireRead = async (tool: string): Promise<ToolResult | null> => {
      if (canRead) return null;
      await deps.audit.deny(session.principal, `mcp:${tool}`, tool, 'mcp');
      return toolErrorShape({
        code: 'FORBIDDEN',
        message: 'Forbidden by policy',
        hint: `Ask a principal with read access to call ${tool}.`,
      });
    };
    if (params.name === 'canvas_snapshot') {
      return (await requireRead('canvas_snapshot')) ?? handleSnapshot(deps, session, params.arguments);
    }
    if (params.name === 'list_models') {
      return (await requireRead('list_models')) ?? handleListModels(deps);
    }
    if (params.name === 'get_model') {
      return (await requireRead('get_model')) ?? handleGetModel(deps, session, params.arguments);
    }
    if (params.name === 'proposal_list') {
      return (await requireRead('proposal_list')) ?? handleProposalList(deps, params.arguments);
    }
    if (params.name === 'proposal_get') {
      return (await requireRead('proposal_get')) ?? handleProposalGet(deps, params.arguments);
    }
    if (params.name === 'render_png') {
      return (await requireRead('render_png')) ?? handleRenderPng(deps, params.arguments);
    }
    if (params.name === 'describe_type') {
      return (await requireRead('describe_type')) ?? handleDescribeType(deps, params.arguments);
    }
    if (params.name === 'validate_operations') {
      return handleValidateOperations(deps, session, params.arguments);
    }
    if (params.name === 'canvas_act') {
      return handleAct(deps, session, params.arguments, clientInfo);
    }
    if (params.name === 'model_create') {
      return handleModelCreate(deps, session, params.arguments, clientInfo);
    }
    if (params.name === 'canvas_import') {
      return handleCanvasImport(deps, session, params.arguments, clientInfo);
    }
    if (params.name === 'set_view_profile') {
      return handleSetViewProfile(deps, session, params.arguments, clientInfo);
    }
    // lw-chg-034 Pillar 1/2: new read-only tools.
    if (params.name === 'impact_analysis') {
      return (await requireRead('impact_analysis')) ?? handleImpactAnalysis(deps, params.arguments);
    }
    if (params.name === 'doc_list') {
      return (await requireRead('doc_list')) ?? handleDocList(deps, params.arguments);
    }
    if (params.name === 'doc_get') {
      return (await requireRead('doc_get')) ?? handleDocGet(deps, params.arguments);
    }
    if (params.name === 'doc_search') {
      return (await requireRead('doc_search')) ?? handleDocSearch(deps, params.arguments);
    }
    if (params.name === 'doc_propose') {
      return handleDocPropose(deps, session, params.arguments, clientInfo);
    }
    const err = new Error(`Unknown tool: ${params.name}`) as Error & { code?: number };
    err.code = -32601;
    throw err;
  });

  return server;
}

/**
 * Streamable HTTP handler for one HTTP request at /mcp. A fresh handler (and
 * thus a fresh server instance per request, as the 2026-07-28 per-request
 * model requires) is built per request so the factory closure can see this
 * request's headers and parsed body (clientInfo).
 */
export function createCanvasHttpHandler(
  deps: CanvasMcpDeps,
  req: { headers: Record<string, string | string[] | undefined> },
  parsedBody: unknown,
  maxRequestBodySize: number,
): McpHttpHandler {
  // lw-chg-033 P3/D1: accept standard MCP revisions 2025-03-26 through 2026-07-28.
  // Standard JSON-RPC clients without params._meta or custom headers connect;
  // existing 2026-07-28 envelope clients keep working unchanged.
  const b = parsedBody as { method?: string; params?: { protocolVersion?: string } } | null;
  if (b && b.method === 'initialize') {
    const pv0 = b.params?.protocolVersion;
    const ACCEPTED_REVISIONS = new Set(['2025-03-26', '2025-06-18', '2025-11-25', '2026-07-28']);
    if (typeof pv0 === 'string' && !ACCEPTED_REVISIONS.has(pv0)) {
      return {
        fetch: async () =>
          new Response(
            JSON.stringify({
              code: 'VALIDATION_FAILED',
              message: 'Unsupported MCP protocol revision.',
              hint: 'Use one of: 2025-03-26, 2025-06-18, 2025-11-25, 2026-07-28.',
            }),
            { status: 400, headers: { 'Content-Type': 'application/json' } },
          ),
      } as unknown as McpHttpHandler;
    }
    // lw-chg-033 P3/D1: envelope-less initialize is now accepted for standard revisions.
    // The custom envelope path keeps working for existing 2026-07-28 clients.
    // Malformed JSON-RPC still gets the actionable structured error downstream.
  }
  return createMcpHandler(
    async (ctx) => {
      const authed = await authenticateHeaders(deps.auth, req.headers);
      const clientInfo = extractClientInfo(parsedBody);
      const principal = mcpPrincipal(authed, clientInfo);
      return createCanvasMcpServer(deps, { principal, clientInfo, transport: 'http' });
    },
    { legacy: 'stateless', maxRequestBodySize },
  );
}

/** Serve MCP over stdio for `mess-arch mcp --workspace <dir>`. */
export async function serveMcpStdio(deps: CanvasMcpDeps): Promise<void> {
  await serveStdio(async () => {
    // No authenticated principal on stdio: an agent principal, id from the
    // client name once the pinned instance has seen initialize.
    const principal: Principal = { type: 'agent', id: 'mcp-client', role: 'agent', authenticated: false };
    return createCanvasMcpServer(deps, { principal, clientInfo: null, transport: 'stdio' });
  });
}

export type { ArchProject };

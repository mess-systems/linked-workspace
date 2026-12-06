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
 * Tools: `canvas_snapshot` (one view + revision + catalog + allowed
 * operations + pending proposals) and `canvas_act` (validate operations,
 * create ONE proposal file; never changes the model or the canvas). The old
 * hand-written tools read_model / validate_archjson / write_model are removed;
 * a call to a removed name is an unknown-tool error from the SDK.
 *
 * Provenance: the principal comes from the AuthProvider (an MCP session
 * without an authenticated principal is an `agent` principal whose id is the
 * client name), the client name/version from the MCP initialization envelope.
 * The caller cannot set either.
 */
import { createMcpHandler, Server, type McpHttpHandler } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import type { AuthProvider, PolicyEngine, Principal } from '@linked-workspace/arch-access';
import { findView, type ArchProject } from '@linked-workspace/arch-core';
import { z } from 'zod/v4';
import { listModels, readModel } from './models.js';
import { modelNotFound, type WorkspaceError } from './errors.js';
import { type AuditLog } from './audit.js';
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
  listProposals,
  openProposalLimit,
  revisionOfProject,
  type ProposalOperation,
} from './proposals.js';

export const MCP_SERVER_NAME = 'linked-workspace';
export const MCP_SERVER_VERSION = '0.2.0';

const CLIENT_INFO_META_KEY = 'io.modelcontextprotocol/clientInfo';

export type CanvasMcpDeps = {
  archjsonDir: string;
  pagesDir: string;
  auth: AuthProvider;
  policy: PolicyEngine;
  audit: AuditLog;
};

export type McpClientInfo = { name: string; version: string };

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
  catalog: z.object({ elements: z.array(z.string()), relations: z.array(z.string()) }).optional(),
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

const operationSchema = z.object({
  op: z.enum(['add_element', 'update_element', 'add_relation', 'remove', 'place', 'auto_layout']),
  tempId: z.string().regex(/^[A-Za-z0-9._-]+$/).optional(),
  type: z.string().min(1).optional(),
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(4000).optional(),
  source: z.string().min(1).optional(),
  target: z.string().min(1).optional(),
  ref: z.string().min(1).optional(),
  set: z.record(z.string(), z.unknown()).optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  w: z.number().positive().optional(),
  h: z.number().positive().optional(),
  strategy: z.enum(['below', 'right', 'inside', 'row', 'grid']).optional(),
  anchor: z.string().min(1).optional(),
  gap: z.number().optional(),
  refs: z.array(z.string().min(1)).max(200).optional(),
  container: z.string().min(1).optional(),
  confidence: z.number().min(0).max(1).optional(),
  evidence: z.array(evidenceSchema).max(50).optional(),
});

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
});

const actOutputSchema = z.object({
  proposalId: z.string(),
  status: z.literal('pending'),
  results: z.array(z.object({
    ok: z.boolean(),
    id: z.string().optional(),
    error: z.string().optional(),
    warnings: z.array(z.object({ code: z.string(), ref: z.string(), message: z.string() })).optional(),
  })),
  preview: z.record(z.string(), z.unknown()),
  warnings: z.array(z.object({ code: z.string(), ref: z.string(), message: z.string() })),
  conflicts: z.array(z.string()),
});

type ToolResult = { content: { type: 'text'; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean };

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
  const project = await readModel(deps.archjsonDir, args.modelId);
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
    snapshot.catalog = catalogTypes;
  }
  if (include.has('elements')) {
    snapshot.elements = project.elements.map((e) => ({
      id: e.id,
      type: e.type,
      name: e.name,
      ...(e.description !== undefined ? { description: e.description } : {}),
      ...(e.documentation !== undefined ? { documentation: e.documentation } : {}),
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

/** Tool descriptors for tools/list (JSON Schema from the zod v4 schemas). */
function toolDescriptors(canEdit: boolean) {
  const snapshot = {
    name: 'canvas_snapshot',
    title: 'Canvas snapshot',
    description:
      'Full view of one model: elements (with tags and documentation), relations (with labels), layout with container membership, view metadata, catalog, allowed operations, and pending proposals. Gate fields with include; omit include for all. Read-only.',
    inputSchema: z.toJSONSchema(snapshotInputSchema) as { type: 'object'; [k: string]: unknown },
  };
  const act = {
    name: 'canvas_act',
    title: 'Canvas act (proposal)',
    description:
      'Validate a list of operations against the schema and the catalog and create ONE proposal. Operations: add_element, update_element, add_relation, remove, place (x/y, or strategy below, right, inside, row, grid with anchor, gap and refs), and auto_layout (optional container). Never changes the model file or the canvas; a person accepts it in the review panel.',
    inputSchema: z.toJSONSchema(actInputSchema) as { type: 'object'; [k: string]: unknown },
    outputSchema: z.toJSONSchema(actOutputSchema) as { type: 'object'; [k: string]: unknown },
  };
  return canEdit ? [snapshot, act] : [snapshot];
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

async function handleAct(deps: CanvasMcpDeps, session: Session, rawArgs: unknown, clientInfo: McpClientInfo | null): Promise<ToolResult> {
  const parsed = actInputSchema.safeParse(rawArgs);
  if (!parsed.success) return toolErrorShape({ code: 'VALIDATION_FAILED', message: `Invalid canvas_act arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`, hint: 'Fix the arguments and retry.' });
  const args = parsed.data;
  const principal: Principal = { ...session.principal, id: clientInfo?.name ?? session.principal.id };
  // LW-FR-ACC-009: a direct call without edit gets the same denial as a canvas write.
  const allowed = await deps.policy.allow({
    action: 'write',
    principal,
    resource: { kind: 'mcp', tool: 'canvas_act' },
  });
  if (!allowed) {
    await deps.audit.deny(principal, 'mcp:canvas_act', 'canvas_act', 'mcp');
    return toolErrorShape({ code: 'FORBIDDEN', message: 'Forbidden by policy', hint: 'Ask a principal with write access to call canvas_act.' });
  }
  const project = await readModel(deps.archjsonDir, args.modelId);
  if (!project) return toolErrorShape(await mcpModelNotFound(deps));

  // Provenance is validated server-side; the caller cannot set the principal.
  const provErr = validateProvenance({
    source: args.source as { kind: string; confidence?: number },
    operations: args.operations as ProposalOperation[],
  });
  if (provErr) return toolErrorShape({ code: 'VALIDATION_FAILED', message: provErr, hint: 'Fix the provenance fields and retry.' });

  // LW-FR-AGT-014: open proposal limit per principal.
  const limit = openProposalLimit();
  const open = await countOpenProposals(deps.archjsonDir, args.modelId, { kind: principal.type, id: principal.id });
  if (open >= limit) {
    const msg = `Open proposal limit reached: ${open} of ${limit} allowed for this principal`;
    await deps.audit.deny(principal, 'mcp:canvas_act', `limit:${limit}`, 'mcp');
    return toolErrorShape({ code: 'PROPOSAL_LIMIT', message: msg, hint: 'Wait for a pending proposal to be accepted or rejected.' });
  }

  // Atomic validation: any failing operation rejects the whole call.
  const outcome = validateOperations(project, args.viewId, args.operations as ProposalOperation[]);
  if (!outcome.ok) {
    const detail = outcome.errors.map((e) => `index ${e.index}: ${e.message}`).join('; ');
    return toolErrorShape({ code: 'VALIDATION_FAILED', message: `canvas_act rejected, no proposal created. ${detail}`, hint: 'Fix the operations and retry.', details: { results: outcome.results } });
  }

  const { preview, results } = await applyOperations(project, args.viewId, args.operations as ProposalOperation[]);
  const warnings = validateLayout(preview, args.viewId);
  const proposal = await createProposal(deps.archjsonDir, {
    modelId: args.modelId,
    baseRevision: args.baseRevision,
    operations: args.operations as ProposalOperation[],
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
  const output = {
    proposalId: proposal.id,
    status: 'pending' as const,
    results,
    preview: preview as unknown as Record<string, unknown>,
    warnings,
    conflicts: [] as string[],
  };
  return {
    content: [{ type: 'text', text: JSON.stringify(output) }],
    structuredContent: output,
  };
}

/** Build one MCP server instance for one serving unit (one HTTP request or one stdio connection). */
export async function createCanvasMcpServer(deps: CanvasMcpDeps, session: Session): Promise<Server> {
  const server = new Server(
    { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
    { capabilities: { tools: {} } },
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

  server.setRequestHandler('tools/list', async () => ({
    tools: canRead ? toolDescriptors(canEdit) : [],
  }));

  server.setRequestHandler('tools/call', async (request, ctx) => {
    const params = request.params as CallToolParams;
    const clientInfo = clientInfoAtCall(ctx, server, session.clientInfo) ?? session.clientInfo;
    if (params.name === 'canvas_snapshot') {
      if (!canRead) {
        await deps.audit.deny(session.principal, 'mcp:canvas_snapshot', 'canvas_snapshot', 'mcp');
        return toolErrorShape({ code: 'FORBIDDEN', message: 'Forbidden by policy', hint: 'Ask a principal with read access to call canvas_snapshot.' });
      }
      return handleSnapshot(deps, session, params.arguments);
    }
    if (params.name === 'canvas_act') {
      return handleAct(deps, session, params.arguments, clientInfo);
    }
    // Removed tools (read_model, validate_archjson, write_model) and unknown
    // names are the same unknown-tool error.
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
  // lw-chg-010 AC-6: when an older MCP handshake is refused, the error hint
  // names MCP revision 2026-07-28 and the official TypeScript SDK.
  const b = parsedBody as { method?: string; params?: { protocolVersion?: string } } | null;
  if (b && b.method === 'initialize') {
    const pv = b.params?.protocolVersion;
    if (typeof pv === 'string' && pv !== '2026-07-28' && pv !== '2025-11-25' && pv !== '2025-06-18') {
      return {
        fetch: async () =>
          new Response(
            JSON.stringify({
              code: 'VALIDATION_FAILED',
              message: 'Unsupported MCP protocol revision.',
              hint: 'Use MCP protocol revision 2026-07-28 with the official TypeScript SDK (@modelcontextprotocol/server).',
            }),
            { status: 400, headers: { 'Content-Type': 'application/json' } },
          ),
      } as unknown as McpHttpHandler;
    }
  }
  return createMcpHandler(
    async (ctx) => {
      const authed = await authenticateHeaders(deps.auth, req.headers);
      const clientInfo = extractClientInfo(parsedBody);
      const principal = mcpPrincipal(authed, clientInfo);
      return createCanvasMcpServer(deps, { principal, clientInfo, transport: 'http' });
    },
    { legacy: 'reject', maxRequestBodySize },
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

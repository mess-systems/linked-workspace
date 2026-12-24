// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Unified architecture workspace server: static UI + Yjs sync + workspace APIs.
 * Run: bun run start  →  http://localhost:8080
 *
 * Uses Node `require` for y-websocket utils + optional y-leveldb so all Yjs
 * code shares the same CommonJS build (avoids dual ESM/CJS yjs copies — yjs#438).
 */
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { WebSocket } from 'ws';
import type { Doc as YDoc } from 'yjs';
import { DiagramAgentService, type DiagramAgentStreamEvent } from '@linked-workspace/arch-agent/node';
import {
  archProjectFromYDoc,
  renderViewFromYDoc,
  ensureDocShape,
  replaceDiagramInYDoc,
  replaceProjectInYDoc,
} from '@linked-workspace/arch-collab';
import { createAuthProvider, createPolicyEngine, type Principal } from '@linked-workspace/arch-access';
import { loadServerConfig } from './config.js';
import { loadArchProject, parseArchProjectValue } from '@linked-workspace/arch-core';
import { resolveWorkspacePaths, type WorkspacePaths } from './workspace/config.js';
import { isStaleModuleGraphError } from './workspace/mcp-errors.js';
import { hydrateRoomFromDisk, saveRoomToDisk } from './workspace/hydrate.js';
import { listModels, readModel, writeModel } from './workspace/models.js';
import { modelNotFound } from './workspace/errors.js';
import { listHistoryWithDiffs, readSnapshot, rollbackTo } from './workspace/history.js';
import { formatSse, replayAfter, subscribe, type AgentEvent } from './workspace/events.js';
import { instantiateTemplate, listTemplates, readTemplateProject } from './workspace/templates.js';
import { applyModelWrite, type WritePathDeps } from './workspace/write-path.js';
import { buildModelExport, type ExportFormat } from './workspace/model-export.js';
import {
  createUiSessionToken,
  resolveRestPrincipal,
  uiSessionSetCookie,
} from './workspace/ui-session.js';
import {
  deletePage,
  ensureDefaultIndex,
  listPages,
  readPage,
  writePage,
} from './workspace/pages.js';
import { renderPagePreviewHtml } from './workspace/wikilinks.js';
import { AuditLog } from './workspace/audit.js';
import { layerKindOf } from './workspace/layer-kind.js';
import { modelRevisionOf, modelWriteResource } from './workspace/policy-resource.js';
import { AGENT_SETTINGS_ACTION, authorizeAgentSettings } from './workspace/settings-auth.js';
import { Telemetry, loadTelemetryConfig } from './workspace/telemetry.js';

const config = loadServerConfig();
const auth = createAuthProvider(config.auth);
const policy = createPolicyEngine(config.policy);

/**
 * lw-chg-025 AC-6: probe the OPA decision URL once at startup. A URL that is
 * unreachable or does not answer with a decision object (e.g. the server root,
 * 404) is a configuration error: /ready reports not-ready with the cause and
 * the UI shows a banner. Fail-closed behavior after startup is unchanged.
 */
let opaConfigError: string | null = null;
const opaUrl = config.policy.mode === 'opa' ? config.policy.url : null;
const opaTimeoutMs = config.policy.mode === 'opa' ? config.policy.timeoutMs : 0;
if (opaUrl !== null) {
  void (async () => {
    try {
      const res = await fetch(opaUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          input: {
            action: 'read',
            principal: { type: 'human', id: 'startup-probe', role: 'admin', authenticated: true },
            resource: { field: 'type' },
          },
        }),
        signal: AbortSignal.timeout(opaTimeoutMs),
      });
      if (!res.ok) {
        opaConfigError = `OPA_ALLOW_URL answered HTTP ${res.status} (expected a decision endpoint, e.g. .../v1/data/arch/diagram/decision)`;
      } else {
        const payload = (await res.json()) as unknown;
        if (payload === null || typeof payload !== 'object' || !('result' in payload)) {
          opaConfigError = 'OPA_ALLOW_URL did not return a decision object with a "result" field';
        }
      }
    } catch (e) {
      opaConfigError = `OPA_ALLOW_URL unreachable: ${e instanceof Error ? e.message : String(e)}`;
    }
    if (opaConfigError !== null) console.error(`[workspace] policy config error: ${opaConfigError}`);
  })();
}
/** Random per process; set on the editor HTML response (lw-chg-012). */
const UI_SESSION_TOKEN = createUiSessionToken();

const require = createRequire(import.meta.url);
const Y = require('yjs') as {
  Doc: new () => YDoc;
  encodeStateAsUpdate: (doc: YDoc) => Uint8Array;
};
const { setupWSConnection, docs, getYDoc } = require('y-websocket/bin/utils.js') as {
  setupWSConnection: (
    ws: WebSocket,
    req: IncomingMessage,
    opts: { docName: string; gc: boolean; persistence?: unknown },
  ) => void;
  getYDoc: (docName: string, gc: boolean) => {
    conns: Map<WebSocket, Set<number>>;
    awareness: {
      getStates: () => Map<number, unknown>;
      on: (
        event: 'update',
        fn: (changes: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => void,
      ) => void;
      off: (
        event: 'update',
        fn: (changes: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => void,
      ) => void;
    };
  };
  docs: Map<string, unknown>;
};
const syncProtocol = require('y-protocols/dist/sync.cjs') as {
  writeSyncStep1: (encoder: unknown, doc: unknown) => void;
  writeSyncStep2: (encoder: unknown, doc: unknown, encodedStateVector?: Uint8Array) => void;
  writeUpdate: (encoder: unknown, update: Uint8Array) => void;
};
const awarenessProtocol = require('y-protocols/dist/awareness.cjs') as {
  applyAwarenessUpdate: (awareness: unknown, update: Uint8Array, origin: unknown) => void;
  encodeAwarenessUpdate: (awareness: unknown, clients: number[]) => Uint8Array;
  removeAwarenessStates: (awareness: unknown, clients: number[], origin: unknown) => void;
};
const encoding = require('lib0/dist/encoding.cjs') as {
  createEncoder: () => unknown;
  writeVarUint: (encoder: unknown, value: number) => void;
  writeVarUint8Array: (encoder: unknown, value: Uint8Array) => void;
  toUint8Array: (encoder: unknown) => Uint8Array;
};
const decoding = require('lib0/dist/decoding.cjs') as {
  createDecoder: (data: Uint8Array) => unknown;
  readVarUint: (decoder: unknown) => number;
  readVarUint8Array: (decoder: unknown) => Uint8Array;
};

const MESSAGE_AWARENESS = 1;
const MESSAGE_SYNC = 0;
const MESSAGE_YJS_SYNC_STEP1 = 0;
const PING_TIMEOUT_MS = 30000;

/** Mutable so PORT=0 can be replaced with the OS-assigned port after listen. */
let PORT = Number(process.env.PORT ?? process.env.COLLAB_PORT ?? 8080);
const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.join(here, '..');
const repoRootGuess = path.join(appRoot, '../..');
const PUBLIC_DIR = path.join(appRoot, 'public');
const PERSISTENCE_DIR =
  process.env.PERSISTENCE_DIR ?? path.join(appRoot, '.yjs-data');


const workspace: WorkspacePaths = resolveWorkspacePaths();

/** L-10: model templates shipped as data (apps/workspace/templates). */
const { loadIconPacks, packSummaries } = await import('./workspace/icon-packs.js');
const TEMPLATES_DIR = existsSync(path.join(appRoot, 'templates'))
  ? path.join(appRoot, 'templates')
  : path.join(workspace.repoRoot, 'apps', 'workspace', 'templates');
// lw-chg-020: icon packs are data under public/icons/packs; loaded once at
// startup, invalid manifests skipped with a logged warning (AC-1).
const ICON_PACKS_DIR = process.env.LW_ICON_PACKS_DIR ?? path.join(PUBLIC_DIR, 'icons', 'packs');
const iconPacksLoaded = await loadIconPacks(ICON_PACKS_DIR);
for (const w of iconPacksLoaded.warnings) console.warn(`[workspace] ${w}`);
console.log(`[workspace] icon packs: ${iconPacksLoaded.packs.length} loaded (${iconPacksLoaded.packs.map((p) => p.manifest.id).join(', ') || 'none'})`);
await ensureDefaultIndex(workspace.pagesDir);
// lw-chg-021 AC-10 (F10): the audit log lives with the workspace data so a
// DATA_DIR backup covers it, for both HTTP and stdio transports.
const auditLog = new AuditLog(workspace.root);
// LW-NFR-OPS-006: OTLP export is OFF unless OTEL_EXPORTER_OTLP_ENDPOINT is set.
const telemetry = new Telemetry(loadTelemetryConfig());

const LINKED_WORKSPACE_REPO_ROOT = process.env.LINKED_WORKSPACE_REPO_ROOT ?? workspace.repoRoot ?? repoRootGuess;
const MAX_AGENT_HTTP_BODY = Number(process.env.AGENT_HTTP_MAX_BODY ?? 1_500_000);
const AGENT_HTTP_TIMEOUT_MS = Number(process.env.AGENT_HTTP_TIMEOUT_MS ?? 600_000);
const AGENT_BASE_URL = process.env.AGENT_BASE_URL ?? '';
const AGENT_API_KEY = process.env.AGENT_API_KEY ?? '';

/** L-08: agent service is rebuilt from env + settings file on every change. */
let agentService: DiagramAgentService | null = null;
function rebuildAgentService(): void {
  // lw-chg-019: in demo mode the built-in agent stays off even when AGENT_* is set.
  if (config.DEMO_MODE === '1') {
    agentService = null;
    return;
  }
  void (async () => {
    const { effectiveAgentConfig, readAgentSettingsFile } = await import('./workspace/agent-settings.js');
    const file = await readAgentSettingsFile(workspace.archjsonDir);
    const eff = effectiveAgentConfig(
      { baseUrl: AGENT_BASE_URL || undefined, model: process.env.AGENT_MODEL || undefined, apiKey: AGENT_API_KEY || undefined, maxOutputTokens: process.env.AGENT_MAX_OUTPUT_TOKENS || undefined },
      file,
    );
    agentService =
      eff.model && eff.baseUrl && eff.apiKey
        ? new DiagramAgentService({
            repoRoot: LINKED_WORKSPACE_REPO_ROOT,
            modelId: eff.model,
            timeoutMs: AGENT_HTTP_TIMEOUT_MS,
            baseURL: eff.baseUrl,
            apiKey: eff.apiKey,
            userId: process.env.AGENT_USER_ID,
            maxOutputTokens: eff.maxOutputTokens ?? undefined,
          })
        : null;
  })();
}
rebuildAgentService();

const SAVE_DEBOUNCE_MS = Number(process.env.WORKSPACE_AUTOSAVE_MS ?? 2500);
const pendingSaves = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleAutosave(room: string, ydoc: YDoc): void {
  const prev = pendingSaves.get(room);
  if (prev) clearTimeout(prev);
  pendingSaves.set(
    room,
    setTimeout(() => {
      pendingSaves.delete(room);
      void saveRoomToDisk(ydoc, workspace.archjsonDir, room).catch((err) => {
        console.error(`[workspace] autosave failed for ${room}`, err);
      });
    }, SAVE_DEBOUNCE_MS),
  );
}

function agentCorsHeaders(): Record<string, string> {
  // LW-NFR-SEC-006: in no-auth mode the origin is limited to the configured local
  // interface; in any other auth mode the origin is never "*".
  const authMode = config.auth.mode;
  const origin =
    authMode === 'no-auth'
      ? process.env.COLLAB_AGENT_CORS_ORIGIN || `http://127.0.0.1:${PORT}`
      : process.env.COLLAB_AGENT_CORS_ORIGIN || '';
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, Cookie, X-Principal-Id, X-Principal-Role, X-Principal-Type',
    'Access-Control-Max-Age': '86400',
  };
  if (origin) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

function readHttpBody(req: IncomingMessage, maxBytes: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('body too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function json(res: ServerResponse, status: number, body: unknown, extraHeaders?: Record<string, string>): void {
  res.writeHead(status, { 'Content-Type': 'application/json', ...agentCorsHeaders(), ...extraHeaders });
  res.end(JSON.stringify(body));
}

/** Error response in the one error shape (lw-chg-010, schemas/errors/error.json). */
function errJson(res: ServerResponse, status: number, code: string, message: string, extra?: { hint?: string; details?: Record<string, unknown>; doc?: string }): void {
  const body: Record<string, unknown> = { code, message };
  if (extra?.hint !== undefined) body.hint = extra.hint;
  if (extra?.details !== undefined) body.details = extra.details;
  if (extra?.doc !== undefined) body.doc = extra.doc;
  json(res, status, body);
}

/** MODEL_NOT_FOUND with details.available listing every readable model. */
async function errModelNotFound(res: ServerResponse, archjsonDir: string): Promise<void> {
  const models = await listModels(archjsonDir);
  const err = modelNotFound(models.map((m) => ({ id: m.id, name: m.name })));
  errJson(res, 404, err.code, err.message, { hint: err.hint, details: err.details, doc: err.doc });
}

let persistence: { provider: unknown } | null = null;
try {
  const { LeveldbPersistence } = require('y-leveldb') as {
    LeveldbPersistence: new (dir: string) => unknown;
  };
  persistence = { provider: new LeveldbPersistence(PERSISTENCE_DIR) };
  console.log(`[workspace] LevelDB persistence at ${PERSISTENCE_DIR}`);
} catch {
  console.warn('[workspace] y-leveldb unavailable — running without LevelDB persistence');
}

/** Room name from `/ws/<room>` or plain `/<room>`. */
function roomFromRequest(req: IncomingMessage): string {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);
  let p = url.pathname.replace(/^\//, '');
  if (p.startsWith('ws/')) p = p.slice(3);
  return decodeURIComponent(p) || 'arch-diagram-default';
}

function snapshotRoomFromPath(pathname: string): string | null {
  const prefix = '/snapshot/';
  if (!pathname.startsWith(prefix)) return null;
  const room = pathname.slice(prefix.length).trim();
  return room.length > 0 ? decodeURIComponent(room) : null;
}

function whoAmIRoomFromPath(pathname: string): string | null {
  const prefix = '/whoami/';
  if (!pathname.startsWith(prefix)) return null;
  const room = pathname.slice(prefix.length).trim();
  return room.length > 0 ? decodeURIComponent(room) : null;
}

async function sessionAccess(
  principal: Principal,
  room: string,
  layerId?: string,
): Promise<{
  canJoin: boolean;
  canWrite: boolean;
  mode: 'readwrite' | 'readonly';
  writeAffordance: { allowed: boolean; layerKind: 'base' | 'override'; reasonCode?: string };
}> {
  const canJoin = await policy.allow({
    action: 'join',
    principal,
    resource: { room },
  });
  // lw-chg-025: the session write check targets the requested layer's kind;
  // without a layer param it keeps the previous override-layer semantics.
  const layerKind = layerId === undefined ? 'override' : layerKindOf(layerId);
  const decision = canJoin
    ? await policy.decide({
        action: 'write',
        principal,
        resource: { layerKind, operation: 'session' },
      })
    : { allowed: false };
  const canWrite = decision.allowed;
  return {
    canJoin,
    canWrite,
    mode: canWrite ? 'readwrite' : 'readonly',
    writeAffordance: {
      allowed: decision.allowed,
      layerKind,
      ...(decision.reasonCode !== undefined ? { reasonCode: decision.reasonCode } : {}),
    },
  };
}

/** Authenticate and authorize a REST write through the same PolicyEngine as sessions. */
async function authorizeWrite(
  req: IncomingMessage,
  res: ServerResponse,
  resource: Record<string, unknown>,
  revision?: string,
): Promise<Principal | null> {
  const principal = await resolveRestPrincipal(auth, req, UI_SESSION_TOKEN);
  // lw-chg-025/022: decide() so a denial can carry the machine reason code, rule
  // id and OPA decision id (AC-2, AC-3); the revision feeds the cache key (AC-4).
  const decision = await policy.decide({ action: 'write', principal, resource, revision });
  if (!decision.allowed) {
    try {
      await auditLog.deny(principal, 'write', JSON.stringify(resource), 'api', {
        decisionId: decision.decisionId,
        reasonCode: decision.reasonCode,
        rule: decision.rule,
      });
    } catch (err) {
      console.error('[workspace] audit deny record failed', err);
      errJson(res, 500, 'INTERNAL', 'Audit log write failed');
      return null;
    }
    errJson(res, 403, 'FORBIDDEN', 'Forbidden', {
      details:
        decision.reasonCode !== undefined || decision.rule !== undefined
          ? {
              ...(decision.reasonCode !== undefined ? { reasonCode: decision.reasonCode } : {}),
              ...(decision.rule !== undefined ? { rule: decision.rule } : {}),
            }
          : undefined,
    });
    return null;
  }
  // lw-chg-022 AC-3: an audited fail-open fallback is visible in the audit log.
  if (decision.reasonCode === 'policy.failOpen') {
    try {
      await auditLog.record({
        principalType: principal.type,
        principalId: principal.id,
        action: 'write',
        object: JSON.stringify(resource),
        result: 'allow',
        source: 'api',
        reasonCode: decision.reasonCode,
      });
    } catch { /* audit best-effort for the fallback marker */ }
  }
  return principal;
}

/** Authenticate and authorize a REST read through the same PolicyEngine. */
async function authorizeRead(
  req: IncomingMessage,
  res: ServerResponse,
  resource: Record<string, unknown>,
): Promise<Principal | null> {
  const principal = await resolveRestPrincipal(auth, req, UI_SESSION_TOKEN);
  const allowed = await policy.allow({ action: 'read', principal, resource });
  if (!allowed) {
    try {
      await auditLog.deny(principal, 'read', JSON.stringify(resource), 'api');
    } catch (err) {
      console.error('[workspace] audit deny record failed', err);
      errJson(res, 500, 'INTERNAL', 'Audit log write failed');
      return null;
    }
    errJson(res, 403, 'FORBIDDEN', 'Forbidden');
    return null;
  }
  return principal;
}

/**
 * Agent principals cannot write models over REST (lw-chg-012 AC-6).
 * Returns true when the response was already sent.
 */
async function denyAgentModelWrite(
  res: ServerResponse,
  principal: Principal,
  action: string,
  object: string,
): Promise<boolean> {
  if (principal.type !== 'agent') return false;
  try {
    await auditLog.deny(principal, action, object, 'api');
  } catch (err) {
    console.error('[workspace] audit deny record failed', err);
    errJson(res, 500, 'INTERNAL', 'Audit log write failed');
    return true;
  }
  errJson(res, 403, 'AGENT_WRITE_REQUIRES_PROPOSAL', 'Agents write models through proposals', {
    hint: 'Use the canvas_act MCP tool to create a proposal; a person accepts it in the review panel.',
    doc: 'README.md#http-api',
  });
  return true;
}

/**
 * Record an audit event for a write operation. If the audit write fails,
 * respond 500 and signal failure so the caller aborts the write.
 */
async function auditWrite(
  res: ServerResponse,
  principal: Principal,
  action: string,
  object: string,
  source: 'ui' | 'api' | 'mcp' | 'agent',
): Promise<boolean> {
  try {
    await auditLog.allow(principal, action, object, source);
    return true;
  } catch (err) {
    console.error('[workspace] audit allow record failed', err);
    errJson(res, 500, 'INTERNAL', 'Audit log write failed');
    return false;
  }
}

/** Shared write-path deps: room-first via the in-process Yjs docs map. */
function writePathDeps(): WritePathDeps {
  return {
    archjsonDir: workspace.archjsonDir,
    audit: auditLog,
    getRoom: (modelId) => docs.get(modelId) as YDoc | undefined,
  };
}

function ifMatchOf(req: IncomingMessage): string | null {
  const raw = req.headers['if-match'];
  if (typeof raw !== 'string') return null;
  const v = raw.trim();
  return v.length > 0 ? v : null;
}

function sendReadonly(conn: WebSocket, payload: Uint8Array): void {
  if (conn.readyState !== 0 && conn.readyState !== 1) return;
  conn.send(payload, () => {
    /* noop */
  });
}

type SharedDoc = {
  conns: Map<WebSocket, Set<number>>;
  on: (event: 'update', fn: () => void) => void;
  off: (event: 'update', fn: () => void) => void;
  awareness: {
    getStates: () => Map<number, unknown>;
    on: (
      event: 'update',
      fn: (changes: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => void,
    ) => void;
    off: (
      event: 'update',
      fn: (changes: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => void,
    ) => void;
  };
} & YDoc;

async function setupReadonlyWSConnection(
  conn: WebSocket,
  req: IncomingMessage,
  docName: string,
  principal: Principal,
): Promise<void> {
  conn.binaryType = 'arraybuffer';
  const canonicalDoc = getYDoc(docName, true) as unknown as SharedDoc;
  const projectionDoc = new Y.Doc();
  ensureDocShape(projectionDoc);
  const controlledIds = new Set<number>();

  const baseInput = {
    action: 'read',
    principal,
    resource: { room: docName },
  } as const;

  let refreshTimer: ReturnType<typeof setTimeout> | null = null;
  let refreshInFlight = false;
  let refreshQueued = false;

  const refreshProjection = async (): Promise<void> => {
    if (refreshInFlight) {
      refreshQueued = true;
      return;
    }
    refreshInFlight = true;
    try {
      const spec = renderViewFromYDoc(canonicalDoc);
      const redacted = await policy.redact(spec, baseInput);
      replaceDiagramInYDoc(projectionDoc, redacted);
    } catch (err) {
      console.error('[workspace] projection refresh failed', err);
    } finally {
      refreshInFlight = false;
      if (refreshQueued) {
        refreshQueued = false;
        void refreshProjection();
      }
    }
  };

  const queueRefresh = (): void => {
    if (refreshTimer) return;
    refreshTimer = setTimeout(() => {
      refreshTimer = null;
      void refreshProjection();
    }, 75);
  };

  await refreshProjection();

  const onCanonicalUpdate = (): void => {
    queueRefresh();
  };
  const onProjectionUpdate = (update: Uint8Array): void => {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeUpdate(encoder, update);
    sendReadonly(conn, encoding.toUint8Array(encoder));
  };
  const onAwarenessUpdate = (
    changes: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ): void => {
    if (origin === conn) {
      for (const id of changes.added) controlledIds.add(id);
      for (const id of changes.removed) controlledIds.delete(id);
    }
    const changedClients = [...changes.added, ...changes.updated, ...changes.removed];
    if (changedClients.length === 0) return;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
    encoding.writeVarUint8Array(
      encoder,
      awarenessProtocol.encodeAwarenessUpdate(canonicalDoc.awareness, changedClients),
    );
    sendReadonly(conn, encoding.toUint8Array(encoder));
  };

  conn.on('message', (message: ArrayBuffer) => {
    try {
      const decoder = decoding.createDecoder(new Uint8Array(message));
      const messageType = decoding.readVarUint(decoder);
      if (messageType === MESSAGE_AWARENESS) {
        const update = decoding.readVarUint8Array(decoder);
        awarenessProtocol.applyAwarenessUpdate(canonicalDoc.awareness, update, conn);
        return;
      }
      if (messageType === MESSAGE_SYNC) {
        const syncSubType = decoding.readVarUint(decoder);
        if (syncSubType === MESSAGE_YJS_SYNC_STEP1) {
          const encoder = encoding.createEncoder();
          encoding.writeVarUint(encoder, MESSAGE_SYNC);
          syncProtocol.writeSyncStep2(encoder, projectionDoc);
          sendReadonly(conn, encoding.toUint8Array(encoder));
        }
        return;
      }
    } catch (err) {
      console.error('[workspace] readonly message handling failed', err);
    }
  });

  let pongReceived = true;
  const pingInterval = setInterval(() => {
    if (!pongReceived) {
      try {
        conn.close();
      } catch {
        /* ignore */
      }
      clearInterval(pingInterval);
      return;
    }
    pongReceived = false;
    try {
      conn.ping();
    } catch {
      try {
        conn.close();
      } catch {
        /* ignore */
      }
      clearInterval(pingInterval);
    }
  }, PING_TIMEOUT_MS);

  conn.on('close', () => {
    canonicalDoc.off('update', onCanonicalUpdate);
    projectionDoc.off('update', onProjectionUpdate);
    canonicalDoc.awareness.off('update', onAwarenessUpdate);
    if (controlledIds.size > 0) {
      awarenessProtocol.removeAwarenessStates(canonicalDoc.awareness, Array.from(controlledIds), null);
    }
    if (refreshTimer) clearTimeout(refreshTimer);
    clearInterval(pingInterval);
  });
  conn.on('pong', () => {
    pongReceived = true;
  });

  canonicalDoc.on('update', onCanonicalUpdate);
  projectionDoc.on('update', onProjectionUpdate);
  canonicalDoc.awareness.on('update', onAwarenessUpdate);

  const initialSync = encoding.createEncoder();
  encoding.writeVarUint(initialSync, MESSAGE_SYNC);
  syncProtocol.writeUpdate(initialSync, Y.encodeStateAsUpdate(projectionDoc));
  sendReadonly(conn, encoding.toUint8Array(initialSync));

  const encoderSync = encoding.createEncoder();
  encoding.writeVarUint(encoderSync, MESSAGE_SYNC);
  syncProtocol.writeSyncStep1(encoderSync, projectionDoc);
  sendReadonly(conn, encoding.toUint8Array(encoderSync));

  const awarenessStates = canonicalDoc.awareness.getStates();
  if (awarenessStates.size > 0) {
    const encoderAwareness = encoding.createEncoder();
    encoding.writeVarUint(encoderAwareness, MESSAGE_AWARENESS);
    encoding.writeVarUint8Array(
      encoderAwareness,
      awarenessProtocol.encodeAwarenessUpdate(canonicalDoc.awareness, Array.from(awarenessStates.keys())),
    );
    sendReadonly(conn, encoding.toUint8Array(encoderAwareness));
  }

  console.log(`[workspace] readonly session — room: ${docName}`);
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
  '.archjson': 'application/json',
  '.md': 'text/markdown; charset=utf-8',
};

function injectWorkspaceMeta(html: string): string {
  const parts = [
    `\n  <meta name="collab-ws-path" content="/ws">`,
    `\n  <meta name="workspace-name" content="${workspace.name.replace(/"/g, '')}">`,
  ];
  return html.replace('<meta charset="UTF-8">', `<meta charset="UTF-8">${parts.join('')}`);
}

/**
 * Without an explicit Cache-Control, browsers cache heuristically and keep
 * serving stale HTML/bundles after a rebuild. `no-cache` forces revalidation
 * on every load (cheap on localhost, correct after upgrades).
 */
const STATIC_CACHE_HEADERS = { 'Cache-Control': 'no-cache' } as const;

function serveFile(full: string, res: ServerResponse): boolean {
  if (!existsSync(full) || !statSync(full).isFile()) return false;
  const ext = path.extname(full).toLowerCase();
  const type = MIME[ext] ?? 'application/octet-stream';
  if (ext === '.html') {
    void readFile(full, 'utf8').then((raw) => {
      res.writeHead(200, {
        'Content-Type': type,
        ...STATIC_CACHE_HEADERS,
        'Set-Cookie': uiSessionSetCookie(UI_SESSION_TOKEN),
      });
      res.end(injectWorkspaceMeta(raw));
    });
    return true;
  }
  res.writeHead(200, { 'Content-Type': type, ...STATIC_CACHE_HEADERS });
  createReadStream(full).pipe(res);
  return true;
}

async function serveStatic(reqPath: string, res: ServerResponse): Promise<boolean> {
  let pathname = decodeURIComponent(reqPath);
  if (pathname === '/' || pathname === '') pathname = '/index.html';

  if (pathname.startsWith('/dist/')) {
    const name = path.basename(pathname);
    const candidates = [
      path.join(repoRootGuess, 'dist', name),
      path.join(appRoot, 'dist', name),
      path.join(repoRootGuess, 'apps/workspace/dist', name),
    ];
    for (const full of candidates) {
      if (serveFile(full, res)) return true;
    }
    return false;
  }

  const full = path.normalize(path.join(PUBLIC_DIR, pathname.replace(/^\//, '')));
  const rel = path.relative(PUBLIC_DIR, full);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    errJson(res, 403, 'FORBIDDEN', 'Forbidden');
    return true;
  }
  if (path.extname(full).toLowerCase() === '.html' && existsSync(full)) {
    const raw = await readFile(full, 'utf8');
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      ...STATIC_CACHE_HEADERS,
      'Set-Cookie': uiSessionSetCookie(UI_SESSION_TOKEN),
    });
    res.end(injectWorkspaceMeta(raw));
    return true;
  }
  return serveFile(full, res);
}

async function handleApi(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  const cors = agentCorsHeaders();
  if (req.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
    res.writeHead(204, cors);
    res.end();
    return true;
  }

  if (url.pathname === '/api/workspace') {
    json(res, 200, {
      name: workspace.name,
      archjsonDir: workspace.archjsonDir,
      pagesDir: workspace.pagesDir,
      outDir: workspace.outDir,
      defaultView: workspace.defaultView ?? null,
      opaEnabled: policy.enabled,
      opaStatus: opaConfigError !== null ? 'misconfigured' : policy.mode === 'opa' ? 'ok' : 'off',
      agentEnabled: Boolean(agentService) && config.DEMO_MODE !== '1',
      // demo mode never reveals the configured model (AC-13)
      agentModel: config.DEMO_MODE === '1' ? null : effectiveAgent().model,
      demoMode: config.DEMO_MODE === '1',
      ...(config.DEMO_MODE === '1'
        ? { sourceRef: config.SOURCE_REF ?? null, demoMcpUrl: config.DEMO_MCP_URL ?? null }
        : {}),
    });
    return true;
  }

  // lw-chg-019: in demo mode the agent settings and diagram routes answer not found.
  if (config.DEMO_MODE === '1' &&
      (url.pathname === '/api/settings/agent' ||
        url.pathname === '/api/settings/agent/test' ||
        url.pathname === '/api/agent/diagram')) {
    errJson(res, 404, 'NOT_FOUND', 'Not found', { hint: 'The diagram agent is off in demo mode. Connect your own agent through the MCP address of the session.' });
    return true;
  }

  // L-08: agent settings (admin-only via PolicyEngine action 'settings.agent').
  if (url.pathname === '/api/settings/agent' && req.method === 'GET') {
    const principal = await authorizeSettings(req, res);
    if (!principal) return true;
    const { agentSettingsSummary } = await import('./workspace/agent-settings.js');
    json(res, 200, await agentSettingsSummary(workspace.archjsonDir, envAgentConfig()));
    return true;
  }
  if (url.pathname === '/api/settings/agent' && req.method === 'PUT') {
    const principal = await authorizeSettings(req, res);
    if (!principal) return true;
    let bodyRaw = '';
    try {
      bodyRaw = await readHttpBody(req, MAX_AGENT_HTTP_BODY);
    } catch {
      errJson(res, 413, 'TOO_LARGE', 'Body too large', { hint: 'Reduce the request body size and retry.' });
      return true;
    }
    try {
      const body = JSON.parse(bodyRaw || '{}') as {
        baseUrl?: string;
        model?: string;
        apiKey?: string;
        deleteKey?: boolean;
        maxOutputTokens?: number | string | null;
      };
      const changedFields = Object.keys(body).filter((k) => body[k as keyof typeof body] !== undefined);
      const { writeAgentSettingsFile } = await import('./workspace/agent-settings.js');
      const file = await writeAgentSettingsFile(workspace.archjsonDir, body);
      // Audit records the fact and the field names only — never values (no key).
      await auditLog.allow(principal, 'settings.agent.update', `fields:${changedFields.join(',') || 'none'}`, 'api');
      rebuildAgentService();
      const { agentSettingsSummary } = await import('./workspace/agent-settings.js');
      json(res, 200, { ok: true, settings: await agentSettingsSummary(workspace.archjsonDir, envAgentConfig()), fileFields: Object.keys(file) });
    } catch (e) {
      errJson(res, 400, 'VALIDATION_FAILED', e instanceof Error ? e.message : String(e));
    }
    return true;
  }
  if (url.pathname === '/api/settings/agent/test' && req.method === 'POST') {
    const principal = await authorizeSettings(req, res);
    if (!principal) return true;
    let bodyRaw = '';
    try {
      bodyRaw = await readHttpBody(req, MAX_AGENT_HTTP_BODY);
    } catch {
      errJson(res, 413, 'TOO_LARGE', 'Body too large', { hint: 'Reduce the request body size and retry.' });
      return true;
    }
    try {
      const body = JSON.parse(bodyRaw || '{}') as { baseUrl?: string; model?: string; apiKey?: string };
      const result = await testAgentConnection(workspace.archjsonDir, envAgentConfig(), body);
      json(res, 200, result);
    } catch (e) {
      errJson(res, 400, 'VALIDATION_FAILED', e instanceof Error ? e.message : String(e));
    }
    return true;
  }

  // L-10: model templates.
  // lw-chg-020 AC-5: pack summaries (id, name, license, source, entries) for the
  // Library panel and the client-side icon loading. SVG assets are served under
  // /icons/packs/<pack>/<asset> from the loaded packs (see the request handler).
  if (url.pathname === '/api/icon-packs' && req.method === 'GET') {
    json(res, 200, { packs: packSummaries(iconPacksLoaded.packs) });
    return true;
  }

  if (url.pathname === '/api/templates' && req.method === 'GET') {
    const principal = await authorizeRead(req, res, { kind: 'templates' });
    if (!principal) return true;
    const lang = url.searchParams.get('lang') ?? 'en';
    json(res, 200, { templates: await listTemplates(TEMPLATES_DIR, lang) });
    return true;
  }

  const tplMatch = url.pathname.match(/^\/api\/templates\/([^/]+)\/instantiate$/);
  if (tplMatch && req.method === 'POST') {
    const tplId = decodeURIComponent(tplMatch[1]!);
    const modelId = `${tplId}-pending`;
    const principal = await authorizeWrite(req, res, { kind: 'model', modelId, operation: 'create-from-template' });
    if (!principal) return true;
    let bodyRaw = '';
    try {
      bodyRaw = await readHttpBody(req, MAX_AGENT_HTTP_BODY);
    } catch {
      errJson(res, 413, 'TOO_LARGE', 'Body too large', { hint: 'Reduce the request body size and retry.' });
      return true;
    }
    let body: { lang?: string; name?: string };
    try {
      body = JSON.parse(bodyRaw || '{}') as { lang?: string; name?: string };
    } catch {
      errJson(res, 400, 'VALIDATION_FAILED', 'Invalid JSON', { hint: 'Send a JSON body such as {"lang":"en","name":"My model"}.' });
      return true;
    }
    const lang = body.lang ?? 'en';
    // lw-chg-014 task 1.4: an agent principal instantiating a template over HTTP
    // gets a model_create proposal, never a direct write.
    if (principal.type === 'agent') {
      try {
        const { createModelCreateProposal } = await import('./workspace/proposal-document.js');
        let name = body.name?.trim();
        if (!name) {
          const tpl = await readTemplateProject(TEMPLATES_DIR, tplId, lang);
          if (!tpl) {
            errJson(res, 404, 'NOT_FOUND', 'Template not found', { hint: 'List templates with GET /api/templates.' });
            return true;
          }
          name = tpl.name;
        }
        const { proposal, modelId } = await createModelCreateProposal({
          archjsonDir: workspace.archjsonDir,
          templatesDir: TEMPLATES_DIR,
          fontsDir: path.join(PUBLIC_DIR, 'fonts'),
          iconPacks: iconPacksLoaded.packs,
          name,
          templateId: tplId,
          reason: `Template instantiate: ${tplId} as "${name}"`,
          sourceKind: 'agent',
          principal: { kind: principal.type, id: principal.id },
          client: null,
          transport: 'http',
        });
        await auditLog.allow(principal, 'template.instantiate.proposal', `proposal:${proposal.id}`, 'api');
        json(res, 200, { ok: true, proposalId: proposal.id, modelId, kind: 'model_create', status: 'pending' });
      } catch (e) {
        const we = e as { code?: string; message?: string; hint?: string; details?: Record<string, unknown> };
        if (we && typeof we.code === 'string') {
          errJson(res, we.code === 'DUPLICATE_NAME' ? 409 : we.code === 'NOT_FOUND' ? 404 : 400, we.code, we.message ?? 'Invalid request', { hint: we.hint, details: we.details });
        } else {
          errJson(res, 400, 'VALIDATION_FAILED', e instanceof Error ? e.message : String(e));
        }
      }
      return true;
    }
    try {
      const created = await instantiateTemplate(TEMPLATES_DIR, writePathDeps(), tplId, lang, principal, body.name);
      if (!created) {
        errJson(res, 404, 'NOT_FOUND', 'Template not found', { hint: 'List templates with GET /api/templates.' });
        return true;
      }
      json(res, 200, {
        ok: true,
        id: created.id,
        applied: created.applied,
        revision: created.revision,
      });
    } catch (e) {
      const we = (e as { workspaceError?: { code: string; message: string; hint?: string; details?: Record<string, unknown>; doc?: string } }).workspaceError;
      if (we) {
        errJson(res, 409, we.code, we.message, { hint: we.hint, details: we.details, doc: we.doc });
      } else {
        errJson(res, 400, 'VALIDATION_FAILED', e instanceof Error ? e.message : String(e));
      }
    }
    return true;
  }

  if (url.pathname === '/api/models' && req.method === 'GET') {
    json(res, 200, { models: await listModels(workspace.archjsonDir) });
    return true;
  }

  // lw-chg-016: agent event channel (SSE) with the same auth and policy as REST reads.
  if (url.pathname === '/api/events' && req.method === 'GET') {
    const principal = await authorizeRead(req, res, { kind: 'events' });
    if (!principal) return true;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      ...cors,
    });
    const lastEventId = req.headers['last-event-id'];
    const lastId = typeof lastEventId === 'string' && lastEventId.length > 0 ? lastEventId : null;
    for (const ev of replayAfter(lastId)) res.write(formatSse(ev));
    const listener = (ev: AgentEvent) => {
      try {
        res.write(formatSse(ev));
      } catch {
        /* client gone; the close handler unsubscribes */
      }
    };
    const unsubscribe = subscribe(listener);
    const ping = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        /* client gone */
      }
    }, 25_000);
    req.on('close', () => {
      clearInterval(ping);
      unsubscribe();
    });
    return true;
  }

  const exportMatch = url.pathname.match(/^\/api\/models\/([^/]+)\/export$/);
  if (exportMatch && req.method === 'GET') {
    const modelId = decodeURIComponent(exportMatch[1]!);
    const principal = await authorizeRead(req, res, { kind: 'model', modelId, operation: 'export' });
    if (!principal) return true;
    const format = (url.searchParams.get('format') ?? '') as ExportFormat | '';
    if (format !== 'archjson' && format !== 'markdown' && format !== 'png') {
      errJson(res, 400, 'VALIDATION_FAILED', 'Missing or unknown format', {
        hint: 'Use format=archjson, format=markdown or format=png.',
      });
      return true;
    }
    try {
      const exported = await buildModelExport(
        workspace.archjsonDir,
        modelId,
        format,
        url.searchParams.get('view'),
        path.join(PUBLIC_DIR, 'fonts'),
        iconPacksLoaded.packs,
      );
      if (!exported.ok) {
        if (exported.error.code === 'MODEL_NOT_FOUND') {
          await errModelNotFound(res, workspace.archjsonDir);
        } else {
          errJson(res, exported.status, exported.error.code, exported.error.message, {
            hint: exported.error.hint,
            details: exported.error.details,
          });
        }
        return true;
      }
      res.writeHead(200, {
        'Content-Type': exported.contentType,
        'Content-Disposition': `attachment; filename="${exported.filename}"`,
        ...agentCorsHeaders(),
      });
      res.end(exported.body);
    } catch (e) {
      errJson(res, 500, 'INTERNAL', e instanceof Error ? e.message : String(e));
    }
    return true;
  }

  const modelMatch = url.pathname.match(/^\/api\/models\/([^/]+)(?:\/(save|import)?)?$/);
  if (modelMatch) {
    const modelId = decodeURIComponent(modelMatch[1]!);
    const action = modelMatch[2];

    if (req.method === 'GET' && !action) {
      const project = await readModel(workspace.archjsonDir, modelId);
      if (!project) {
        await errModelNotFound(res, workspace.archjsonDir);
        return true;
      }
      json(res, 200, project);
      return true;
    }

    if (req.method === 'PUT' && !action) {
      let raw: string;
      try {
        raw = await readHttpBody(req, MAX_AGENT_HTTP_BODY);
      } catch {
        errJson(res, 413, 'TOO_LARGE', 'Body too large', { hint: 'Reduce the request body size and retry.' });
        return true;
      }
      let putProject: unknown;
      try {
        putProject = loadArchProject(raw);
      } catch (e) {
        errJson(res, 400, 'VALIDATION_FAILED', e instanceof Error ? e.message : String(e));
        return true;
      }
      // lw-chg-022: the model and catalog go into the policy input as data (AC-1).
      const principal = await authorizeWrite(
        req,
        res,
        modelWriteResource(undefined, { kind: 'model', modelId, operation: 'put' }, putProject),
        modelRevisionOf(putProject),
      );
      if (!principal) return true;
      if (await denyAgentModelWrite(res, principal, 'put', `model:${modelId}`)) return true;
      try {
        const project = loadArchProject(raw);
        const written = await applyModelWrite(writePathDeps(), {
          modelId,
          project,
          principal,
          ifMatch: ifMatchOf(req),
          auditAction: 'put',
          auditSource: 'api',
        });
        if (!written.ok) {
          errJson(res, written.status, written.error.code, written.error.message, {
            hint: written.error.hint,
            details: written.error.details,
            doc: written.error.doc,
          });
          return true;
        }
        json(res, 200, { ok: true, id: modelId, applied: written.applied, revision: written.revision });
      } catch (e) {
        errJson(res, 400, 'VALIDATION_FAILED', e instanceof Error ? e.message : String(e));
      }
      return true;
    }

    if (req.method === 'POST' && action === 'import') {
      const principal = await authorizeWrite(req, res, { kind: 'model', modelId, operation: 'import' });
      if (!principal) return true;
      if (await denyAgentModelWrite(res, principal, 'import', `model:${modelId}`)) return true;
      let raw: string;
      try {
        raw = await readHttpBody(req, MAX_AGENT_HTTP_BODY);
      } catch {
        errJson(res, 413, 'TOO_LARGE', 'Body too large', { hint: 'Reduce the request body size and retry.' });
        return true;
      }
      try {
        const project = loadArchProject(raw);
        const written = await applyModelWrite(writePathDeps(), {
          modelId,
          project,
          principal,
          ifMatch: ifMatchOf(req),
          auditAction: 'import',
          auditSource: 'api',
        });
        if (!written.ok) {
          errJson(res, written.status, written.error.code, written.error.message, {
            hint: written.error.hint,
            details: written.error.details,
            doc: written.error.doc,
          });
          return true;
        }
        json(res, 200, { ok: true, id: modelId, applied: written.applied, revision: written.revision });
      } catch (e) {
        errJson(res, 400, 'VALIDATION_FAILED', e instanceof Error ? e.message : String(e));
      }
      return true;
    }

    if (req.method === 'POST' && action === 'save') {
      let bodyRaw = '';
      try {
        bodyRaw = await readHttpBody(req, MAX_AGENT_HTTP_BODY);
      } catch {
        errJson(res, 413, 'TOO_LARGE', 'Body too large', { hint: 'Reduce the request body size and retry.' });
        return true;
      }
      // lw-chg-025 AC-1: the client sends the target time layer; the policy
      // input carries its KIND (base | override), never the literal name.
      // lw-chg-022 AC-1: the saved model and the catalog go in as OPA data.
      let targetLayer: string | undefined;
      let saveProject: unknown;
      try {
        const parsed = JSON.parse(bodyRaw || '{}') as { layer?: unknown; project?: unknown };
        if (typeof parsed.layer === 'string' && parsed.layer !== '') targetLayer = parsed.layer;
        saveProject = parsed.project;
      } catch {
        /* body validated below */
      }
      const principal = await authorizeWrite(
        req,
        res,
        modelWriteResource(targetLayer, { kind: 'model', modelId, operation: 'save' }, saveProject),
        saveProject !== undefined ? modelRevisionOf(saveProject) : undefined,
      );
      if (!principal) return true;
      if (await denyAgentModelWrite(res, principal, 'save', `model:${modelId}`)) return true;
      try {
        if (bodyRaw.trim()) {
          const body = JSON.parse(bodyRaw) as { project?: unknown };
          if (body.project !== undefined) {
            const project = parseArchProjectValue(body.project);
            const written = await applyModelWrite(writePathDeps(), {
              modelId,
              project,
              principal,
              ifMatch: ifMatchOf(req),
              auditAction: 'save',
              auditSource: 'api',
            });
            if (!written.ok) {
              errJson(res, written.status, written.error.code, written.error.message, {
                hint: written.error.hint,
                details: written.error.details,
                doc: written.error.doc,
              });
              return true;
            }
            void telemetry.recordSave(crypto.randomUUID(), modelId);
            json(res, 200, {
              ok: true,
              id: modelId,
              project: written.project,
              applied: written.applied,
              revision: written.revision,
            });
            return true;
          }
        }
        const ydoc = docs.get(modelId) as YDoc | undefined;
        if (!ydoc) {
          errJson(res, 404, 'NOT_FOUND', 'Room not loaded in memory; open the diagram first', { hint: 'Open the diagram in the editor first.' });
          return true;
        }
        const project = archProjectFromYDoc(ydoc);
        const written = await applyModelWrite(writePathDeps(), {
          modelId,
          project,
          principal,
          ifMatch: ifMatchOf(req),
          auditAction: 'save',
          auditSource: 'ui',
        });
        if (!written.ok) {
          errJson(res, written.status, written.error.code, written.error.message, {
            hint: written.error.hint,
            details: written.error.details,
            doc: written.error.doc,
          });
          return true;
        }
        json(res, 200, {
          ok: true,
          id: modelId,
          project: written.project,
          applied: written.applied,
          revision: written.revision,
        });
      } catch (e) {
        errJson(res, 500, 'INTERNAL', e instanceof Error ? e.message : String(e));
      }
      return true;
    }
  }

  const historyMatch = url.pathname.match(/^\/api\/models\/([^/]+)\/(history|rollback)$/);
  if (historyMatch) {
    const modelId = decodeURIComponent(historyMatch[1]!);
    const action = historyMatch[2];
    if (action === 'history' && req.method === 'GET') {
      json(res, 200, { history: await listHistoryWithDiffs(workspace.archjsonDir, modelId) });
      return true;
    }
    if (action === 'rollback' && req.method === 'POST') {
      const principal = await authorizeWrite(req, res, { kind: 'model', modelId, operation: 'rollback' });
      if (!principal) return true;
      let bodyRaw = '';
      try {
        bodyRaw = await readHttpBody(req, MAX_AGENT_HTTP_BODY);
      } catch {
        errJson(res, 413, 'TOO_LARGE', 'Body too large', { hint: 'Reduce the request body size and retry.' });
        return true;
      }
      try {
        const body = JSON.parse(bodyRaw) as { seq?: number };
        if (typeof body.seq !== 'number') {
          errJson(res, 400, 'VALIDATION_FAILED', 'Missing seq');
          return true;
        }
        const project = await rollbackTo(workspace.archjsonDir, modelId, body.seq);
        json(res, 200, { ok: true, id: modelId, project });
      } catch (e) {
        errJson(res, 400, 'VALIDATION_FAILED', e instanceof Error ? e.message : String(e));
      }
      return true;
    }
  }

  // L-07: read one save-history snapshot (diff base for the history panel).
  const historySeqMatch = url.pathname.match(/^\/api\/models\/([^/]+)\/history\/(\d+)$/);
  if (historySeqMatch && req.method === 'GET') {
    const modelId = decodeURIComponent(historySeqMatch[1]!);
    const seq = Number.parseInt(historySeqMatch[2]!, 10);
    const principal = await authorizeRead(req, res, { kind: 'model', modelId, operation: 'history-snapshot', seq });
    if (!principal) return true;
    try {
      const project = await readSnapshot(workspace.archjsonDir, modelId, seq);
      json(res, 200, { ok: true, id: modelId, seq, project });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('ENOENT') || msg.includes('Invalid seq')) {
        errJson(res, 404, 'NOT_FOUND', `No snapshot for ${modelId}#${seq}`);
      } else {
        errJson(res, 400, 'VALIDATION_FAILED', msg);
      }
    }
    return true;
  }

  if (url.pathname === '/api/pages' && req.method === 'GET') {
    json(res, 200, { pages: await listPages(workspace.pagesDir) });
    return true;
  }

  // LW-FR-WIK-004: workspace search.
  if (url.pathname === '/api/search' && req.method === 'GET') {
    const q = url.searchParams.get('q') ?? '';
    const { searchWorkspace } = await import('./workspace/search.js');
    json(res, 200, await searchWorkspace(workspace.archjsonDir, workspace.pagesDir, q));
    return true;
  }

  // LW-FR-DAT-004/006: relation chain and lineage.
  const chainMatch = url.pathname.match(/^\/api\/models\/([^/]+)\/chain\/([^/]+)$/);
  if (chainMatch && req.method === 'GET') {
    const modelId = decodeURIComponent(chainMatch[1]!);
    const elementId = decodeURIComponent(chainMatch[2]!);
    const project = await readModel(workspace.archjsonDir, modelId);
    if (!project) {
      await errModelNotFound(res, workspace.archjsonDir);
      return true;
    }
    const { relationChain } = await import('./workspace/lineage.js');
    json(res, 200, { chain: relationChain(project, elementId) });
    return true;
  }
  const lineageMatch = url.pathname.match(/^\/api\/models\/([^/]+)\/lineage$/);
  if (lineageMatch && req.method === 'GET') {
    const modelId = decodeURIComponent(lineageMatch[1]!);
    const project = await readModel(workspace.archjsonDir, modelId);
    if (!project) {
      await errModelNotFound(res, workspace.archjsonDir);
      return true;
    }
    const { lineageExport } = await import('./workspace/lineage.js');
    json(res, 200, { lineage: lineageExport(project) });
    return true;
  }

  // LW-FR-DAT-003: quality report.
  const qualityMatch = url.pathname.match(/^\/api\/models\/([^/]+)\/quality$/);
  if (qualityMatch && req.method === 'GET') {
    const modelId = decodeURIComponent(qualityMatch[1]!);
    const project = await readModel(workspace.archjsonDir, modelId);
    if (!project) {
      await errModelNotFound(res, workspace.archjsonDir);
      return true;
    }
    const { qualityReport } = await import('./workspace/quality.js');
    json(res, 200, qualityReport(project));
    return true;
  }

  // LW-FR-REV-001: comments API.
  const commentsMatch = url.pathname.match(/^\/api\/models\/([^/]+)\/comments(?:\/([^/]+))?$/);
  if (commentsMatch) {
    const modelId = decodeURIComponent(commentsMatch[1]!);
    const commentId = commentsMatch[2] ? decodeURIComponent(commentsMatch[2]) : undefined;
    const { listComments, addComment, deleteComment } = await import('./workspace/comments.js');
    if (req.method === 'GET') {
      json(res, 200, { comments: await listComments(workspace.archjsonDir, modelId) });
      return true;
    }
    if (req.method === 'POST') {
      const principal = await authorizeWrite(req, res, { kind: 'comment', modelId });
      if (!principal) return true;
      const raw = await readHttpBody(req, MAX_AGENT_HTTP_BODY);
      const body = JSON.parse(raw) as { targetType: 'element' | 'relation' | 'view'; targetId: string; text: string };
      const comment = await addComment(workspace.archjsonDir, modelId, body.targetType, body.targetId, principal.id, body.text);
      json(res, 200, comment);
      return true;
    }
    if (req.method === 'DELETE' && commentId) {
      const principal = await authorizeWrite(req, res, { kind: 'comment', modelId, operation: 'delete' });
      if (!principal) return true;
      const ok = await deleteComment(workspace.archjsonDir, modelId, commentId);
      if (ok) { json(res, 200, { ok: true }); } else { errJson(res, 404, 'NOT_FOUND', 'Comment not found'); }
      return true;
    }
  }

  // LW-FR-AGT-010: MCP server on the official SDK, Streamable HTTP at /mcp
  // (POST plus the GET/DELETE of the transport). The SDK handles the
  // initialization handshake; CORS (LW-NFR-SEC-006) applies to every method.
  if (url.pathname === '/mcp') {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      res.end();
      return true;
    }
    if (req.method !== 'POST' && req.method !== 'GET' && req.method !== 'DELETE') {
      errJson(res, 405, 'VALIDATION_FAILED', 'Method not allowed');
      return true;
    }
    let raw = '';
    if (req.method === 'POST') {
      try {
        raw = await readHttpBody(req, MAX_AGENT_HTTP_BODY);
      } catch {
        errJson(res, 413, 'TOO_LARGE', 'Body too large', { hint: 'Reduce the request body size and retry.' });
        return true;
      }
    }
    let parsedBody: unknown;
    try {
      parsedBody = raw ? JSON.parse(raw) : undefined;
    } catch {
      errJson(res, 400, 'VALIDATION_FAILED', 'Invalid JSON');
      return true;
    }
    try {
      const { createCanvasHttpHandler } = await import('./workspace/mcp.js');
      const handler = createCanvasHttpHandler(
        {
          archjsonDir: workspace.archjsonDir,
          pagesDir: workspace.pagesDir,
          auth,
          policy,
          audit: auditLog,
          // lw-chg-017: render_png uses the repository fonts only.
          // lw-chg-014: model_create loads shipped templates and renders the preview PNG.
          templatesDir: TEMPLATES_DIR,
          fontsDir: path.join(PUBLIC_DIR, 'fonts'),
          iconPacks: iconPacksLoaded.packs,
          // Room-first reads so MCP tools see the same state as the live canvas.
          getRoom: (modelId) => docs.get(modelId) as YDoc | undefined,
        },
        { headers: req.headers },
        parsedBody,
        MAX_AGENT_HTTP_BODY,
      );
      const request = new Request(`http://127.0.0.1:${PORT}/mcp`, {
        method: req.method,
        headers: req.headers as HeadersInit,
        body: req.method === 'POST' ? raw : undefined,
      });
      const response = await handler.fetch(request);
      const headers: Record<string, string> = { ...cors };
      response.headers.forEach((v, k) => {
        headers[k] = v;
      });
      res.writeHead(response.status, headers);
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (e) {
      // lw-chg-021 AC-6 (F1): a stale lazy-module graph (a merge added an export)
      // fails linking here. Answer structurally, without filesystem paths.
      const msg = e instanceof Error ? e.message : String(e);
      if (isStaleModuleGraphError(msg)) {
        errJson(res, 503, 'MCP_UNAVAILABLE', 'MCP module graph is stale', {
          hint: 'Restart the workspace process so it loads the current working tree.',
        });
      } else {
        errJson(res, 500, 'INTERNAL', msg);
      }
    }
    return true;
  }

  // LW-FR-REV-005/006/007: proposal review endpoints (list, accept all, partial accept, reject).
  // lw-chg-033 P1/B2: preview endpoint resolves the proposed ArchProject for the UI.
  const proposalsMatch = url.pathname.match(/^\/api\/models\/([^/]+)\/proposals(?:\/([^/]+)\/(accept|reject|preview))?$/);
  if (proposalsMatch) {
    const modelId = decodeURIComponent(proposalsMatch[1]!);
    const proposalId = proposalsMatch[2] ? decodeURIComponent(proposalsMatch[2]) : undefined;
    const action = proposalsMatch[3] as 'accept' | 'reject' | 'preview' | undefined;
    const { listProposals, listModelCreateProposals, readProposal, updateProposal, revisionOfProject, isProposalStale, isModelCreateProposalStale } = await import(
      './workspace/proposals.js'
    );
    if (req.method === 'GET' && !proposalId) {
      const principal = await authorizeRead(req, res, { kind: 'proposals', modelId });
      if (!principal) return true;
      const { readCurrentModel } = await import('./workspace/mcp.js');
      const live = await readCurrentModel({
        archjsonDir: workspace.archjsonDir, getRoom: id => docs.get(id) as YDoc | undefined,
      }, modelId);
      const current = live ? revisionOfProject(live) : null;
      const proposals = (await listProposals(workspace.archjsonDir, modelId)).map((p) => ({
        ...p,
        stale: isProposalStale(p, current),
      }));
      // lw-chg-014: model_create proposals target a model that does not exist
      // yet, so they are listed for every open model; they go stale when the
      // target id is taken (for example by another accepted proposal). The
      // same helper backs the MCP views, so both surfaces agree (Q-05).
      for (const p of await listModelCreateProposals(workspace.archjsonDir)) {
        proposals.push({ ...p, stale: await isModelCreateProposalStale(workspace.archjsonDir, p) });
      }
      json(res, 200, { proposals });
      return true;
    }
    // lw-chg-033 P1/B2: GET preview resolves the proposed ArchProject for the UI.
    if (req.method === 'GET' && proposalId && action === 'preview') {
      const principal = await authorizeRead(req, res, { kind: 'proposals', modelId });
      if (!principal) return true;
      const { resolveProposalProject } = await import('./workspace/mcp.js');
      // Build deps with getRoom so preview reads the same state as the live canvas.
      const resolved = await resolveProposalProject(
        {
          archjsonDir: workspace.archjsonDir,
          getRoom: (id) => docs.get(id) as YDoc | undefined,
        } as Parameters<typeof resolveProposalProject>[0],
        modelId,
        proposalId,
      );
      if (!resolved) {
        errJson(res, 404, 'NOT_FOUND', `Proposal not found or cannot be resolved: ${proposalId}`);
        return true;
      }
      json(res, 200, {
        project: resolved.project,
        viewIds: resolved.viewIds,
        diff: resolved.diff,
      });
      return true;
    }
    if (req.method === 'POST' && proposalId && (action === 'accept' || action === 'reject')) {
      const principal = await authorizeWrite(req, res, { kind: 'proposal', modelId, proposalId, operation: action });
      if (!principal) return true;
      // lw-chg-009 (AC-1): accept may carry { operations: number[] } to apply
      // only the selected operations (partial accept).
      let selectedOperations: number[] | undefined;
      if (action === 'accept') {
        let raw: string;
        try {
          raw = await readHttpBody(req, 16 * 1024);
        } catch {
          errJson(res, 413, 'TOO_LARGE', 'Body too large');
          return true;
        }
        if (raw.trim().length > 0) {
          let body: { operations?: unknown };
          try {
            body = JSON.parse(raw) as { operations?: unknown };
          } catch {
            errJson(res, 400, 'INVALID_JSON', 'Body must be a JSON object');
            return true;
          }
          if (body.operations !== undefined) {
            if (!Array.isArray(body.operations) || body.operations.some((i) => typeof i !== 'number')) {
              errJson(res, 400, 'INVALID_BODY', 'operations must be an array of operation indexes');
              return true;
            }
            selectedOperations = body.operations as number[];
          }
        }
      }
      // lw-chg-014: a model_create proposal lives under its target model id, which
      // may differ from the open model in the URL; resolve the proposal's own id.
      let effectiveModelId = modelId;
      if (!(await readProposal(workspace.archjsonDir, modelId, proposalId))) {
        const match = (await listModelCreateProposals(workspace.archjsonDir)).find((p) => p.id === proposalId);
        if (match) effectiveModelId = match.modelId;
      }
      const { decideProposal } = await import('./workspace/proposal-decide.js');
      const result = await decideProposal(
        {
          archjsonDir: workspace.archjsonDir,
          policy,
          audit: auditLog,
          getRoom: (id) => docs.get(id) as YDoc | undefined,
        },
        principal,
        effectiveModelId,
        proposalId,
        action,
        selectedOperations,
      );
      if (!result.ok) {
        errJson(res, result.status, result.code, result.message, { hint: result.hint, details: result.details });
        return true;
      }
      json(res, 200, {
        ok: true,
        id: proposalId,
        ...(result.id ? { modelId: result.id } : {}),
        status: result.status,
        ...(result.project ? { project: result.project } : {}),
        ...(result.applied ? { applied: result.applied } : {}),
        ...(result.revision ? { revision: result.revision } : {}),
      });
      return true;
    }
  }

  const pageMatch = url.pathname.match(/^\/api\/pages\/(.+)$/);
  if (pageMatch) {
    const slug = decodeURIComponent(pageMatch[1]!);
    if (req.method === 'GET') {
      const page = await readPage(workspace.pagesDir, slug);
      if (!page) {
        errJson(res, 404, 'NOT_FOUND', 'Page not found');
        return true;
      }
      json(res, 200, {
        ...page,
        html: renderPagePreviewHtml(page.markdown),
      });
      return true;
    }
    if (req.method === 'PUT') {
      if (!(await authorizeWrite(req, res, { kind: 'page', slug }))) return true;
      let raw: string;
      try {
        raw = await readHttpBody(req, MAX_AGENT_HTTP_BODY);
      } catch {
        errJson(res, 413, 'TOO_LARGE', 'Body too large', { hint: 'Reduce the request body size and retry.' });
        return true;
      }
      let markdown = raw;
      try {
        const parsed = JSON.parse(raw) as { markdown?: string };
        if (typeof parsed.markdown === 'string') markdown = parsed.markdown;
      } catch {
        /* treat as raw markdown */
      }
      try {
        await writePage(workspace.pagesDir, slug, markdown);
        const page = await readPage(workspace.pagesDir, slug);
        json(res, 200, { ...page, html: page ? renderPagePreviewHtml(page.markdown) : '' });
      } catch (e) {
        errJson(res, 400, 'VALIDATION_FAILED', e instanceof Error ? e.message : String(e));
      }
      return true;
    }
    if (req.method === 'DELETE') {
      if (!(await authorizeWrite(req, res, { kind: 'page', slug, operation: 'delete' }))) return true;
      try {
        const ok = await deletePage(workspace.pagesDir, slug);
        if (ok) { json(res, 200, { ok: true }); } else { errJson(res, 404, 'NOT_FOUND', 'Page not found'); }
      } catch (e) {
        errJson(res, 400, 'VALIDATION_FAILED', e instanceof Error ? e.message : String(e));
      }
      return true;
    }
  }

  return false;
}

function envAgentConfig(): { baseUrl?: string; model?: string; apiKey?: string; maxOutputTokens?: string } {
  return {
    baseUrl: process.env.AGENT_BASE_URL || undefined,
    model: process.env.AGENT_MODEL || undefined,
    apiKey: process.env.AGENT_API_KEY || undefined,
    maxOutputTokens: process.env.AGENT_MAX_OUTPUT_TOKENS || undefined,
  };
}

function effectiveAgent(): { baseUrl: string | null; model: string | null; apiKey: string | null } {
  // Synchronous best-effort view for /api/workspace; the service itself is
  // rebuilt async from env + settings file.
  const env = envAgentConfig();
  return {
    baseUrl: env.baseUrl ?? null,
    model: env.model ?? null,
    apiKey: env.apiKey ?? null,
  };
}

/** L-08: settings endpoints are admin-only through the same PolicyEngine. */
async function authorizeSettings(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<Principal | null> {
  const principal = await auth.authenticate(req);
  // B-06: admin-only, independent of the policy engine.
  const allowed = await authorizeAgentSettings(policy, principal);
  if (!allowed) {
    try {
      await auditLog.deny(principal, AGENT_SETTINGS_ACTION, 'settings/agent', 'api');
    } catch (err) {
      console.error('[workspace] audit deny record failed', err);
      errJson(res, 500, 'INTERNAL', 'Audit log write failed');
      return null;
    }
    errJson(res, 403, 'FORBIDDEN', 'Forbidden');
    return null;
  }
  return principal;
}

type AgentTestResult = {
  ok: boolean;
  latencyMs: number;
  modelFound: boolean;
  errorKind: 'auth' | 'network' | 'timeout' | 'model' | 'other';
};

/** L-08: probe {baseUrl}/models, then a minimal chat completion (no small max_tokens). */
async function testAgentConnection(
  archjsonDir: string,
  env: { baseUrl?: string; model?: string; apiKey?: string; maxOutputTokens?: string },
  form: { baseUrl?: string; model?: string; apiKey?: string },
): Promise<AgentTestResult> {
  const { effectiveAgentConfig, readAgentSettingsFile, redactProviderError } = await import('./workspace/agent-settings.js');
  const file = await readAgentSettingsFile(archjsonDir);
  const eff = effectiveAgentConfig(env, file);
  const baseUrl = (form.baseUrl?.trim() || eff.baseUrl || '').replace(/\/$/, '');
  const model = form.model?.trim() || eff.model || '';
  // Key from the form wins; otherwise the stored key.
  const apiKey = form.apiKey && form.apiKey.length > 0 ? form.apiKey : eff.apiKey;
  const started = Date.now();
  const latencyMs = () => Date.now() - started;
  if (!/^https?:\/\//i.test(baseUrl)) {
    return { ok: false, latencyMs: latencyMs(), modelFound: false, errorKind: 'other' };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(`${baseUrl}/models`, {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      signal: ctrl.signal,
    });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, latencyMs: latencyMs(), modelFound: false, errorKind: 'auth' };
    }
    if (!res.ok) {
      return { ok: false, latencyMs: latencyMs(), modelFound: false, errorKind: 'network' };
    }
    const payload = (await res.json()) as { data?: { id?: string }[] };
    const modelFound = !!model && (payload.data ?? []).some((m) => m.id === model);
    if (model && !modelFound) {
      return { ok: false, latencyMs: latencyMs(), modelFound: false, errorKind: 'model' };
    }
    // Minimal chat completion to prove the key/model work end-to-end. No
    // max_tokens cap below 1024 (reasoning models need headroom); a configured
    // cap (C-02) raises the probe to that cap when it is higher.
    const cap = Math.max(1024, eff.maxOutputTokens ?? 0);
    const chat = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: model || payload.data?.[0]?.id || '',
        messages: [{ role: 'user', content: 'ping' }],
        max_tokens: cap,
      }),
      signal: ctrl.signal,
    });
    if (chat.status === 401 || chat.status === 403) {
      return { ok: false, latencyMs: latencyMs(), modelFound, errorKind: 'auth' };
    }
    if (!chat.ok) {
      return { ok: false, latencyMs: latencyMs(), modelFound, errorKind: 'network' };
    }
    // Never forward the provider's response text (may echo the key).
    return { ok: true, latencyMs: latencyMs(), modelFound, errorKind: 'other' };
  } catch (e) {
    const aborted = e instanceof Error && e.name === 'AbortError';
    void redactProviderError; // redaction helper used by callers for logs
    return {
      ok: false,
      latencyMs: latencyMs(),
      modelFound: false,
      errorKind: aborted ? 'timeout' : 'network',
    };
  } finally {
    clearTimeout(timer);
  }
}

const server = createServer((req, res) => {
  void (async () => {
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);
    const cors = agentCorsHeaders();

    if (await handleApi(req, res, url)) return;

    if (url.pathname === '/api/agent/diagram') {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, cors);
        res.end();
        return;
      }
      if (req.method !== 'POST') {
        errJson(res, 405, 'VALIDATION_FAILED', 'Method not allowed');
        return;
      }
      let raw: string;
      try {
        raw = await readHttpBody(req, MAX_AGENT_HTTP_BODY);
      } catch {
        errJson(res, 413, 'TOO_LARGE', 'Body too large', { hint: 'Reduce the request body size and retry.' });
        return;
      }
      let body: {
        prompt?: string;
        room?: string;
        currentProject?: unknown;
        sessionId?: string;
        context?: { activeViewId?: string; activeTimeLayerId?: string; selectedElementIds?: string[] };
      };
      try {
        body = JSON.parse(raw) as typeof body;
      } catch {
        errJson(res, 400, 'VALIDATION_FAILED', 'Invalid JSON');
        return;
      }
      if (!body.prompt || typeof body.prompt !== 'string') {
        errJson(res, 400, 'VALIDATION_FAILED', 'Missing prompt', { hint: 'Send a JSON body with a prompt field.' });
        return;
      }
      const room = body.room?.trim() || 'arch-diagram-default';
      const sessionId = [room, body.sessionId?.trim()].filter(Boolean).join(':') || room;
      const principal = await auth.authenticate(req);
      const access = await sessionAccess(principal, room);
      if (!access.canWrite) {
        errJson(res, 403, 'FORBIDDEN', 'Forbidden');
        return;
      }
      // LW-FR-ACC-006: agent run goes through the same PolicyEngine.
      const agentAllowed = await policy.allow({ action: 'agent', principal, resource: { room } });
      if (!agentAllowed) {
        try {
          await auditLog.deny(principal, 'agent', `room:${room}`, 'api');
        } catch (err) {
          console.error('[workspace] audit deny (agent) failed', err);
        }
        errJson(res, 403, 'FORBIDDEN', 'Forbidden');
        return;
      }
      if (!agentService) {
        errJson(res, 503, 'NOT_INITIALIZED', 'Agent is not configured (set AGENT_MODEL, AGENT_BASE_URL and AGENT_API_KEY)');
        return;
      }

      // The chat panel sends Accept: text/event-stream for live tool/text
      // updates; JSON stays the default for the CLI and tests.
      const wantsSse = (req.headers.accept ?? '').includes('text/event-stream');
      if (wantsSse) {
        const ac = new AbortController();
        res.on('close', () => {
          if (!res.writableEnded) ac.abort();
        });
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
          ...cors,
        });
        const send = (event: DiagramAgentStreamEvent): void => {
          if (res.writableEnded) return;
          res.write(`data: ${JSON.stringify(event)}\n\n`);
        };
        const flushHeaders = (res as unknown as { flushHeaders?: () => void }).flushHeaders?.bind(res);
        flushHeaders?.();
        try {
          await agentService.runStream(
            {
              prompt: body.prompt,
              room,
              currentProject: body.currentProject,
              context: body.context,
              sessionId,
              abortSignal: ac.signal,
            },
            send,
          );
          // The runner already emits status:done / proposal; nothing to add.
        } catch (e) {
          send({ type: 'error', message: e instanceof Error ? e.message : String(e) });
        } finally {
          res.end();
        }
        return;
      }

      try {
        const out = await agentService.run({
          prompt: body.prompt,
          room,
          currentProject: body.currentProject,
          context: body.context,
          sessionId,
        });
        json(res, 200, out);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const isValidation = /^Invalid currentProject:|^Missing prompt/.test(msg);
        errJson(res, isValidation ? 400 : 500, isValidation ? 'VALIDATION_FAILED' : 'INTERNAL', msg);
      }
      return;
    }

    const snapshotRoom = snapshotRoomFromPath(url.pathname);
    const whoAmIRoom = whoAmIRoomFromPath(url.pathname);

    if (whoAmIRoom) {
      const principal = await auth.authenticate(req);
      // lw-chg-025 AC-2: ?layer=<id> asks the write affordance for that target layer.
      const layerParam = url.searchParams.get('layer') ?? undefined;
      const access = await sessionAccess(principal, whoAmIRoom, layerParam);
      json(res, 200, {
        principal,
        session: {
          room: whoAmIRoom,
          canJoin: access.canJoin,
          canWrite: access.canWrite,
          mode: access.mode,
          writeAffordance: access.writeAffordance,
        },
      });
      return;
    }

    if (snapshotRoom) {
      const principal = await auth.authenticate(req);
      const access = await sessionAccess(principal, snapshotRoom);
      if (!access.canJoin) {
        errJson(res, 403, 'FORBIDDEN', 'Forbidden');
        return;
      }

      const ydoc = docs.get(snapshotRoom);
      const spec = ydoc
        ? renderViewFromYDoc(ydoc as Parameters<typeof renderViewFromYDoc>[0])
        : { nodes: [], edges: [] };
      const redacted = await policy.redact(spec, {
        action: 'read',
        principal,
        resource: { room: snapshotRoom },
      });
      json(res, 200, redacted);
      return;
    }

    if (url.pathname === '/health' || url.pathname === '/api/health') {
      json(res, 200, { status: 'ok', server: 'linked-workspace', workspace: workspace.name });
      return;
    }

    if (url.pathname === '/ready' || url.pathname === '/api/ready') {
      // lw-chg-025 AC-6: a misconfigured OPA decision URL makes /ready not-ready.
      if (opaConfigError !== null) {
        json(res, 503, { status: 'not-ready', cause: 'policy', detail: opaConfigError });
        return;
      }
      // LW-NFR-OPS-005/008: /ready returns 503 when the data dir is unavailable
      // or a model file fails the current schema; the error names the file path.
      const dirReady = existsSync(workspace.archjsonDir) && existsSync(workspace.pagesDir);
      if (!dirReady) {
        json(res, 503, { status: 'not-ready', dataDir: workspace.archjsonDir });
        return;
      }
      const schemaErrors: string[] = [];
      try {
        const { readdir } = await import('node:fs/promises');
        const entries = await readdir(workspace.archjsonDir);
        for (const name of entries) {
          if (!name.endsWith('.archjson')) continue;
          const filePath = `${workspace.archjsonDir}/${name}`;
          try {
            const raw = await readFile(filePath, 'utf8');
            loadArchProject(raw);
          } catch (e) {
            schemaErrors.push(`${filePath}: ${e instanceof Error ? e.message : String(e)}`);
          }
        }
      } catch {
        // readdir failed — treat as not ready
      }
      if (schemaErrors.length > 0) {
        json(res, 503, { status: 'not-ready', errors: schemaErrors });
        return;
      }
      // lw-chg-021 AC-6 (F1): probe the lazily imported MCP module graph so a
      // stale graph fails readiness instead of every /mcp request.
      try {
        await import('./workspace/mcp.js');
      } catch {
        json(res, 503, { status: 'not-ready', code: 'MCP_UNAVAILABLE' });
        return;
      }
      json(res, 200, { status: 'ready', dataDir: workspace.archjsonDir });
      return;
    }

    // lw-chg-020: pack SVG assets are served from the loaded packs, so packs
    // loaded from LW_ICON_PACKS_DIR (outside public/) reach the browser too.
    // With the default packs dir these are the same files public/ serves
    // statically, so default behaviour is unchanged.
    const packAsset = /^\/icons\/packs\/([^/]+)\/([^/]+)$/.exec(url.pathname);
    if (packAsset) {
      const pack = iconPacksLoaded.packs.find((p) => p.manifest.id === decodeURIComponent(packAsset[1]!));
      const asset = pack?.assets[decodeURIComponent(packAsset[2]!)];
      if (pack && asset !== undefined) {
        res.writeHead(200, { 'Content-Type': 'image/svg+xml', ...STATIC_CACHE_HEADERS });
        res.end(asset);
        return;
      }
    }

    if (await serveStatic(url.pathname, res)) return;

    if (url.pathname === '/' || !url.pathname.includes('.')) {
      // SPA fallback
      if (await serveStatic('/index.html', res)) return;
    }

    errJson(res, 404, 'NOT_FOUND', 'Not found');
  })().catch((err) => {
    console.error('[workspace] request failed', err);
    errJson(res, 500, 'INTERNAL', 'Internal server error');
  });
});

const wss = new WebSocketServer({ server });

wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
  // Auth and disk hydration below are async and the y-websocket message
  // listener is attached only afterwards. Buffer messages arriving in between
  // (the client's first sync step on a cold start) and replay them once the
  // listener is in place, so they are not dropped.
  const earlyMessages: Buffer[] = [];
  const bufferEarly = (data: Buffer): void => {
    earlyMessages.push(data);
  };
  ws.on('message', bufferEarly);
  const replayEarly = (): void => {
    ws.off('message', bufferEarly);
    for (const m of earlyMessages.splice(0)) ws.emit('message', m, true);
  };
  void (async () => {
    const docName = roomFromRequest(req);
    const principal = await auth.authenticate(req);
    const access = await sessionAccess(principal, docName);
    if (!access.canJoin) {
      try {
        await auditLog.deny(principal, 'join', `room:${docName}`, 'ui');
      } catch (err) {
        console.error('[workspace] audit deny (ws join) failed', err);
      }
      ws.off('message', bufferEarly);
      ws.close(4403, 'Forbidden');
      return;
    }
    try {
      await auditLog.allow(principal, 'join', `room:${docName}`, 'ui');
    } catch (err) {
      console.error('[workspace] audit allow (ws join) failed', err);
    }

    // Ensure doc exists, then hydrate from disk if empty (before client sync settles).
    const ydoc = getYDoc(docName, true) as unknown as YDoc;
    ensureDocShape(ydoc);
    try {
      const hydrated = await hydrateRoomFromDisk(ydoc, workspace.archjsonDir, docName);
      if (hydrated) console.log(`[workspace] hydrated room ${docName} from disk`);
    } catch (err) {
      console.error(`[workspace] hydrate failed for ${docName}`, err);
    }

    console.log(`[workspace] client connected — room: ${docName} principal=${principal.id}`);

    if (access.canWrite) {
      setupWSConnection(ws, req, {
        docName,
        gc: true,
        ...(persistence ? { persistence: persistence.provider } : {}),
      });
      replayEarly();
      const onUpdate = (): void => {
        scheduleAutosave(docName, ydoc);
      };
      ydoc.on('update', onUpdate);
      ws.on('close', () => {
        ydoc.off('update', onUpdate);
      });
    } else {
      await setupReadonlyWSConnection(ws, req, docName, principal);
      replayEarly();
    }

    ws.on('close', () => console.log(`[workspace] client disconnected — room: ${docName}`));
  })().catch((err) => {
    console.error('[workspace] ws auth failed', err);
    ws.close(1011, 'Internal server error');
  });
});

server.listen(PORT, '0.0.0.0', () => {
  const addr = server.address();
  if (addr && typeof addr === 'object' && typeof addr.port === 'number') {
    PORT = addr.port;
  }
  // Test helper: write the bound port after listen (supports PORT=0).
  const portFile = process.env.LW_TEST_PORT_FILE?.trim();
  if (portFile) {
    try {
      writeFileSync(portFile, String(PORT), 'utf8');
    } catch (err) {
      console.error('[workspace] failed to write LW_TEST_PORT_FILE', err);
    }
  }
  console.log(`[workspace] ${workspace.name}`);
  console.log(`[workspace] models: ${workspace.archjsonDir}`);
  console.log(`[workspace] pages:  ${workspace.pagesDir}`);
  console.log(`[workspace] OPA: ${policy.enabled ? 'enabled' : 'disabled (allow all)'}`);
  console.log(`[workspace] open http://127.0.0.1:${PORT}/`);
});

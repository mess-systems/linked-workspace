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
import { createReadStream, existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { WebSocket } from 'ws';
import type { Doc as YDoc } from 'yjs';
import { DiagramAgentService, type DiagramAgentStreamEvent } from '@linked-workspace/arch-agent';
import {
  archProjectFromYDoc,
  diagramSpecFromYDoc,
  ensureDocShape,
  isOpaPolicyEnabled,
  policyAllow,
  redactSpecByPolicy,
  replaceDiagramInYDoc,
  verifyPrincipal,
} from '@linked-workspace/arch-collab';
import { loadArchProject, parseArchProjectValue } from '@linked-workspace/arch-core';
import { resolveWorkspacePaths, type WorkspacePaths } from './workspace/config.js';
import { hydrateRoomFromDisk, saveRoomToDisk } from './workspace/hydrate.js';
import { listModels, readModel, writeModel } from './workspace/models.js';
import {
  deletePage,
  ensureDefaultIndex,
  listPages,
  readPage,
  writePage,
} from './workspace/pages.js';
import { renderPagePreviewHtml } from './workspace/wikilinks.js';

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Y = require('yjs') as {
  Doc: new () => YDoc;
  encodeStateAsUpdate: (doc: YDoc) => Uint8Array;
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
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
// eslint-disable-next-line @typescript-eslint/no-require-imports
const syncProtocol = require('y-protocols/dist/sync.cjs') as {
  writeSyncStep1: (encoder: unknown, doc: unknown) => void;
  writeSyncStep2: (encoder: unknown, doc: unknown, encodedStateVector?: Uint8Array) => void;
  writeUpdate: (encoder: unknown, update: Uint8Array) => void;
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const awarenessProtocol = require('y-protocols/dist/awareness.cjs') as {
  applyAwarenessUpdate: (awareness: unknown, update: Uint8Array, origin: unknown) => void;
  encodeAwarenessUpdate: (awareness: unknown, clients: number[]) => Uint8Array;
  removeAwarenessStates: (awareness: unknown, clients: number[], origin: unknown) => void;
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const encoding = require('lib0/dist/encoding.cjs') as {
  createEncoder: () => unknown;
  writeVarUint: (encoder: unknown, value: number) => void;
  writeVarUint8Array: (encoder: unknown, value: Uint8Array) => void;
  toUint8Array: (encoder: unknown) => Uint8Array;
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const decoding = require('lib0/dist/decoding.cjs') as {
  createDecoder: (data: Uint8Array) => unknown;
  readVarUint: (decoder: unknown) => number;
  readVarUint8Array: (decoder: unknown) => Uint8Array;
};

const MESSAGE_AWARENESS = 1;
const MESSAGE_SYNC = 0;
const MESSAGE_YJS_SYNC_STEP1 = 0;
const PING_TIMEOUT_MS = 30000;

const PORT = Number(process.env.PORT ?? process.env.COLLAB_PORT ?? 8080);
const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.join(here, '..');
const repoRootGuess = path.join(appRoot, '../..');
const PUBLIC_DIR = path.join(appRoot, 'public');
const PERSISTENCE_DIR =
  process.env.PERSISTENCE_DIR ?? path.join(appRoot, '.yjs-data');

const workspace: WorkspacePaths = resolveWorkspacePaths();
await ensureDefaultIndex(workspace.pagesDir);

const LINKED_WORKSPACE_REPO_ROOT = process.env.LINKED_WORKSPACE_REPO_ROOT ?? workspace.repoRoot ?? repoRootGuess;
const MAX_AGENT_HTTP_BODY = Number(process.env.AGENT_HTTP_MAX_BODY ?? 1_500_000);
const AGENT_HTTP_TIMEOUT_MS = Number(process.env.AGENT_HTTP_TIMEOUT_MS ?? 600_000);
const agentService = process.env.AGENT_MODEL
  ? new DiagramAgentService({
      repoRoot: LINKED_WORKSPACE_REPO_ROOT,
      modelId: process.env.AGENT_MODEL,
      timeoutMs: AGENT_HTTP_TIMEOUT_MS,
    })
  : null;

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
  const origin = process.env.COLLAB_AGENT_CORS_ORIGIN ?? '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, Cookie, X-Principal-Id, X-Principal-Role, X-Principal-Type',
    'Access-Control-Max-Age': '86400',
  };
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

let persistence: { provider: unknown } | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { LeveldbPersistence } = require('y-leveldb') as {
    LeveldbPersistence: new (dir: string) => unknown;
  };
  persistence = { provider: new LeveldbPersistence(PERSISTENCE_DIR) };
  console.log(`[workspace] LevelDB persistence at ${PERSISTENCE_DIR}`);
} catch {
  console.warn('[workspace] y-leveldb unavailable — running without LevelDB persistence');
}

/** Room name from `/ws/<room>` or legacy `/<room>`. */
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
  principal: ReturnType<typeof verifyPrincipal>,
  room: string,
): Promise<{
  canJoin: boolean;
  canWrite: boolean;
  mode: 'readwrite' | 'readonly';
}> {
  const canJoin = await policyAllow({
    action: 'join',
    principal,
    resource: { room },
  });
  const canWrite = canJoin
    ? await policyAllow({
        action: 'write',
        principal,
        resource: { layer: 'toBe', operation: 'session' },
      })
    : false;
  return {
    canJoin,
    canWrite,
    mode: canWrite ? 'readwrite' : 'readonly',
  };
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
  principal: ReturnType<typeof verifyPrincipal>,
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
      const spec = diagramSpecFromYDoc(canonicalDoc);
      const redacted = await redactSpecByPolicy(spec, baseInput);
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
      res.writeHead(200, { 'Content-Type': type, ...STATIC_CACHE_HEADERS });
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
    res.writeHead(403);
    res.end('Forbidden');
    return true;
  }
  if (path.extname(full).toLowerCase() === '.html' && existsSync(full)) {
    const raw = await readFile(full, 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...STATIC_CACHE_HEADERS });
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
      opaEnabled: isOpaPolicyEnabled(),
      agentEnabled: Boolean(agentService),
      agentModel: process.env.AGENT_MODEL ?? null,
    });
    return true;
  }

  if (url.pathname === '/api/models' && req.method === 'GET') {
    json(res, 200, { models: await listModels(workspace.archjsonDir) });
    return true;
  }

  const modelMatch = url.pathname.match(/^\/api\/models\/([^/]+)(?:\/(save)?)?$/);
  if (modelMatch) {
    const modelId = decodeURIComponent(modelMatch[1]!);
    const action = modelMatch[2];

    if (req.method === 'GET' && !action) {
      const project = await readModel(workspace.archjsonDir, modelId);
      if (!project) {
        json(res, 404, { error: 'Model not found' });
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
        json(res, 413, { error: 'Body too large' });
        return true;
      }
      try {
        const project = loadArchProject(raw);
        await writeModel(workspace.archjsonDir, modelId, project);
        json(res, 200, { ok: true, id: modelId });
      } catch (e) {
        json(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
      return true;
    }

    if (req.method === 'POST' && action === 'save') {
      let bodyRaw = '';
      try {
        bodyRaw = await readHttpBody(req, MAX_AGENT_HTTP_BODY);
      } catch {
        json(res, 413, { error: 'Body too large' });
        return true;
      }
      try {
        if (bodyRaw.trim()) {
          const body = JSON.parse(bodyRaw) as { project?: unknown };
          if (body.project !== undefined) {
            const project = parseArchProjectValue(body.project);
            await writeModel(workspace.archjsonDir, modelId, project);
            json(res, 200, { ok: true, id: modelId, project });
            return true;
          }
        }
        const ydoc = docs.get(modelId) as YDoc | undefined;
        if (!ydoc) {
          json(res, 404, { error: 'Room not loaded in memory; open the diagram first' });
          return true;
        }
        await saveRoomToDisk(ydoc, workspace.archjsonDir, modelId);
        json(res, 200, { ok: true, id: modelId, project: archProjectFromYDoc(ydoc) });
      } catch (e) {
        json(res, 500, { error: e instanceof Error ? e.message : String(e) });
      }
      return true;
    }
  }

  if (url.pathname === '/api/pages' && req.method === 'GET') {
    json(res, 200, { pages: await listPages(workspace.pagesDir) });
    return true;
  }

  const pageMatch = url.pathname.match(/^\/api\/pages\/(.+)$/);
  if (pageMatch) {
    const slug = decodeURIComponent(pageMatch[1]!);
    if (req.method === 'GET') {
      const page = await readPage(workspace.pagesDir, slug);
      if (!page) {
        json(res, 404, { error: 'Page not found' });
        return true;
      }
      json(res, 200, {
        ...page,
        html: renderPagePreviewHtml(page.markdown),
      });
      return true;
    }
    if (req.method === 'PUT') {
      let raw: string;
      try {
        raw = await readHttpBody(req, MAX_AGENT_HTTP_BODY);
      } catch {
        json(res, 413, { error: 'Body too large' });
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
        json(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
      return true;
    }
    if (req.method === 'DELETE') {
      try {
        const ok = await deletePage(workspace.pagesDir, slug);
        json(res, ok ? 200 : 404, ok ? { ok: true } : { error: 'Page not found' });
      } catch (e) {
        json(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
      return true;
    }
  }

  return false;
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
        json(res, 405, { error: 'Method not allowed' });
        return;
      }
      let raw: string;
      try {
        raw = await readHttpBody(req, MAX_AGENT_HTTP_BODY);
      } catch {
        json(res, 413, { error: 'Body too large' });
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
        json(res, 400, { error: 'Invalid JSON' });
        return;
      }
      if (!body.prompt || typeof body.prompt !== 'string') {
        json(res, 400, { error: 'Missing prompt' });
        return;
      }
      const room = body.room?.trim() || 'arch-diagram-default';
      const sessionId = [room, body.sessionId?.trim()].filter(Boolean).join(':') || room;
      const principal = verifyPrincipal(req);
      const access = await sessionAccess(principal, room);
      if (!access.canWrite) {
        json(res, 403, { error: 'Forbidden' });
        return;
      }
      if (!agentService) {
        json(res, 503, { error: 'AGENT_MODEL is not set on the workspace server' });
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
        json(res, isValidation ? 400 : 500, { error: msg });
      }
      return;
    }

    const snapshotRoom = snapshotRoomFromPath(url.pathname);
    const whoAmIRoom = whoAmIRoomFromPath(url.pathname);

    if (whoAmIRoom) {
      const principal = verifyPrincipal(req);
      const access = await sessionAccess(principal, whoAmIRoom);
      json(res, 200, {
        principal,
        session: {
          room: whoAmIRoom,
          canJoin: access.canJoin,
          canWrite: access.canWrite,
          mode: access.mode,
        },
      });
      return;
    }

    if (snapshotRoom) {
      const principal = verifyPrincipal(req);
      const access = await sessionAccess(principal, snapshotRoom);
      if (!access.canJoin) {
        json(res, 403, { error: 'Forbidden' });
        return;
      }

      const ydoc = docs.get(snapshotRoom);
      const spec = ydoc
        ? diagramSpecFromYDoc(ydoc as Parameters<typeof diagramSpecFromYDoc>[0])
        : { nodes: [], edges: [] };
      const redacted = await redactSpecByPolicy(spec, {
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

    if (await serveStatic(url.pathname, res)) return;

    if (url.pathname === '/' || !url.pathname.includes('.')) {
      // SPA fallback
      if (await serveStatic('/index.html', res)) return;
    }

    json(res, 404, { error: 'Not found' });
  })().catch((err) => {
    console.error('[workspace] request failed', err);
    json(res, 500, { error: 'Internal server error' });
  });
});

const wss = new WebSocketServer({ server });

wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
  void (async () => {
    const docName = roomFromRequest(req);
    const principal = verifyPrincipal(req);
    const access = await sessionAccess(principal, docName);
    if (!access.canJoin) {
      ws.close(4403, 'Forbidden');
      return;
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
      const onUpdate = (): void => {
        scheduleAutosave(docName, ydoc);
      };
      ydoc.on('update', onUpdate);
      ws.on('close', () => {
        ydoc.off('update', onUpdate);
      });
    } else {
      await setupReadonlyWSConnection(ws, req, docName, principal);
    }

    ws.on('close', () => console.log(`[workspace] client disconnected — room: ${docName}`));
  })().catch((err) => {
    console.error('[workspace] ws auth failed', err);
    ws.close(1011, 'Internal server error');
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[workspace] ${workspace.name}`);
  console.log(`[workspace] models: ${workspace.archjsonDir}`);
  console.log(`[workspace] pages:  ${workspace.pagesDir}`);
  console.log(`[workspace] OPA: ${isOpaPolicyEnabled() ? 'enabled' : 'disabled (allow all)'}`);
  console.log(`[workspace] open http://127.0.0.1:${PORT}/`);
});

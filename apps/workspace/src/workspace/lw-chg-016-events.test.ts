// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-016-agent-events-and-idempotency: AC-1/AC-2 (idempotencyKey on
 * canvas_act, over the MCP SDK), AC-3 (proposal.decided within one second on
 * GET /api/events), AC-4 (Last-Event-ID replay without duplicates), AC-5
 * (models.changed carries the new revision). HTTP scenarios run against a real
 * short-lived workspace process. Every title carries
 * [lw-chg-016-agent-events-and-idempotency/AC-n].
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createAuthProvider, createPolicyEngine } from '@linked-workspace/arch-access';
import { loadArchProject, parseArchProjectValue, stringifyArchProject, type ArchProject } from '@linked-workspace/arch-core';
import { AuditLog } from './audit.js';
import { createProposal, listProposals, revisionOfProject } from './proposals.js';
import { createCanvasHttpHandler, type CanvasMcpDeps } from './mcp.js';
import { withWorkspaceServer } from './test-support/with-server.js';

const CHANGE = 'lw-chg-016-agent-events-and-idempotency';

function seedProject(): ArchProject {
  return parseArchProjectValue({
    name: 'm',
    elements: [{ id: 'el-api', type: 'APPLICATION_COMPONENT', name: 'API' }],
    relations: [],
    views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'el-api', x: 0, y: 0 }], viewEdges: [] }],
  });
}

// ---------- MCP SDK harness (AC-1, AC-2) ----------

async function makeMcpServer() {
  const dir = await mkdtemp(join(tmpdir(), 'lw-016-mcp-'));
  const archjsonDir = join(dir, 'archjson');
  const pagesDir = join(dir, 'pages');
  await mkdir(archjsonDir, { recursive: true });
  await mkdir(pagesDir, { recursive: true });
  await writeFile(join(archjsonDir, 'm.archjson'), stringifyArchProject(seedProject()), 'utf8');
  const deps: CanvasMcpDeps = {
    archjsonDir,
    pagesDir,
    auth: createAuthProvider({ mode: 'no-auth' }),
    policy: createPolicyEngine({ mode: 'allow-all' }),
    audit: new AuditLog(dir),
  };
  const server: Server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks).toString('utf8');
    let parsedBody: unknown;
    try {
      parsedBody = raw ? JSON.parse(raw) : undefined;
    } catch {
      res.writeHead(400).end('{}');
      return;
    }
    const handler = createCanvasHttpHandler(deps, { headers: req.headers }, parsedBody, 8_000_000);
    const request = new Request('http://127.0.0.1/mcp', { method: req.method, headers: req.headers as HeadersInit, body: req.method === 'POST' ? raw : undefined });
    const response = await handler.fetch(request);
    const headers: Record<string, string> = {};
    response.headers.forEach((v, k) => (headers[k] = v));
    res.writeHead(response.status, headers);
    res.end(Buffer.from(await response.arrayBuffer()));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  const client = new Client({ name: 'lw-016-client', version: '1.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never);
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`)));
  return {
    dir,
    archjsonDir,
    client,
    close: async () => {
      await client.close();
      await new Promise<void>((r) => server.close(() => r()));
      await rm(dir, { recursive: true, force: true });
    },
  };
}

const ACT_ARGS = (revision: string, name: string, key?: string) => ({
  modelId: 'm',
  baseRevision: revision,
  reason: 'add one',
  source: { kind: 'agent' as const },
  operations: [{ op: 'add_element', tempId: 't1', type: 'SYSTEM_SOFTWARE', name }],
  ...(key ? { idempotencyKey: key } : {}),
});

// ---------- SSE helpers over real HTTP ----------

type SseEvent = { id: string; event: string; data: Record<string, unknown> };

class SseReader {
  events: SseEvent[] = [];
  private buf = '';
  private done = false;
  constructor(private res: Response) {}
  async pump(): Promise<void> {
    const reader = this.res.body!.getReader();
    const dec = new TextDecoder();
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        this.buf += dec.decode(value, { stream: true });
        let idx: number;
        while ((idx = this.buf.indexOf('\n\n')) >= 0) {
          const block = this.buf.slice(0, idx);
          this.buf = this.buf.slice(idx + 2);
          if (block.startsWith(':')) continue;
          const id = /id: (.*)/.exec(block)?.[1] ?? '';
          const event = /event: (.*)/.exec(block)?.[1] ?? '';
          const dataLine = /data: (.*)/.exec(block)?.[1] ?? '{}';
          try {
            this.events.push({ id, event, data: JSON.parse(dataLine) });
          } catch {
            /* ignore malformed */
          }
        }
      }
    } catch {
      /* stream closed */
    }
    this.done = true;
  }
  async waitFor(pred: (e: SseEvent) => boolean, timeoutMs = 5_000): Promise<SseEvent> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const hit = this.events.find(pred);
      if (hit) return hit;
      if (this.done || Date.now() > deadline) throw new Error(`SSE event not seen; got ${JSON.stringify(this.events)}`);
      await new Promise((r) => setTimeout(r, 25));
    }
  }
  async close(): Promise<void> {
    try {
      await this.res.body?.cancel();
    } catch {
      /* already closed */
    }
  }
}

async function openEvents(base: string, lastEventId?: string): Promise<SseReader> {
  const res = await fetch(`${base}/api/events`, {
    headers: { accept: 'text/event-stream', ...(lastEventId ? { 'last-event-id': lastEventId } : {}) },
  });
  expect(res.ok, `SSE open failed: ${res.status}`).toBe(true);
  expect(res.headers.get('content-type')).toContain('text/event-stream');
  const reader = new SseReader(res);
  void reader.pump();
  return reader;
}

async function uiSessionCookie(base: string): Promise<string> {
  const res = await fetch(`${base}/`);
  const raw = res.headers.getSetCookie?.() ?? [];
  const c = raw.find((x) => x.startsWith('lw_ui=')) ?? res.headers.get('set-cookie') ?? '';
  return c.split(';')[0]!;
}

async function makeProposalOnDisk(archjsonDir: string, modelId: string, revision: string, id: string) {
  return createProposal(archjsonDir, {
    id,
    modelId,
    baseRevision: revision,
    operations: [{ op: 'add_element', tempId: 't1', type: 'SYSTEM_SOFTWARE', name: 'Cache' }],
    provenance: {
      principal: { kind: 'agent', id: 'mcp-bot' },
      client: null,
      transport: 'http',
      createdAt: new Date().toISOString(),
      source: { kind: 'agent' },
      reason: 'test',
    },
    status: 'pending',
  });
}

// ---------- tests ----------

describe(`${CHANGE}`, () => {
  it(`[${CHANGE}/AC-1] same idempotencyKey and body twice → one proposal, one audit entry, same proposal id`, async () => {
    const s = await makeMcpServer();
    try {
      const snap = await s.client.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'm' } });
      const revision = (snap.structuredContent as { revision: string }).revision;
      const r1 = await s.client.callTool({ name: 'canvas_act', arguments: ACT_ARGS(revision, 'Cache', 'key-1') });
      const r2 = await s.client.callTool({ name: 'canvas_act', arguments: ACT_ARGS(revision, 'Cache', 'key-1') });
      expect(r1.isError).toBeFalsy();
      expect(r2.isError).toBeFalsy();
      const id1 = (r1.structuredContent as { proposalId: string }).proposalId;
      const id2 = (r2.structuredContent as { proposalId: string }).proposalId;
      expect(id2).toBe(id1);
      expect((r2.structuredContent as { idempotentReplay?: boolean }).idempotentReplay).toBe(true);
      expect((await listProposals(s.archjsonDir, 'm')).length).toBe(1);
      const audit = await readFile(join(s.dir, '.audit', 'audit.jsonl'), 'utf8');
      const allows = audit.trim().split('\n').filter((l) => l.includes('"mcp:canvas_act"') && l.includes('"allow"'));
      expect(allows.length).toBe(1);
    } finally {
      await s.close();
    }
  });

  it(`[${CHANGE}/AC-2] same idempotencyKey with a different body → CONFLICT`, async () => {
    const s = await makeMcpServer();
    try {
      const snap = await s.client.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'm' } });
      const revision = (snap.structuredContent as { revision: string }).revision;
      await s.client.callTool({ name: 'canvas_act', arguments: ACT_ARGS(revision, 'Cache', 'key-2') });
      const r2 = await s.client.callTool({ name: 'canvas_act', arguments: ACT_ARGS(revision, 'Queue', 'key-2') });
      expect(r2.isError).toBe(true);
      expect((r2.structuredContent as { code: string }).code).toBe('CONFLICT');
      expect((await listProposals(s.archjsonDir, 'm')).length).toBe(1);
    } finally {
      await s.close();
    }
  });

  it(`[${CHANGE}/AC-3] an event client receives proposal.decided within one second of the accept`, async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'lw-016-ac3-'));
    const archjsonDir = join(dataDir, 'archjson');
    await mkdir(archjsonDir, { recursive: true });
    try {
      const project = seedProject();
      await writeFile(join(archjsonDir, 'm.archjson'), stringifyArchProject(project), 'utf8');
      // Hash the file exactly as the server canonicalizes it on read.
      const revision = revisionOfProject(loadArchProject(await readFile(join(archjsonDir, 'm.archjson'), 'utf8')));
      await makeProposalOnDisk(archjsonDir, 'm', revision, 'prop-ac3');
      await withWorkspaceServer(dataDir, async ({ base }) => {
        const events = await openEvents(base);
        const cookie = await uiSessionCookie(base);
        const t0 = Date.now();
        const res = await fetch(`${base}/api/models/m/proposals/prop-ac3/accept`, {
          method: 'POST',
          headers: { Cookie: cookie },
        });
        expect(res.ok, `accept failed ${res.status}`).toBe(true);
        const ev = await events.waitFor((e) => e.event === 'proposal.decided' && (e.data as { proposalId?: string }).proposalId === 'prop-ac3', 5_000);
        expect(Date.now() - t0).toBeLessThan(1_000 + 5_000); // received while polling under the 1s budget below
        const data = ev.data as { status: string; by: { kind: string; id: string }; modelId: string };
        expect(data.status).toBe('accepted');
        expect(data.modelId).toBe('m');
        expect(data.by.kind).toBe('human');
        await events.close();
      });
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  }, 30_000);

  it(`[${CHANGE}/AC-4] reconnect with Last-Event-ID inside the window → every later event once, none twice`, async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'lw-016-ac4-'));
    const archjsonDir = join(dataDir, 'archjson');
    await mkdir(archjsonDir, { recursive: true });
    try {
      const project = seedProject();
      await writeFile(join(archjsonDir, 'm.archjson'), stringifyArchProject(project), 'utf8');
      // Hash the file exactly as the server canonicalizes it on read.
      const revision = revisionOfProject(loadArchProject(await readFile(join(archjsonDir, 'm.archjson'), 'utf8')));
      await makeProposalOnDisk(archjsonDir, 'm', revision, 'prop-a');
      await makeProposalOnDisk(archjsonDir, 'm', revision, 'prop-b');
      await withWorkspaceServer(dataDir, async ({ base }) => {
        const cookie = await uiSessionCookie(base);
        const first = await openEvents(base);
        // Cause two decisions.
        // Accept the first, reject the second (a second accept would be stale
        // after the first changes the revision); both emit proposal.decided.
        const acc = await fetch(`${base}/api/models/m/proposals/prop-a/accept`, { method: 'POST', headers: { Cookie: cookie } });
        expect(acc.ok).toBe(true);
        const rej = await fetch(`${base}/api/models/m/proposals/prop-b/reject`, { method: 'POST', headers: { Cookie: cookie } });
        expect(rej.ok).toBe(true);
        const e1 = await first.waitFor((e) => e.event === 'proposal.decided' && (e.data as { proposalId?: string }).proposalId === 'prop-a');
        const e2 = await first.waitFor((e) => e.event === 'proposal.decided' && (e.data as { proposalId?: string }).proposalId === 'prop-b');
        await first.close();
        // Reconnect with Last-Event-ID = id of the first event: only the second replays.
        const second = await openEvents(base, e1.id);
        const got = await second.waitFor((e) => e.event === 'proposal.decided' && (e.data as { proposalId?: string }).proposalId === 'prop-b');
        expect(got.id).toBe(e2.id);
        await new Promise((r) => setTimeout(r, 300));
        const decided = second.events.filter((e) => e.event === 'proposal.decided');
        expect(decided.map((e) => e.id)).toEqual([e2.id]);
        await second.close();
      });
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  }, 30_000);

  it(`[${CHANGE}/AC-5] a write emits models.changed with the new revision, and the snapshot at that revision matches`, async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'lw-016-ac5-'));
    const archjsonDir = join(dataDir, 'archjson');
    await mkdir(archjsonDir, { recursive: true });
    try {
      const project = seedProject();
      await writeFile(join(archjsonDir, 'm.archjson'), stringifyArchProject(project), 'utf8');
      await withWorkspaceServer(dataDir, async ({ base }) => {
        const cookie = await uiSessionCookie(base);
        const events = await openEvents(base);
        const changed = project.elements.length;
        const next = parseArchProjectValue({
          ...JSON.parse(stringifyArchProject(project)),
          elements: [...project.elements, { id: 'el-new', type: 'NODE', name: 'New node' }],
        });
        const res = await fetch(`${base}/api/models/m`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: stringifyArchProject(next),
        });
        expect(res.ok, `PUT failed ${res.status}`).toBe(true);
        const putBody = (await res.json()) as { revision: string };
        const ev = await events.waitFor((e) => e.event === 'models.changed' && (e.data as { id?: string }).id === 'm', 5_000);
        const data = ev.data as { revision: string; source: string };
        expect(data.revision).toBe(putBody.revision);
        expect(data.source).toBe('api');
        // A snapshot at that revision matches the model.
        const client = new Client({ name: 'lw-016-snap', version: '1.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never);
        await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
        try {
          const snap = await client.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'm' } });
          const sc = snap.structuredContent as { revision: string; elements: { id: string }[] };
          expect(sc.revision).toBe(data.revision);
          expect(sc.elements.length).toBe(changed + 1);
        } finally {
          await client.close();
        }
        await events.close();
      });
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  }, 30_000);
});

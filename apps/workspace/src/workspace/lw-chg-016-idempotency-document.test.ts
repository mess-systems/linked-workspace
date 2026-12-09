// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-016 post-merge integration: idempotencyKey on model_create and
 * canvas_import (016 originally scoped it to canvas_act). AC-1 same key + same
 * body replays the stored proposal; AC-2 same key + different body conflicts.
 * Every title carries [lw-chg-016-agent-events-and-idempotency/AC-n].
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createAuthProvider, createPolicyEngine } from '@linked-workspace/arch-access';
import { parseArchProjectValue, stringifyArchProject, type ArchProject } from '@linked-workspace/arch-core';
import { AuditLog } from './audit.js';
import { listProposals, revisionOfProject } from './proposals.js';
import { listModelCreateProposals } from './proposals.js';
import { createCanvasHttpHandler, type CanvasMcpDeps } from './mcp.js';

const CHANGE = 'lw-chg-016-agent-events-and-idempotency';

function seedProject(): ArchProject {
  return parseArchProjectValue({
    name: 'm',
    elements: [{ id: 'el-api', type: 'APPLICATION_COMPONENT', name: 'API' }],
    relations: [],
    views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'el-api', x: 0, y: 0 }], viewEdges: [] }],
  });
}

async function makeMcpServer() {
  const dir = await mkdtemp(join(tmpdir(), 'lw-016-idem-doc-'));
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
  const client = new Client({ name: 'lw-016-idem-client', version: '1.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never);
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

const CREATE_ARGS = (name: string, key?: string) => ({
  name,
  archjson: stringifyArchProject(seedProject()),
  reason: 'new model',
  source: { kind: 'agent' as const },
  ...(key ? { idempotencyKey: key } : {}),
});

const IMPORT_ARGS = (revision: string, extra: string, key?: string) => {
  const doc = seedProject();
  doc.elements.push({ id: 'el-extra', type: 'SYSTEM_SOFTWARE', name: extra });
  return {
    modelId: 'm',
    baseRevision: revision,
    archjson: stringifyArchProject(doc),
    reason: 'import whole',
    source: { kind: 'agent' as const },
    ...(key ? { idempotencyKey: key } : {}),
  };
};

describe('lw-chg-016 idempotency on document proposals', () => {
  it(`[${CHANGE}/AC-1] model_create with the same key and body replays one proposal`, async () => {
    const h = await makeMcpServer();
    try {
      const first = await h.client.callTool({ name: 'model_create', arguments: CREATE_ARGS('One', 'k-create-1') });
      const second = await h.client.callTool({ name: 'model_create', arguments: CREATE_ARGS('One', 'k-create-1') });
      const a = first.structuredContent as { proposalId: string };
      const b = second.structuredContent as { proposalId: string; idempotentReplay?: boolean };
      expect(b.proposalId).toBe(a.proposalId);
      expect(b.idempotentReplay).toBe(true);
      expect(await listModelCreateProposals(h.archjsonDir)).toHaveLength(1);
    } finally {
      await h.close();
    }
  });

  it(`[${CHANGE}/AC-2] model_create with the same key and a different body conflicts`, async () => {
    const h = await makeMcpServer();
    try {
      await h.client.callTool({ name: 'model_create', arguments: CREATE_ARGS('One', 'k-create-2') });
      const second = await h.client.callTool({ name: 'model_create', arguments: CREATE_ARGS('Two', 'k-create-2') });
      expect(second.isError).toBe(true);
      expect((second.structuredContent as { code: string }).code).toBe('CONFLICT');
      expect(await listModelCreateProposals(h.archjsonDir)).toHaveLength(1);
    } finally {
      await h.close();
    }
  });

  it(`[${CHANGE}/AC-1] canvas_import with the same key and body replays one proposal`, async () => {
    const h = await makeMcpServer();
    try {
      const revision = revisionOfProject(seedProject());
      const first = await h.client.callTool({ name: 'canvas_import', arguments: IMPORT_ARGS(revision, 'X', 'k-import-1') });
      const second = await h.client.callTool({ name: 'canvas_import', arguments: IMPORT_ARGS(revision, 'X', 'k-import-1') });
      const a = first.structuredContent as { proposalId: string };
      const b = second.structuredContent as { proposalId: string; idempotentReplay?: boolean };
      expect(b.proposalId).toBe(a.proposalId);
      expect(b.idempotentReplay).toBe(true);
      expect(await listProposals(h.archjsonDir, 'm')).toHaveLength(1);
    } finally {
      await h.close();
    }
  });

  it(`[${CHANGE}/AC-2] canvas_import with the same key and a different body conflicts`, async () => {
    const h = await makeMcpServer();
    try {
      const revision = revisionOfProject(seedProject());
      await h.client.callTool({ name: 'canvas_import', arguments: IMPORT_ARGS(revision, 'X', 'k-import-2') });
      const second = await h.client.callTool({ name: 'canvas_import', arguments: IMPORT_ARGS(revision, 'Y', 'k-import-2') });
      expect(second.isError).toBe(true);
      expect((second.structuredContent as { code: string }).code).toBe('CONFLICT');
      expect(await listProposals(h.archjsonDir, 'm')).toHaveLength(1);
    } finally {
      await h.close();
    }
  });
});

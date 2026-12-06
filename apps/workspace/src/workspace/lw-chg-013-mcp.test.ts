// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-013 acceptance tests through the official MCP client (client.callTool).
 * Batch 1: AC-1 full snapshot. Later batches add AC-2..AC-6 here or nearby.
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/server/validators/ajv';
import { createAuthProvider, createPolicyEngine } from '@linked-workspace/arch-access';
import { parseArchProjectValue, stringifyArchProject, type ArchProject } from '@linked-workspace/arch-core';
import { AuditLog } from './audit.js';
import { createCanvasHttpHandler, type CanvasMcpDeps } from './mcp.js';

const CHANGE = 'lw-chg-013-mcp-lifecycle-and-full-snapshot';
const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../../../..');
const SNAPSHOT_SCHEMA = JSON.parse(
  await readFile(join(REPO_ROOT, 'schemas/mcp/canvas-snapshot.json'), 'utf8'),
) as Record<string, unknown>;

const ajvProvider = new AjvJsonSchemaValidator();
function validateAgainst(schema: Record<string, unknown>, value: unknown): string | null {
  const r = ajvProvider.getValidator(schema as never)(value) as { valid: boolean; errorMessage?: string };
  return r.valid ? null : r.errorMessage ?? 'invalid';
}

/** Fixture with relation labels, element tags/documentation, and view containers (AC-1). */
function makeFullSnapshotProject(): ArchProject {
  return parseArchProjectValue({
    name: 'full-snapshot',
    elements: [
      {
        id: 'api',
        type: 'APPLICATION_COMPONENT',
        name: 'API',
        description: 'Gateway',
        documentation: 'Handles inbound HTTP.',
        tags: ['edge', 'http'],
        properties: { protocol: 'https' },
      },
      {
        id: 'db',
        type: 'SYSTEM_SOFTWARE',
        name: 'DB',
        documentation: 'Primary store.',
        tags: ['data'],
      },
      { id: 'box', type: 'GROUPING', name: 'Zone' },
    ],
    relations: [
      {
        id: 'r1',
        type: 'SERVING',
        source: 'api',
        target: 'db',
        label: 'reads',
        properties: { flow: 'data' },
      },
    ],
    views: [
      {
        id: 'default',
        name: 'Default',
        description: 'Main view',
        style: 1,
        edgeRouting: 'orthogonal',
        containers: [{ id: 'zone', label: 'Zone', x: 0, y: 0, width: 500, height: 300 }],
        viewNodes: [
          { elementId: 'api', x: 40, y: 40, width: 160, height: 64 },
          { elementId: 'db', x: 280, y: 40, width: 160, height: 64 },
          { elementId: 'box', x: 0, y: 0, width: 500, height: 300 },
        ],
        viewEdges: [{ relationId: 'r1' }],
      },
    ],
  });
}

async function startHttpServer(deps: CanvasMcpDeps): Promise<{ close: () => Promise<void>; port: number }> {
  const server: Server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (url.pathname !== '/mcp') {
      res.writeHead(404);
      res.end();
      return;
    }
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks).toString('utf8');
    const handler = createCanvasHttpHandler(deps, { headers: req.headers }, raw ? JSON.parse(raw) : undefined, 1_500_000);
    const request = new Request(`http://127.0.0.1${url.pathname}`, {
      method: req.method,
      headers: req.headers as HeadersInit,
      body: req.method === 'POST' ? raw : undefined,
    });
    const response = await handler.fetch(request);
    const headers: Record<string, string> = {};
    response.headers.forEach((v, k) => {
      headers[k] = v;
    });
    res.writeHead(response.status, headers);
    res.end(Buffer.from(await response.arrayBuffer()));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    port,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function withModel(body: string, fn: (client: Client) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'lw-013-'));
  const archjsonDir = join(dir, 'archjson');
  const pagesDir = join(dir, 'pages');
  await mkdir(archjsonDir, { recursive: true });
  await mkdir(pagesDir, { recursive: true });
  await writeFile(join(archjsonDir, 'fixture.archjson'), body, 'utf8');
  const deps: CanvasMcpDeps = {
    archjsonDir,
    pagesDir,
    auth: createAuthProvider({ mode: 'no-auth' }),
    policy: createPolicyEngine({ mode: 'allow-all' }),
    audit: new AuditLog(dir),
  };
  const http = await startHttpServer(deps);
  const client = new Client(
    { name: 'lw-test-client', version: '1.0.0' },
    { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never,
  );
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${http.port}/mcp`)));
  try {
    await fn(client);
  } finally {
    await client.close();
    await http.close();
    await rm(dir, { recursive: true, force: true });
  }
}

describe('lw-chg-013-mcp-lifecycle-and-full-snapshot', () => {
  it(`[${CHANGE}/AC-1] full snapshot returns labels, tags, documentation, containers and matches schema`, async () => {
    const project = makeFullSnapshotProject();
    await withModel(stringifyArchProject(project), async (client) => {
      const res = await client.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'fixture' } });
      expect(res.isError).toBeFalsy();
      const snap = res.structuredContent as {
        elements: { id: string; tags?: string[]; documentation?: string }[];
        relations: { id: string; label?: string; properties?: Record<string, string> }[];
        layout: { ref: string; container?: string }[];
        view: { containers?: { id: string }[] };
        catalog: unknown;
      };
      const api = snap.elements.find((e) => e.id === 'api');
      expect(api?.documentation).toBe('Handles inbound HTTP.');
      expect(api?.tags).toEqual(['edge', 'http']);
      const rel = snap.relations.find((r) => r.id === 'r1');
      expect(rel?.label).toBe('reads');
      expect(rel?.properties).toEqual({ flow: 'data' });
      expect(snap.view.containers?.some((c) => c.id === 'zone')).toBe(true);
      expect(snap.layout.find((l) => l.ref === 'api')?.container).toBe('zone');
      expect(snap.catalog).toBeTruthy();
      expect(validateAgainst(SNAPSHOT_SCHEMA, snap), JSON.stringify(snap, null, 2)).toBeNull();
    });
  });
});

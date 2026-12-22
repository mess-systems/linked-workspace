// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-011 acceptance tests that go through canvas_act with the official
 * MCP client (client.callTool), the same HTTP fixture as mcp-sdk.test.ts.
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
import { loadArchProject, parseArchProjectValue, stringifyArchProject, type ArchProject } from '@linked-workspace/arch-core';
import { AuditLog } from './audit.js';
import { validateLayout } from './layout-validation.js';
import { createCanvasHttpHandler, type CanvasMcpDeps } from './mcp.js';

const CHANGE = 'lw-chg-011-layout-validation-and-placement';
const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../../../..');
const ACT_OUTPUT_SCHEMA = JSON.parse(
  await readFile(join(REPO_ROOT, 'schemas/mcp/canvas-act-output.json'), 'utf8'),
) as Record<string, unknown>;

const ajvProvider = new AjvJsonSchemaValidator();
function validateAgainst(schema: Record<string, unknown>, value: unknown): string | null {
  const r = ajvProvider.getValidator(schema as never)(value) as { valid: boolean; errorMessage?: string };
  return r.valid ? null : r.errorMessage ?? 'invalid';
}

type Warning = { code: string; ref: string; message: string };
type ActOut = {
  proposalId: string;
  status: string;
  results: { ok: boolean; id?: string; warnings?: Warning[] }[];
  preview: {
    views: {
      containers?: { id: string; x: number; y: number; width: number; height: number }[];
      viewNodes: { elementId: string; x: number; y: number; width?: number; height?: number }[];
    }[];
  };
  warnings: Warning[];
};

function makeProject(): ArchProject {
  return parseArchProjectValue({
    name: 'test',
    elements: [
      { id: 'a', type: 'APPLICATION_COMPONENT', name: 'Alpha' },
      { id: 'b', type: 'APPLICATION_COMPONENT', name: 'Beta' },
      { id: 'c', type: 'APPLICATION_COMPONENT', name: 'Gamma' },
      { id: 'container1', type: 'GROUPING', name: 'Container' },
    ],
    relations: [],
    views: [{
      id: 'default',
      name: 'Default',
      containers: [{ id: 'container1', label: 'Container', x: 400, y: 0, width: 300, height: 200 }],
      viewNodes: [
        { elementId: 'a', x: 0, y: 0, width: 160, height: 64 },
        { elementId: 'b', x: 200, y: 0, width: 160, height: 64 },
        { elementId: 'c', x: 420, y: 20, width: 160, height: 64 },
      ],
      viewEdges: [],
    }],
  });
}

/** Small English fixture for AC-6: two peers overlap, one node clips its container. */
function makeMessyLayoutProject(): ArchProject {
  return parseArchProjectValue({
    name: 'messy-layout',
    elements: [
      { id: 'a', type: 'APPLICATION_COMPONENT', name: 'Alpha' },
      { id: 'b', type: 'APPLICATION_COMPONENT', name: 'Beta' },
      { id: 'c', type: 'APPLICATION_COMPONENT', name: 'Gamma' },
      { id: 'box', type: 'GROUPING', name: 'Box' },
    ],
    relations: [],
    views: [{
      id: 'default',
      name: 'Default',
      containers: [{ id: 'box', label: 'Box', x: 400, y: 0, width: 300, height: 200 }],
      viewNodes: [
        { elementId: 'a', x: 0, y: 0, width: 160, height: 64 },
        { elementId: 'b', x: 20, y: 20, width: 160, height: 64 },
        { elementId: 'c', x: 380, y: 50, width: 160, height: 64 },
      ],
      viewEdges: [],
    }],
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
  const dir = await mkdtemp(join(tmpdir(), 'lw-011-'));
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

async function act(client: Client, operations: Record<string, unknown>[]): Promise<{ raw: unknown; out: ActOut }> {
  const snap = await client.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'fixture' } });
  const revision = (snap.structuredContent as { revision: string }).revision;
  const res = await client.callTool({
    name: 'canvas_act',
    arguments: {
      modelId: 'fixture',
      baseRevision: revision,
      reason: 'layout check',
      source: { kind: 'agent' },
      operations,
      // lw-chg-033 P4/E3: includePreview defaults to false; these tests need the full preview.
      includePreview: true,
    },
  });
  expect(res.isError).toBeFalsy();
  return { raw: res.structuredContent, out: res.structuredContent as ActOut };
}

function nodeAt(out: ActOut, id: string) {
  return out.preview.views[0]!.viewNodes.find((n) => n.elementId === id)!;
}

function hits(
  a: { x: number; y: number; width?: number; height?: number },
  b: { x: number; y: number; width?: number; height?: number },
): boolean {
  const aw = a.width ?? 160;
  const ah = a.height ?? 64;
  const bw = b.width ?? 160;
  const bh = b.height ?? 64;
  return a.x < b.x + bw && a.x + aw > b.x && a.y < b.y + bh && a.y + ah > b.y;
}

describe(`${CHANGE} canvas_act`, () => {
  it(`[${CHANGE}/AC-5] canvas_act accepts auto_layout and place below and the preview shows the move`, async () => {
    await withModel(stringifyArchProject(makeProject()), async (client) => {
      const placed = await act(client, [{ op: 'place', ref: 'b', strategy: 'below', anchor: 'a' }]);
      expect(placed.out.proposalId).toMatch(/^prop-/);
      expect(placed.out.status).toBe('pending');
      const a = nodeAt(placed.out, 'a');
      const b = nodeAt(placed.out, 'b');
      expect(b.x).toBe(a.x);
      expect(b.y).toBe(a.y + (a.height ?? 64) + 40);

      const laid = await act(client, [{ op: 'auto_layout' }]);
      expect(laid.out.proposalId).toMatch(/^prop-/);
      expect(laid.out.status).toBe('pending');
      expect(nodeAt(laid.out, 'a')).toBeDefined();
      expect(nodeAt(laid.out, 'b')).toBeDefined();
    });
  });

  it(`[${CHANGE}/AC-2] a short node still creates a proposal and reports TITLE_CLIPPED`, async () => {
    await withModel(stringifyArchProject(makeProject()), async (client) => {
      const { raw, out } = await act(client, [{ op: 'place', ref: 'a', x: 0, y: 0, h: 40 }]);
      expect(out.proposalId).toMatch(/^prop-/);
      expect(out.status).toBe('pending');
      const clipped = out.warnings.filter((w) => w.code === 'TITLE_CLIPPED');
      expect(clipped.length).toBeGreaterThan(0);
      expect(clipped.some((w) => w.ref === 'a' && w.message.includes('Alpha'))).toBe(true);
      expect(validateAgainst(ACT_OUTPUT_SCHEMA, raw)).toBeNull();
    });
  });

  it(`[${CHANGE}/AC-3] overlap and a node outside its container name the nodes`, async () => {
    await withModel(stringifyArchProject(makeProject()), async (client) => {
      const { out } = await act(client, [
        { op: 'place', ref: 'b', x: 10, y: 10 },
        { op: 'place', ref: 'c', x: 600, y: 150 },
      ]);
      const overlap = out.warnings.find((w) => w.code === 'NODE_OVERLAP');
      const outside = out.warnings.find((w) => w.code === 'OUTSIDE_CONTAINER');
      expect(overlap).toBeDefined();
      expect(overlap!.message).toContain('Alpha');
      expect(overlap!.message).toContain('Beta');
      expect(outside).toBeDefined();
      expect(outside!.message).toContain('Gamma');
      expect(outside!.message).toContain('Container');
    });
  });

  it(`[${CHANGE}/AC-5] place below an occupied slot does not overlap another node`, async () => {
    const project = makeProject();
    const view = project.views[0]!;
    view.viewNodes.find((n) => n.elementId === 'b')!.x = 0;
    view.viewNodes.find((n) => n.elementId === 'b')!.y = 104;
    await withModel(stringifyArchProject(project), async (client) => {
      const { out } = await act(client, [{ op: 'place', ref: 'c', strategy: 'below', anchor: 'a', gap: 40 }]);
      const a = nodeAt(out, 'a');
      const b = nodeAt(out, 'b');
      const c = nodeAt(out, 'c');
      expect(hits(c, a)).toBe(false);
      expect(hits(c, b)).toBe(false);
      expect(c.y).toBeGreaterThan(b.y);
    });
  });

  it('a warning is attached once across results, and the full list stays at the top level', async () => {
    await withModel(stringifyArchProject(makeProject()), async (client) => {
      const { out } = await act(client, [
        { op: 'place', ref: 'a', x: 0, y: 0 },
        { op: 'place', ref: 'b', x: 10, y: 10 },
      ]);
      const inResults = out.results.flatMap((r) => r.warnings ?? []).filter((w) => w.code === 'NODE_OVERLAP');
      expect(inResults).toHaveLength(1);
      expect(out.warnings.filter((w) => w.code === 'NODE_OVERLAP').length).toBeGreaterThan(0);
      const rowsWithOverlap = out.results.filter((r) => (r.warnings ?? []).some((w) => w.code === 'NODE_OVERLAP'));
      expect(rowsWithOverlap).toHaveLength(1);
    });
  });

  it(`[${CHANGE}/AC-4] place inside a 100 by 60 container keeps the node inside`, async () => {
    const project = makeProject();
    const container = project.views[0]!.containers!.find((c) => c.id === 'container1')!;
    container.width = 100;
    container.height = 60;
    await withModel(stringifyArchProject(project), async (client) => {
      const { out } = await act(client, [{ op: 'place', ref: 'c', strategy: 'inside', anchor: 'container1' }]);
      const c = nodeAt(out, 'c');
      const host = out.preview.views[0]!.containers!.find((ct) => ct.id === 'container1')!;
      expect(c.x).toBeGreaterThanOrEqual(host.x);
      expect(c.y).toBeGreaterThanOrEqual(host.y);
      expect(c.x + (c.width ?? 160)).toBeLessThanOrEqual(host.x + host.width);
      expect(c.y + (c.height ?? 64)).toBeLessThanOrEqual(host.y + host.height);
    });
  });

  it(`[${CHANGE}/AC-4] a second node placed inside overlaps no other node`, async () => {
    const project = makeProject();
    const container = project.views[0]!.containers!.find((c) => c.id === 'container1')!;
    container.x = 0;
    container.y = 0;
    container.width = 100;
    container.height = 60;
    await withModel(stringifyArchProject(project), async (client) => {
      const { out } = await act(client, [
        { op: 'place', ref: 'a', strategy: 'inside', anchor: 'container1' },
        { op: 'place', ref: 'b', strategy: 'inside', anchor: 'container1' },
      ]);
      const a = nodeAt(out, 'a');
      const b = nodeAt(out, 'b');
      expect(hits(a, b)).toBe(false);
    });
  });

  it('unchanged cloud template place returns no NODE_OVERLAP and no OUTSIDE_CONTAINER', async () => {
    const raw = await readFile(join(REPO_ROOT, 'apps/workspace/templates/cloud-web-service/en.archjson'), 'utf8');
    const project = loadArchProject(raw);
    const region = project.views[0]!.viewNodes.find((n) => n.elementId === 'region')!;
    await withModel(raw, async (client) => {
      const { out } = await act(client, [{ op: 'place', ref: 'region', x: region.x, y: region.y }]);
      expect(out.warnings.filter((w) => w.code === 'NODE_OVERLAP')).toEqual([]);
      expect(out.warnings.filter((w) => w.code === 'OUTSIDE_CONTAINER')).toEqual([]);
    });
  });

  it(`[${CHANGE}/AC-6] auto_layout of the cloud template fixture view stays clean`, async () => {
    const raw = await readFile(join(REPO_ROOT, 'apps/workspace/templates/cloud-web-service/en.archjson'), 'utf8');
    await withModel(raw, async (client) => {
      const { out } = await act(client, [{ op: 'auto_layout' }]);
      expect(out.status).toBe('pending');
      expect(out.warnings.filter((w) => w.code === 'NODE_OVERLAP')).toEqual([]);
      expect(out.warnings.filter((w) => w.code === 'OUTSIDE_CONTAINER')).toEqual([]);
    });
  });

  it(`[${CHANGE}/AC-6] auto_layout clears overlap and outside-container on a messy view`, async () => {
    const messy = makeMessyLayoutProject();
    const before = validateLayout(messy, undefined);
    expect(before.filter((w) => w.code === 'NODE_OVERLAP').length).toBeGreaterThan(0);
    expect(before.filter((w) => w.code === 'OUTSIDE_CONTAINER').length).toBeGreaterThan(0);
    const beforePos = Object.fromEntries(
      messy.views[0]!.viewNodes.map((n) => [n.elementId, { x: n.x, y: n.y }]),
    );
    await withModel(stringifyArchProject(messy), async (client) => {
      const { out } = await act(client, [{ op: 'auto_layout' }]);
      expect(out.status).toBe('pending');
      expect(out.warnings.filter((w) => w.code === 'NODE_OVERLAP')).toEqual([]);
      expect(out.warnings.filter((w) => w.code === 'OUTSIDE_CONTAINER')).toEqual([]);
      const moved = ['a', 'b', 'c'].filter((id) => {
        const n = nodeAt(out, id);
        const prev = beforePos[id]!;
        return n.x !== prev.x || n.y !== prev.y;
      });
      expect(moved.length).toBeGreaterThan(0);
    });
  });
});

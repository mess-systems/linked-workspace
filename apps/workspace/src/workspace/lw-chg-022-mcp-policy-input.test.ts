// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-022-opa-graph-policy-as-data over MCP: canvas_act sends the current
 * model, the proposed operations and the catalog as policy input data plus the
 * model revision (AC-1/AC-4), and a denial surfaces the reason code in the
 * tool error and the audit record (AC-2). Every test title carries
 * [lw-chg-022-opa-graph-policy-as-data/AC-n].
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createAuthProvider, type PolicyEngine, type PolicyInput } from '@linked-workspace/arch-access';
import { parseArchProjectValue, stringifyArchProject } from '@linked-workspace/arch-core';
import { AuditLog } from './audit.js';
import { createCanvasHttpHandler, type CanvasMcpDeps } from './mcp.js';

const CHANGE = 'lw-chg-022-opa-graph-policy-as-data';
const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../../../..');
const TEMPLATES_DIR = join(REPO_ROOT, 'apps/workspace/templates');
const FONTS_DIR = join(REPO_ROOT, 'apps/workspace/public/fonts');

function seedModel() {
  return parseArchProjectValue({
    name: 'Fixture',
    elements: [{ id: 'el-api', type: 'APPLICATION_COMPONENT', name: 'API' }],
    relations: [],
    views: [{ id: 'default', name: 'Default', viewNodes: [{ elementId: 'el-api', x: 0, y: 0 }], viewEdges: [] }],
  });
}

type Seen = { input: PolicyInput };

async function makeServer(policy: PolicyEngine, seen: Seen[]) {
  const dir = await mkdtemp(join(tmpdir(), 'lw-022-mcp-'));
  const archjsonDir = join(dir, 'archjson');
  const pagesDir = join(dir, 'pages');
  await mkdir(archjsonDir, { recursive: true });
  await mkdir(pagesDir, { recursive: true });
  await writeFile(join(archjsonDir, 'fixture.archjson'), stringifyArchProject(seedModel()), 'utf8');
  const deps: CanvasMcpDeps = {
    archjsonDir,
    pagesDir,
    auth: createAuthProvider({ mode: 'no-auth' }),
    policy,
    audit: new AuditLog(dir),
    templatesDir: TEMPLATES_DIR,
    fontsDir: FONTS_DIR,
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
  const client = new Client({ name: 'lw-022-client', version: '1.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never);
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`)));
  return {
    dir,
    client,
    close: async () => {
      await client.close();
      await new Promise<void>((r) => server.close(() => r()));
      await rm(dir, { recursive: true, force: true });
    },
  };
}

function recordingPolicy(seen: Seen[], decision = { allowed: true }): PolicyEngine {
  return {
    mode: 'record',
    enabled: true,
    allow: async () => true,
    decide: async (input) => {
      seen.push({ input });
      return decision;
    },
    redact: async (view) => view,
  };
}

async function auditLines(dir: string): Promise<Record<string, unknown>[]> {
  const raw = await readFile(join(dir, '.audit', 'audit.jsonl'), 'utf8');
  return raw.trim().split('\n').map((l) => JSON.parse(l));
}

const ACT_ARGS = {
  modelId: 'fixture',
  reason: 'test write',
  source: { kind: 'agent' as const },
  operations: [{ op: 'add_element' as const, tempId: 't1', type: 'NODE', name: 'New node' }],
};

describe(`${CHANGE} MCP policy input`, () => {
  it(`[${CHANGE}/AC-1] canvas_act decide input carries model, operations, catalog and revision as data`, async () => {
    const seen: Seen[] = [];
    const s = await makeServer(recordingPolicy(seen), seen);
    try {
      const snap = await s.client.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'fixture' } });
      const baseRevision = (snap.structuredContent as { revision: string }).revision;
      const res = await s.client.callTool({ name: 'canvas_act', arguments: { ...ACT_ARGS, baseRevision } });
      expect(res.isError).toBeFalsy();
      const act = seen.find((x) => (x.input.resource as { tool?: string }).tool === 'canvas_act');
      expect(act).toBeDefined();
      const resource = act!.input.resource as { kind: string; tool: string; modelId: string; model: unknown; operations: unknown[]; catalog: { types: unknown } };
      expect(resource.kind).toBe('mcp');
      expect(resource.modelId).toBe('fixture');
      // Whole model as data, not a TS-side rule evaluation.
      expect((resource.model as { elements: { id: string }[] }).elements.map((e) => e.id)).toContain('el-api');
      expect(resource.operations).toEqual(ACT_ARGS.operations);
      const types = resource.catalog.types as Record<string, unknown>;
      expect(typeof types).toBe('object');
      expect(Object.keys(types).length).toBeGreaterThan(0);
      expect(types).toHaveProperty('NODE');
      // AC-4: the model revision travels with the question; it matches the
      // revision the server itself reported for the model on disk.
      expect(act!.input.revision).toBe(baseRevision);
      expect(act!.input.revision).toMatch(/^sha256:[0-9a-f]{64}$/);
    } finally {
      await s.close();
    }
  });

  it(`[${CHANGE}/AC-2] canvas_act denial surfaces the reason code in the tool error and the audit record`, async () => {
    const seen: Seen[] = [];
    const s = await makeServer(
      recordingPolicy(seen, { allowed: false, reasonCode: 'policy.graph.nesting', rule: 'graph/deny_nesting' }),
      seen,
    );
    try {
      const snap = await s.client.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'fixture' } });
      const baseRevision = (snap.structuredContent as { revision: string }).revision;
      const res = await s.client.callTool({ name: 'canvas_act', arguments: { ...ACT_ARGS, baseRevision } });
      expect(res.isError).toBe(true);
      expect((res.structuredContent as { code: string }).code).toBe('FORBIDDEN');
      const text = (res.content as { type: string; text: string }[]).map((c) => c.text).join('\n');
      expect(text).toContain('policy.graph.nesting');
      const lines = await auditLines(s.dir);
      const deny = lines.find((l) => l.result === 'deny' && l.action === 'mcp:canvas_act');
      expect(deny).toBeDefined();
      expect(deny!.reasonCode).toBe('policy.graph.nesting');
      expect(deny!.rule).toBe('graph/deny_nesting');
    } finally {
      await s.close();
    }
  });
});

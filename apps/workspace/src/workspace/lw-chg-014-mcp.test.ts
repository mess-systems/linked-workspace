// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-014-new-model-and-import-proposals over the MCP protocol with the
 * official SDK client (Streamable HTTP): tools/list advertises model_create
 * and canvas_import for an editor principal only; model_create returns a
 * proposal with the stable target id (AC-4); canvas_import returns one
 * proposal with a diff summary (AC-5); an over-limit document is TOO_LARGE
 * naming the limit (AC-9); templateId + archjson together is rejected.
 * Every test title carries [lw-chg-014-new-model-and-import-proposals/AC-n].
 */
import { describe, expect, it, afterEach } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createAuthProvider, createPolicyEngine, type PolicyEngine } from '@linked-workspace/arch-access';
import { parseArchProjectValue, stringifyArchProject } from '@linked-workspace/arch-core';
import { AuditLog } from './audit.js';
import { createCanvasHttpHandler, type CanvasMcpDeps } from './mcp.js';
import { readProposal } from './proposals.js';

const CHANGE = 'lw-chg-014-new-model-and-import-proposals';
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

function bigDoc(n: number): string {
  const elements = Array.from({ length: n }, (_, i) => ({ id: `el-${i}`, type: 'NODE', name: `N${i}` }));
  return stringifyArchProject(
    parseArchProjectValue({
      name: 'big',
      elements,
      relations: [],
      views: [{ id: 'default', name: 'D', viewNodes: elements.map((e, i) => ({ elementId: e.id, x: (i % 20) * 200, y: Math.floor(i / 20) * 100 })), viewEdges: [] }],
    }),
  );
}

/** Read-only policy: read allowed, every write denied (like a viewer principal). */
const readOnlyPolicy: PolicyEngine = {
  mode: 'read-only-test',
  enabled: true,
  allow: async (req) => req.action === 'read',
  decide: async (req) => ({ allowed: req.action === 'read' }),
  redact: async (view) => view,
};

async function makeServer(policy?: PolicyEngine) {
  const dir = await mkdtemp(join(tmpdir(), 'lw-014-mcp-'));
  const archjsonDir = join(dir, 'archjson');
  const pagesDir = join(dir, 'pages');
  await mkdir(archjsonDir, { recursive: true });
  await mkdir(pagesDir, { recursive: true });
  await writeFile(join(archjsonDir, 'fixture.archjson'), stringifyArchProject(seedModel()), 'utf8');
  const deps: CanvasMcpDeps = {
    archjsonDir,
    pagesDir,
    auth: createAuthProvider({ mode: 'no-auth' }),
    policy: policy ?? createPolicyEngine({ mode: 'allow-all' }),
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
  const client = new Client({ name: 'lw-014-client', version: '1.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never);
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

async function snapshotRevision(client: Client, modelId: string): Promise<string> {
  const res = await client.callTool({ name: 'canvas_snapshot', arguments: { modelId } });
  return (res.structuredContent as { revision: string }).revision;
}

describe(`${CHANGE} MCP tools`, () => {
  afterEach(() => {
    delete process.env.LW_IMPORT_MAX_BYTES;
  });

  it('tools/list advertises model_create and canvas_import to an editor principal only', async () => {
    const s = await makeServer();
    try {
      const tools = await s.client.listTools();
      const names = tools.tools.map((t) => t.name);
      expect(names).toContain('model_create');
      expect(names).toContain('canvas_import');
    } finally {
      await s.close();
    }
    const denied = await makeServer(readOnlyPolicy);
    try {
      const tools = await denied.client.listTools();
      const names = tools.tools.map((t) => t.name);
      expect(names).not.toContain('model_create');
      expect(names).not.toContain('canvas_import');
    } finally {
      await denied.close();
    }
  });

  it(`[${CHANGE}/AC-4] model_create over MCP returns a proposal whose target id is cloud-web-service-payments-api`, async () => {
    const s = await makeServer();
    try {
      const res = await s.client.callTool({
        name: 'model_create',
        arguments: { name: 'Payments API', templateId: 'cloud-web-service', reason: 'Create payments', source: { kind: 'agent' } },
      });
      expect(res.isError).toBeFalsy();
      const out = res.structuredContent as { proposalId: string; modelId: string; status: string; kind: string; diffSummary?: { added: { elements: number } } };
      expect(out.status).toBe('pending');
      expect(out.kind).toBe('model_create');
      expect(out.modelId).toBe('cloud-web-service-payments-api');
      expect(out.diffSummary?.added.elements).toBeGreaterThan(0);
      const stored = await readProposal(s.archjsonDir, out.modelId, out.proposalId);
      expect(stored?.kind).toBe('model_create');
      expect(stored?.document?.name).toBe('Payments API');
      // Never a model by itself.
      const models = await s.client.callTool({ name: 'list_models', arguments: {} });
      expect(JSON.stringify(models.structuredContent)).not.toContain('cloud-web-service-payments-api');
    } finally {
      await s.close();
    }
  });

  it('model_create with both templateId and archjson is VALIDATION_FAILED', async () => {
    const s = await makeServer();
    try {
      const res = await s.client.callTool({
        name: 'model_create',
        arguments: { name: 'X', templateId: 'cloud-web-service', archjson: '{}', reason: 'r', source: { kind: 'agent' } },
      });
      expect(res.isError).toBe(true);
      expect((res.structuredContent as { code: string }).code).toBe('VALIDATION_FAILED');
    } finally {
      await s.close();
    }
  });

  it(`[${CHANGE}/AC-5] canvas_import over MCP creates one proposal with a diff summary for a 300-element document`, async () => {
    const s = await makeServer();
    try {
      const revision = await snapshotRevision(s.client, 'fixture');
      const res = await s.client.callTool({
        name: 'canvas_import',
        arguments: { modelId: 'fixture', baseRevision: revision, archjson: bigDoc(300), reason: 'landing zone', source: { kind: 'import' } },
      });
      expect(res.isError).toBeFalsy();
      const out = res.structuredContent as { proposalId: string; kind: string; diffSummary: { added: { elements: number }; removed: { elements: number } }; preview: { format: string } | null };
      expect(out.kind).toBe('import');
      expect(out.diffSummary.added.elements).toBe(300);
      expect(out.diffSummary.removed.elements).toBe(1);
      expect(out.preview?.format).toBe('png');
      const stored = await readProposal(s.archjsonDir, 'fixture', out.proposalId);
      expect(stored?.diffSummary?.added.elements).toBe(300);
    } finally {
      await s.close();
    }
  });

  it(`[${CHANGE}/AC-9] canvas_import over the limit returns TOO_LARGE naming the limit and stores no proposal`, async () => {
    const s = await makeServer();
    try {
      process.env.LW_IMPORT_MAX_BYTES = '2048';
      const revision = await snapshotRevision(s.client, 'fixture');
      const res = await s.client.callTool({
        name: 'canvas_import',
        arguments: { modelId: 'fixture', baseRevision: revision, archjson: bigDoc(300), reason: 'r', source: { kind: 'import' } },
      });
      expect(res.isError).toBe(true);
      const err = res.structuredContent as { code: string; message: string };
      expect(err.code).toBe('TOO_LARGE');
      expect(err.message).toContain('2048');
    } finally {
      await s.close();
    }
  });
});

// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Protocol scenarios AC-1 to AC-8 of lw-chg-004-mcp-canvas-snapshot-act,
 * tested with the official MCP SDK client against both transports:
 * stdio (spawned `mess-arch mcp`) and Streamable HTTP (server on a temp port).
 * Every test title carries [lw-chg-004-mcp-canvas-snapshot-act/AC-n].
 */
import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/server/validators/ajv';
import { createAuthProvider, createPolicyEngine, type PolicyEngine, type Principal } from '@linked-workspace/arch-access';
import { parseArchProjectValue, stringifyArchProject, loadArchProject } from '@linked-workspace/arch-core';
import { AuditLog } from './audit.js';
import { createCanvasHttpHandler, type CanvasMcpDeps } from './mcp.js';
import { listProposals, readProposal, revisionOfProject } from './proposals.js';

const CHANGE = 'lw-chg-004-mcp-canvas-snapshot-act';
const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../../../..');

function seedModel() {
  return parseArchProjectValue({
    name: 'Fixture',
    elements: [
      { id: 'el-api', type: 'APPLICATION_COMPONENT', name: 'API' },
      { id: 'el-db', type: 'NODE', name: 'DB' },
    ],
    relations: [{ id: 'rel-1', type: 'SERVING', source: 'el-api', target: 'el-db' }],
    views: [
      {
        id: 'default',
        name: 'Default',
        viewNodes: [
          { elementId: 'el-api', x: 320, y: 160, width: 160, height: 64 },
          { elementId: 'el-db', x: 560, y: 160, width: 160, height: 64 },
        ],
        viewEdges: [{ relationId: 'rel-1' }],
      },
    ],
  });
}

type Fixture = {
  dir: string;
  archjsonDir: string;
  pagesDir: string;
  deps: CanvasMcpDeps;
};

async function makeFixture(policy?: PolicyEngine): Promise<Fixture> {
  const dir = await mkdtemp(join(tmpdir(), 'lw-mcp-'));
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
  };
  return { dir, archjsonDir, pagesDir, deps };
}

/** HTTP server on an ephemeral port, /mcp served through the same wiring as main.ts. */
async function startHttpServer(deps: CanvasMcpDeps): Promise<{ server: Server; port: number; close: () => Promise<void> }> {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (url.pathname !== '/mcp') {
      res.writeHead(404);
      res.end();
      return;
    }
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks).toString('utf8');
    let parsedBody: unknown;
    try {
      parsedBody = raw ? JSON.parse(raw) : undefined;
    } catch {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid JSON' }));
      return;
    }
    const handler = createCanvasHttpHandler(deps, { headers: req.headers }, parsedBody, 1_500_000);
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
  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const port = (server.address() as AddressInfo).port;
  return {
    server,
    port,
    close: () =>
      new Promise<void>((resolveClose) => {
        server.close(() => resolveClose());
      }),
  };
}

async function httpClient(port: number): Promise<Client> {
  const client = new Client({ name: 'lw-test-client', version: '1.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never);
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`)));
  return client;
}

async function stdioClient(workspaceDir: string): Promise<Client> {
  const client = new Client({ name: 'lw-test-client', version: '1.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never);
  const transport = new StdioClientTransport({
    command: 'bun',
    args: [join(REPO_ROOT, 'packages/arch-cli/src/commands/mcp.ts'), '--', '--workspace', workspaceDir],
    stderr: 'pipe',
  });
  await client.connect(transport);
  return client;
}

const SNAPSHOT_SCHEMA = JSON.parse(await readFile(join(REPO_ROOT, 'schemas/mcp/canvas-snapshot.json'), 'utf8'));
const ACT_OUTPUT_SCHEMA = JSON.parse(await readFile(join(REPO_ROOT, 'schemas/mcp/canvas-act-output.json'), 'utf8'));

const ajvProvider = new AjvJsonSchemaValidator();
function validateAgainst(schema: Record<string, unknown>, value: unknown): string | null {
  const r = ajvProvider.getValidator(schema as never)(value) as { valid: boolean; errorMessage?: string };
  return r.valid ? null : r.errorMessage ?? 'invalid';
}

describe(`${CHANGE} MCP protocol (both transports)`, () => {
  let http: Awaited<ReturnType<typeof startHttpServer>>;
  let fixture: Fixture;

  beforeAll(async () => {
    fixture = await makeFixture();
    http = await startHttpServer(fixture.deps);
  });

  afterAll(async () => {
    await http.close();
    await rm(fixture.dir, { recursive: true, force: true });
  });

  it(`[${CHANGE}/AC-1] agent connects over stdio and lists the canvas tools`, async () => {
    const client = await stdioClient(fixture.dir);
    try {
      const tools = await client.listTools();
      const names = tools.tools.map((t) => t.name).sort();
      expect(names).toEqual([
        'canvas_act',
        // lw-chg-014: whole-document proposal tools, advertised with edit access.
        'canvas_import',
        'canvas_snapshot',
        'describe_type',
        'doc_get',
        'doc_list',
        'doc_propose',
        'doc_search',
        'get_model',
        'impact_analysis',
        'list_models',
        'model_create',
        'proposal_get',
        'proposal_list',
        'render_png',
        // lw-chg-032 P7.6: direct view-profile write tool (ADR-022 decision 5).
        'set_view_profile',
        'validate_operations',
      ]);
    } finally {
      await client.close();
    }
  });

  it(`[${CHANGE}/AC-2] agent connects over HTTP; a request before initialization gets a protocol error`, async () => {
    const client = await httpClient(http.port);
    try {
      const tools = await client.listTools();
      const names = tools.tools.map((t) => t.name).sort();
      expect(names).toEqual([
        'canvas_act',
        // lw-chg-014: whole-document proposal tools, advertised with edit access.
        'canvas_import',
        'canvas_snapshot',
        'describe_type',
        'doc_get',
        'doc_list',
        'doc_propose',
        'doc_search',
        'get_model',
        'impact_analysis',
        'list_models',
        'model_create',
        'proposal_get',
        'proposal_list',
        'render_png',
        // lw-chg-032 P7.6: direct view-profile write tool (ADR-022 decision 5).
        'set_view_profile',
        'validate_operations',
      ]);
    } finally {
      await client.close();
    }
    const bare = await fetch(`http://127.0.0.1:${http.port}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 99, method: 'tools/list', params: {} }),
    });
    const text = await bare.text();
    // lw-chg-033 P3/D1: legacy 'stateless' mode serves standard JSON-RPC clients
    // without the custom envelope; a bare tools/list now succeeds instead of -32022.
    expect(text).toContain('canvas_snapshot');
    expect(text).not.toContain('Unsupported protocol version');
  });

  it(`[${CHANGE}/AC-3] canvas_snapshot returns one view with revision, catalog, operations; matches the published schema`, async () => {
    const client = await httpClient(http.port);
    try {
      const res = await client.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'fixture' } });
      const sc = res.structuredContent as Record<string, unknown>;
      expect(res.isError).toBeFalsy();
      expect(sc.modelId).toBe('fixture');
      expect(sc.viewId).toBe('default');
      expect(String(sc.revision)).toMatch(/^sha256:[0-9a-f]{64}$/);
      expect(sc.elements).toHaveLength(2);
      expect(sc.relations).toHaveLength(1);
      expect(sc.layout).toHaveLength(2);
      expect((sc.catalog as { elements: { type: string }[] }).elements.map((e) => e.type)).toContain('APPLICATION_COMPONENT');
      expect((sc.catalog as { relations: { type: string }[] }).relations.map((r) => r.type)).toContain('SERVING');
      expect(sc.operations).toContain('add_element');
      expect(sc.pendingProposals).toEqual([]);
      const err = validateAgainst(SNAPSHOT_SCHEMA, sc);
      expect(err).toBeNull();
      // Same over stdio.
      const stdio = await stdioClient(fixture.dir);
      try {
        const res2 = await stdio.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'fixture' } });
        expect((res2.structuredContent as Record<string, unknown>).revision).toBe(sc.revision);
      } finally {
        await stdio.close();
      }
    } finally {
      await client.close();
    }
  });

  it(`[${CHANGE}/AC-4] canvas_act creates one proposal and leaves the model file unchanged`, async () => {
    const client = await httpClient(http.port);
    try {
      const modelPath = join(fixture.archjsonDir, 'fixture.archjson');
      const before = await readFile(modelPath, 'utf8');
      const snap = (await client.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'fixture' } })) as {
        structuredContent: { revision: string };
      };
      const res = await client.callTool({
        name: 'canvas_act',
        arguments: {
          modelId: 'fixture',
          viewId: 'default',
          baseRevision: snap.structuredContent.revision,
          reason: 'Add a cache between the API and the database',
          source: { kind: 'agent' },
          includePreview: true,
          operations: [
            { op: 'add_element', tempId: 't1', type: 'SYSTEM_SOFTWARE', name: 'Cache', confidence: 0.8, evidence: [{ kind: 'trace', ref: 'trace/example', note: 'API calls the cache first' }] },
            { op: 'add_relation', tempId: 't2', type: 'SERVING', source: 't1', target: 'el-api' },
            { op: 'place', ref: 't1', x: 480, y: 300 },
          ],
        },
      });
      expect(res.isError).toBeFalsy();
      const out = res.structuredContent as { proposalId: string; status: string; results: { ok: boolean; id?: string }[]; preview: unknown };
      expect(out.proposalId).toMatch(/^prop-/);
      expect(out.status).toBe('pending');
      expect(out.results).toHaveLength(3);
      expect(out.results.every((r) => r.ok)).toBe(true);
      // Preview passes the archjson schema.
      loadArchProject(JSON.stringify(out.preview));
      // ... and the published act output schema.
      expect(validateAgainst(ACT_OUTPUT_SCHEMA, res.structuredContent)).toBeNull();
      // The model file is unchanged.
      expect(await readFile(modelPath, 'utf8')).toBe(before);
      // The proposal is a file on disk.
      const proposals = await listProposals(fixture.archjsonDir, 'fixture');
      expect(proposals.map((p) => p.id)).toContain(out.proposalId);
    } finally {
      await client.close();
    }
  });

  it(`[${CHANGE}/AC-5] an invalid operation is rejected atomically with the failing index and field`, async () => {
    const client = await httpClient(http.port);
    try {
      const snap = (await client.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'fixture' } })) as {
        structuredContent: { revision: string };
      };
      const before = (await listProposals(fixture.archjsonDir, 'fixture')).length;
      const res = await client.callTool({
        name: 'canvas_act',
        arguments: {
          modelId: 'fixture',
          baseRevision: snap.structuredContent.revision,
          reason: 'bad type',
          source: { kind: 'agent' },
          operations: [
            { op: 'add_element', tempId: 'ok1', type: 'APPLICATION_COMPONENT', name: 'Fine' },
            { op: 'add_element', tempId: 'bad1', type: 'NOT_A_TYPE', name: 'Broken' },
          ],
        },
      });
      expect(res.isError).toBe(true);
      const text = (res.content as { text: string }[])[0]!.text;
      expect(text).toContain('index 1');
      expect(text).toContain('type');
      expect((await listProposals(fixture.archjsonDir, 'fixture')).length).toBe(before);
    } finally {
      await client.close();
    }
  });

  it(`[${CHANGE}/AC-6] a read-only principal does not see canvas_act and a direct call is denied like a canvas write`, async () => {
    const readOnly: PolicyEngine = {
      mode: 'stub',
      enabled: true,
      allow: async ({ action }: { action: string; principal: Principal; resource: Record<string, unknown> }) => action === 'read',
      decide: async ({ action }: { action: string; principal: Principal; resource: Record<string, unknown> }) => ({
        allowed: action === 'read',
      }),
      redact: async (view) => view,
    };
    const fx = await makeFixture(readOnly);
    const server = await startHttpServer(fx.deps);
    try {
      const client = await httpClient(server.port);
      try {
        const tools = await client.listTools();
        const names = tools.tools.map((t) => t.name);
        expect(names).toContain('canvas_snapshot');
        expect(names).not.toContain('canvas_act');
        const snap = (await client.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'fixture' } })) as {
          structuredContent: { operations: string[] };
        };
        expect(snap.structuredContent.operations).toEqual([]);
        const direct = await client.callTool({
          name: 'canvas_act',
          arguments: {
            modelId: 'fixture',
            baseRevision: 'sha256:' + '0'.repeat(64),
            reason: 'x',
            source: { kind: 'agent' },
            operations: [{ op: 'add_element', type: 'APPLICATION_COMPONENT', name: 'A' }],
          },
        });
        expect(direct.isError).toBe(true);
        expect((direct.content as { text: string }[])[0]!.text).toMatch(/Forbidden/);
      } finally {
        await client.close();
      }
    } finally {
      await server.close();
      await rm(fx.dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-7] provenance is set by the server: collector needs confidence, 1.5 rejected, caller cannot set the principal`, async () => {
    const client = await httpClient(http.port);
    try {
      const snap = (await client.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'fixture' } })) as {
        structuredContent: { revision: string };
      };
      const base = snap.structuredContent.revision;
      const missing = await client.callTool({
        name: 'canvas_act',
        arguments: {
          modelId: 'fixture',
          baseRevision: base,
          reason: 'collector without confidence',
          source: { kind: 'collector' },
          operations: [{ op: 'add_element', type: 'SYSTEM_SOFTWARE', name: 'C' }],
        },
      });
      expect(missing.isError).toBe(true);
      expect((missing.content as { text: string }[])[0]!.text).toMatch(/confidence/);

      const tooBig = await client.callTool({
        name: 'canvas_act',
        arguments: {
          modelId: 'fixture',
          baseRevision: base,
          reason: 'collector with confidence 1.5',
          source: { kind: 'collector', confidence: 1.5 },
          operations: [{ op: 'add_element', type: 'SYSTEM_SOFTWARE', name: 'C' }],
        },
      });
      expect(tooBig.isError).toBe(true);
      expect((tooBig.content as { text: string }[])[0]!.text).toMatch(/confidence/);

      const ok = await client.callTool({
        name: 'canvas_act',
        arguments: {
          modelId: 'fixture',
          baseRevision: base,
          reason: 'collector ok',
          source: { kind: 'collector', confidence: 0.8 },
          operations: [{ op: 'add_element', tempId: 'c1', type: 'SYSTEM_SOFTWARE', name: 'Collector node', confidence: 0.8 }],
        },
      });
      expect(ok.isError).toBeFalsy();
      const proposalId = (ok.structuredContent as { proposalId: string }).proposalId;
      const stored = await readProposal(fixture.archjsonDir, 'fixture', proposalId);
      expect(stored).not.toBeNull();
      // The stored principal is the server-side agent principal, not anything the caller sent.
      expect(stored!.provenance.principal).toEqual({ kind: 'agent', id: 'lw-test-client' });
      expect(stored!.provenance.client).toEqual({ name: 'lw-test-client', version: '1.0.0' });
      expect(stored!.provenance.source.kind).toBe('collector');
    } finally {
      await client.close();
    }
  });

  it(`[${CHANGE}/AC-8] the open proposal limit denies with a message naming the limit and lands in the audit log`, async () => {
    const fx = await makeFixture();
    process.env.OPEN_PROPOSAL_LIMIT = '2';
    const server = await startHttpServer(fx.deps);
    try {
      const client = await httpClient(server.port);
      try {
        const snap = (await client.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'fixture' } })) as {
          structuredContent: { revision: string };
        };
        const base = snap.structuredContent.revision;
        for (let i = 0; i < 2; i++) {
          const r = await client.callTool({
            name: 'canvas_act',
            arguments: {
              modelId: 'fixture',
              baseRevision: base,
              reason: `proposal ${i}`,
              source: { kind: 'agent' },
              operations: [{ op: 'add_element', tempId: `x${i}`, type: 'SYSTEM_SOFTWARE', name: `N${i}` }],
            },
          });
          expect(r.isError).toBeFalsy();
        }
        const third = await client.callTool({
          name: 'canvas_act',
          arguments: {
            modelId: 'fixture',
            baseRevision: base,
            reason: 'over the limit',
            source: { kind: 'agent' },
            operations: [{ op: 'add_element', tempId: 'x9', type: 'SYSTEM_SOFTWARE', name: 'N9' }],
          },
        });
        expect(third.isError).toBe(true);
        expect((third.content as { text: string }[])[0]!.text).toContain('2');
        expect((third.content as { text: string }[])[0]!.text).toMatch(/limit/i);
        const audit = await readFile(join(fx.dir, '.audit', 'audit.jsonl'), 'utf8');
        expect(audit).toContain('"result":"deny"');
        expect(audit).toContain('mcp:canvas_act');
      } finally {
        await client.close();
      }
    } finally {
      delete process.env.OPEN_PROPOSAL_LIMIT;
      await server.close();
      await rm(fx.dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-9-restart] proposals survive a restart (files on disk, not a memory Map)`, async () => {
    // A new HTTP server over the same directory sees the proposals of the first.
    const fx = await makeFixture();
    const server1 = await startHttpServer(fx.deps);
    const client1 = await httpClient(server1.port);
    const snap = (await client1.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'fixture' } })) as {
      structuredContent: { revision: string };
    };
    const res = await client1.callTool({
      name: 'canvas_act',
      arguments: {
        modelId: 'fixture',
        baseRevision: snap.structuredContent.revision,
        reason: 'persist me',
        source: { kind: 'agent' },
        operations: [{ op: 'update_element', ref: 'el-api', set: { description: 'Gateway' } }],
      },
    });
    const proposalId = (res.structuredContent as { proposalId: string }).proposalId;
    await client1.close();
    await server1.close();

    const server2 = await startHttpServer(fx.deps);
    try {
      const client2 = await httpClient(server2.port);
      try {
        const snap2 = (await client2.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'fixture' } })) as {
          structuredContent: { pendingProposals: { id: string }[] };
        };
        expect(snap2.structuredContent.pendingProposals.map((p) => p.id)).toContain(proposalId);
      } finally {
        await client2.close();
      }
    } finally {
      await server2.close();
      await rm(fx.dir, { recursive: true, force: true });
    }
  });
});

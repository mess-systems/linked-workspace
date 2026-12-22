// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-013 acceptance tests through the official MCP client (client.callTool).
 * AC-1 full snapshot, AC-2 round-trip, AC-3..AC-5 lifecycle tools and dryRun.
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/server/validators/ajv';
import {
  createAuthProvider,
  createPolicyEngine,
  type PolicyEngine,
  type Principal,
} from '@linked-workspace/arch-access';
import {
  loadArchProject,
  parseArchProjectValue,
  stringifyArchProject,
  type ArchProject,
} from '@linked-workspace/arch-core';
import { AuditLog } from './audit.js';
import { createCanvasHttpHandler, type CanvasMcpDeps } from './mcp.js';
import { listProposals } from './proposals.js';
import { snapshotToArchjson, type CanvasSnapshot } from './snapshot-to-archjson.js';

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

/** Model-body fields used for snapshot equality (drop ephemeral pending list). */
function snapshotBody(snap: CanvasSnapshot): string {
  const { pendingProposals: _p, operations: _o, revision: _r, ...body } = snap;
  return JSON.stringify(body);
}

/** Canonical model body: stringify then re-parse so `$schema` key order is stable. */
function canonicalBody(project: ArchProject): string {
  return stringifyArchProject(loadArchProject(stringifyArchProject(project)));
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

  it(`[${CHANGE}/AC-2] snapshotToArchjson round-trip is byte-stable on every workspace archjson fixture`, async () => {
    const fixtureDir = join(REPO_ROOT, 'tools/fixtures/workspace/archjson');
    const files = (await readdir(fixtureDir)).filter((f) => f.endsWith('.archjson')).sort();
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const raw = await readFile(join(fixtureDir, file), 'utf8');
      const original = loadArchProject(raw);
      const modelId = file.replace(/\.archjson$/, '');
      const dir = await mkdtemp(join(tmpdir(), 'lw-013-rt-'));
      const archjsonDir = join(dir, 'archjson');
      const pagesDir = join(dir, 'pages');
      await mkdir(archjsonDir, { recursive: true });
      await mkdir(pagesDir, { recursive: true });
      await writeFile(join(archjsonDir, `${modelId}.archjson`), stringifyArchProject(original), 'utf8');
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
        const viewId = original.views[0]!.id;
        const res1 = await client.callTool({ name: 'canvas_snapshot', arguments: { modelId, viewId } });
        expect(res1.isError, `${file} snapshot1`).toBeFalsy();
        const snap1 = res1.structuredContent as CanvasSnapshot;
        const rebuilt = snapshotToArchjson(snap1, original.views.length > 1 ? original : undefined);
        // Canonical save form matches the original; reconstructed document validates.
        expect(canonicalBody(rebuilt), file).toBe(canonicalBody(original));
        loadArchProject(stringifyArchProject(rebuilt));
        await writeFile(join(archjsonDir, `${modelId}.archjson`), stringifyArchProject(rebuilt), 'utf8');
        const res2 = await client.callTool({ name: 'canvas_snapshot', arguments: { modelId, viewId } });
        expect(res2.isError, `${file} snapshot2`).toBeFalsy();
        const snap2 = res2.structuredContent as CanvasSnapshot;
        expect(snapshotBody(snap2), file).toBe(snapshotBody(snap1));
      } finally {
        await client.close();
        await http.close();
        await rm(dir, { recursive: true, force: true });
      }
    }
  });

  async function lifecycleSequence(client: Client, archjsonDir: string): Promise<void> {
    const listed = await client.callTool({ name: 'list_models', arguments: {} });
    expect(listed.isError).toBeFalsy();
    const models = (listed.structuredContent as { models: { id: string }[] }).models;
    expect(models.some((m) => m.id === 'fixture')).toBe(true);

    const got = await client.callTool({ name: 'get_model', arguments: { modelId: 'fixture' } });
    expect(got.isError).toBeFalsy();
    expect((got.structuredContent as { project: { name: string } }).project.name).toBeTruthy();

    const validated = await client.callTool({
      name: 'validate_operations',
      arguments: {
        modelId: 'fixture',
        operations: [{ op: 'add_element', tempId: 't1', type: 'APPLICATION_COMPONENT', name: 'Temp' }],
      },
    });
    expect(validated.isError).toBeFalsy();
    expect((await listProposals(archjsonDir, 'fixture')).length).toBe(0);

    const snap = await client.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'fixture' } });
    const revision = (snap.structuredContent as { revision: string }).revision;
    const acted = await client.callTool({
      name: 'canvas_act',
      arguments: {
        modelId: 'fixture',
        baseRevision: revision,
        reason: 'lifecycle sequence',
        source: { kind: 'agent' },
        operations: [{ op: 'add_element', tempId: 't2', type: 'APPLICATION_COMPONENT', name: 'New' }],
      },
    });
    expect(acted.isError).toBeFalsy();
    const proposalId = (acted.structuredContent as { proposalId: string }).proposalId;
    expect(proposalId).toBeTruthy();

    const gotProp = await client.callTool({
      name: 'proposal_get',
      arguments: { modelId: 'fixture', proposalId },
    });
    expect(gotProp.isError).toBeFalsy();
    // lw-chg-033 P3/D4: status vocabulary unified on 'pending' (was 'open').
    expect((gotProp.structuredContent as { status: string }).status).toBe('pending');
  }

  it(`[${CHANGE}/AC-3] lifecycle tools succeed over HTTP and stdio; validate_operations creates no proposal`, async () => {
    const project = makeFullSnapshotProject();
    const dir = await mkdtemp(join(tmpdir(), 'lw-013-life-'));
    const archjsonDir = join(dir, 'archjson');
    const pagesDir = join(dir, 'pages');
    await mkdir(archjsonDir, { recursive: true });
    await mkdir(pagesDir, { recursive: true });
    await writeFile(join(archjsonDir, 'fixture.archjson'), stringifyArchProject(project), 'utf8');
    const deps: CanvasMcpDeps = {
      archjsonDir,
      pagesDir,
      auth: createAuthProvider({ mode: 'no-auth' }),
      policy: createPolicyEngine({ mode: 'allow-all' }),
      audit: new AuditLog(dir),
    };
    const http = await startHttpServer(deps);
    const httpCli = new Client(
      { name: 'lw-test-client', version: '1.0.0' },
      { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never,
    );
    await httpCli.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${http.port}/mcp`)));
    try {
      await lifecycleSequence(httpCli, archjsonDir);
    } finally {
      await httpCli.close();
      await http.close();
    }

    // Fresh workspace for stdio (HTTP left a proposal behind).
    const dir2 = await mkdtemp(join(tmpdir(), 'lw-013-life-stdio-'));
    const arch2 = join(dir2, 'archjson');
    const pages2 = join(dir2, 'pages');
    await mkdir(arch2, { recursive: true });
    await mkdir(pages2, { recursive: true });
    await writeFile(join(arch2, 'fixture.archjson'), stringifyArchProject(project), 'utf8');
    const stdio = new Client(
      { name: 'lw-test-client', version: '1.0.0' },
      { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never,
    );
    await stdio.connect(
      new StdioClientTransport({
        command: 'bun',
        args: [join(REPO_ROOT, 'packages/arch-cli/src/commands/mcp.ts'), '--', '--workspace', dir2],
        stderr: 'pipe',
      }),
    );
    try {
      await lifecycleSequence(stdio, arch2);
    } finally {
      await stdio.close();
      await rm(dir, { recursive: true, force: true });
      await rm(dir2, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-4] canvas_act dryRun returns preview and creates no proposal or audit allow`, async () => {
    const project = makeFullSnapshotProject();
    const dir = await mkdtemp(join(tmpdir(), 'lw-013-dry-'));
    const archjsonDir = join(dir, 'archjson');
    const pagesDir = join(dir, 'pages');
    await mkdir(archjsonDir, { recursive: true });
    await mkdir(pagesDir, { recursive: true });
    await writeFile(join(archjsonDir, 'fixture.archjson'), stringifyArchProject(project), 'utf8');
    const audit = new AuditLog(dir);
    const deps: CanvasMcpDeps = {
      archjsonDir,
      pagesDir,
      auth: createAuthProvider({ mode: 'no-auth' }),
      policy: createPolicyEngine({ mode: 'allow-all' }),
      audit,
    };
    const http = await startHttpServer(deps);
    const client = new Client(
      { name: 'lw-test-client', version: '1.0.0' },
      { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never,
    );
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${http.port}/mcp`)));
    try {
      const snap = await client.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'fixture' } });
      const revision = (snap.structuredContent as { revision: string }).revision;
      const res = await client.callTool({
        name: 'canvas_act',
        arguments: {
          modelId: 'fixture',
          baseRevision: revision,
          reason: 'dry',
          source: { kind: 'agent' },
          dryRun: true,
          includePreview: true,
          operations: [{ op: 'add_element', tempId: 't1', type: 'APPLICATION_COMPONENT', name: 'Dry' }],
        },
      });
      expect(res.isError).toBeFalsy();
      const out = res.structuredContent as {
        dryRun: boolean;
        results: { ok: boolean }[];
        preview: unknown;
        proposalId?: string;
      };
      expect(out.dryRun).toBe(true);
      expect(out.results.every((r) => r.ok)).toBe(true);
      expect(out.preview).toBeTruthy();
      expect(out.proposalId).toBeUndefined();
      expect((await listProposals(archjsonDir, 'fixture')).length).toBe(0);
      let auditRaw = '';
      try {
        auditRaw = await readFile(join(dir, '.audit', 'audit.jsonl'), 'utf8');
      } catch {
        auditRaw = '';
      }
      expect(auditRaw.includes('"action":"mcp:canvas_act"') && auditRaw.includes('"result":"allow"')).toBe(
        false,
      );
    } finally {
      await client.close();
      await http.close();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-5] read-only principal can list and get models; validate_operations is FORBIDDEN`, async () => {
    const readOnly: PolicyEngine = {
      mode: 'stub',
      enabled: true,
      allow: async ({ action }: { action: string; principal: Principal; resource: Record<string, unknown> }) =>
        action === 'read',
      decide: async ({ action }: { action: string; principal: Principal; resource: Record<string, unknown> }) => ({
        allowed: action === 'read',
      }),
      redact: async (view) => view,
    };
    const project = makeFullSnapshotProject();
    const dir = await mkdtemp(join(tmpdir(), 'lw-013-ro-'));
    const archjsonDir = join(dir, 'archjson');
    const pagesDir = join(dir, 'pages');
    await mkdir(archjsonDir, { recursive: true });
    await mkdir(pagesDir, { recursive: true });
    await writeFile(join(archjsonDir, 'fixture.archjson'), stringifyArchProject(project), 'utf8');
    const deps: CanvasMcpDeps = {
      archjsonDir,
      pagesDir,
      auth: createAuthProvider({ mode: 'no-auth' }),
      policy: readOnly,
      audit: new AuditLog(dir),
    };
    const http = await startHttpServer(deps);
    const client = new Client(
      { name: 'lw-test-client', version: '1.0.0' },
      { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never,
    );
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${http.port}/mcp`)));
    try {
      const tools = await client.listTools();
      const names = tools.tools.map((t) => t.name);
      expect(names).toContain('list_models');
      expect(names).toContain('get_model');
      expect(names).not.toContain('validate_operations');
      expect(names).not.toContain('canvas_act');

      const listed = await client.callTool({ name: 'list_models', arguments: {} });
      expect(listed.isError).toBeFalsy();
      const got = await client.callTool({ name: 'get_model', arguments: { modelId: 'fixture' } });
      expect(got.isError).toBeFalsy();

      const denied = await client.callTool({
        name: 'validate_operations',
        arguments: {
          modelId: 'fixture',
          operations: [{ op: 'add_element', tempId: 't1', type: 'APPLICATION_COMPONENT', name: 'Nope' }],
        },
      });
      expect(denied.isError).toBe(true);
      const err = denied.structuredContent as { code: string };
      expect(err.code).toBe('FORBIDDEN');
    } finally {
      await client.close();
      await http.close();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-6] initialize instructions name the workspace and propose-then-review workflow`, async () => {
    const project = makeFullSnapshotProject();
    await withModel(stringifyArchProject(project), async (client) => {
      const instructions = client.getInstructions();
      expect(instructions && instructions.length > 0).toBe(true);
      expect(instructions).toMatch(/linked-workspace/);
      expect(instructions!.toLowerCase()).toMatch(/propose|proposal/);
      expect(instructions!.toLowerCase()).toMatch(/review|accept/);
    });
  });
});

// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P7.6 (ADR-022 decision 5, design.md G.4): the MCP tool
 * set_view_profile writes ONLY the view's presentation profile reference.
 *
 * Covered here: success (with the semantic-fingerprint-unchanged proof and
 * the saved-file-differs-only-in-the-profile-reference proof), validation
 * errors (arguments, model, view, unknown profileId), the policy deny path,
 * the policy input shape (no model, no operations: graph rules have nothing
 * to evaluate), and the tools/list gate. No AC id is assigned to task 7.6,
 * so the titles are plain descriptive text.
 */
import { describe, expect, it, afterAll } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createAuthProvider, createPolicyEngine, type PolicyEngine, type PolicyInput } from '@linked-workspace/arch-access';
import { loadArchProject, parseArchProjectValue, semanticFingerprint, stringifyArchProject } from '@linked-workspace/arch-core';
import { AuditLog } from './audit.js';
import { createCanvasHttpHandler, type CanvasMcpDeps } from './mcp.js';

const dirs: string[] = [];
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

function seedModel(withCustomProfile = false) {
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
    ...(withCustomProfile
      ? { presentationProfiles: [{ id: 'custom', name: 'Custom', nodes: { default: { fill: '#FFFFFF' } } }] }
      : {}),
  });
}

type Fixture = {
  dir: string;
  archjsonDir: string;
  client: Client;
  close: () => Promise<void>;
};

async function makeFixture(policy: PolicyEngine, withCustomProfile = false): Promise<Fixture> {
  const dir = await mkdtemp(join(tmpdir(), 'lw-032-p76-'));
  dirs.push(dir);
  const archjsonDir = join(dir, 'archjson');
  const pagesDir = join(dir, 'pages');
  await mkdir(archjsonDir, { recursive: true });
  await mkdir(pagesDir, { recursive: true });
  await writeFile(join(archjsonDir, 'fixture.archjson'), stringifyArchProject(seedModel(withCustomProfile)), 'utf8');
  const deps: CanvasMcpDeps = {
    archjsonDir,
    pagesDir,
    auth: createAuthProvider({ mode: 'no-auth' }),
    policy,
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
    const handler = createCanvasHttpHandler(deps, { headers: req.headers }, parsedBody, 1_500_000);
    const request = new Request('http://127.0.0.1/mcp', {
      method: req.method,
      headers: req.headers as HeadersInit,
      body: req.method === 'POST' ? raw : undefined,
    });
    const response = await handler.fetch(request);
    const headers: Record<string, string> = {};
    response.headers.forEach((v, k) => (headers[k] = v));
    res.writeHead(response.status, headers);
    res.end(Buffer.from(await response.arrayBuffer()));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  const client = new Client({ name: 'lw-032-client', version: '1.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never);
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`)));
  return {
    dir,
    archjsonDir,
    client,
    close: async () => {
      await client.close();
      await new Promise<void>((r) => server.close(() => r()));
    },
  };
}

/** Stub policy: set_view_profile is gated separately from every other tool. */
function stubPolicy(opts: { listSetViewProfile: boolean; decideSetViewProfile: boolean; seen?: PolicyInput[] }): PolicyEngine {
  const toolOf = (input: PolicyInput): string | undefined => (input.resource as { tool?: string }).tool;
  return {
    mode: 'stub',
    enabled: true,
    allow: async (input) => (toolOf(input) === 'set_view_profile' ? opts.listSetViewProfile : true),
    decide: async (input) => {
      opts.seen?.push(input);
      if (toolOf(input) === 'set_view_profile') {
        return opts.decideSetViewProfile ? { allowed: true } : { allowed: false, reasonCode: 'policy.write.denied' };
      }
      return { allowed: true };
    },
    redact: async (view) => view,
  };
}

async function readRaw(archjsonDir: string): Promise<string> {
  return readFile(join(archjsonDir, 'fixture.archjson'), 'utf8');
}

async function auditLines(dir: string): Promise<Record<string, unknown>[]> {
  let raw: string;
  try {
    raw = await readFile(join(dir, '.audit', 'audit.jsonl'), 'utf8');
  } catch {
    return []; // no audit entries written yet
  }
  return raw
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l) as Record<string, unknown>);
}

const ARGS = { modelId: 'fixture', viewId: 'default', profileId: 'plain' };

describe('lw-chg-032 P7.6 set_view_profile', () => {
  it('writes only the view profile reference: fingerprint unchanged, file differs only in profileId', async () => {
    const fx = await makeFixture(createPolicyEngine({ mode: 'allow-all' }));
    try {
      const beforeRaw = await readRaw(fx.archjsonDir);
      const before = loadArchProject(beforeRaw);
      const res = await fx.client.callTool({ name: 'set_view_profile', arguments: ARGS });
      expect(res.isError).toBeFalsy();
      const out = res.structuredContent as Record<string, unknown>;
      expect(out.modelId).toBe('fixture');
      expect(out.viewId).toBe('default');
      expect(out.profileId).toBe('plain');
      expect(out.previousProfileId).toBeNull();
      expect(typeof out.revision).toBe('string');

      const afterRaw = await readRaw(fx.archjsonDir);
      const after = loadArchProject(afterRaw);
      // L0 semantic data is byte-identical (ADR-022 invariant 1).
      expect(semanticFingerprint(after)).toBe(semanticFingerprint(before));
      // The saved file differs only in the profile reference: remove profileId
      // from the target view and the serialization is identical to before.
      const afterStripped = {
        ...after,
        views: after.views.map((v) => {
          const { profileId: _dropped, ...rest } = v;
          return rest;
        }),
      };
      expect(stringifyArchProject(afterStripped as typeof before)).toBe(stringifyArchProject(before));
      // Raw text: exactly one new profileId key, none before.
      expect(beforeRaw.includes('"profileId"')).toBe(false);
      expect(afterRaw.split('"profileId"').length - 1).toBe(1);
      expect(after.views.find((v) => v.id === 'default')?.profileId).toBe('plain');

      // Audit entry per convention.
      const lines = await auditLines(fx.dir);
      const allow = lines.find((l) => l.action === 'mcp:set_view_profile' && l.result === 'allow');
      expect(allow).toBeDefined();
      expect(allow?.object).toBe('model:fixture:view:default:profile:plain');
      expect(allow?.source).toBe('mcp');
    } finally {
      await fx.close();
    }
  });

  it('accepts a project-level presentationProfiles id', async () => {
    const fx = await makeFixture(createPolicyEngine({ mode: 'allow-all' }), true);
    try {
      const res = await fx.client.callTool({
        name: 'set_view_profile',
        arguments: { ...ARGS, profileId: 'custom' },
      });
      expect(res.isError).toBeFalsy();
      const after = loadArchProject(await readRaw(fx.archjsonDir));
      expect(after.views.find((v) => v.id === 'default')?.profileId).toBe('custom');
    } finally {
      await fx.close();
    }
  });

  it('accepts the default built-in profile id brand', async () => {
    const fx = await makeFixture(createPolicyEngine({ mode: 'allow-all' }));
    try {
      const res = await fx.client.callTool({ name: 'set_view_profile', arguments: { ...ARGS, profileId: 'brand' } });
      expect(res.isError).toBeFalsy();
    } finally {
      await fx.close();
    }
  });

  it('rejects an unknown profileId and leaves the file unchanged', async () => {
    const fx = await makeFixture(createPolicyEngine({ mode: 'allow-all' }));
    try {
      const beforeRaw = await readRaw(fx.archjsonDir);
      const res = await fx.client.callTool({ name: 'set_view_profile', arguments: { ...ARGS, profileId: 'neon' } });
      expect(res.isError).toBe(true);
      const err = res.structuredContent as { code: string; message: string; hint?: string };
      expect(err.code).toBe('VALIDATION_FAILED');
      expect(err.message).toContain('Unknown profileId "neon"');
      // The hint lists the known ids (built-ins brand/plain).
      expect(err.hint).toContain('brand');
      expect(err.hint).toContain('plain');
      expect(await readRaw(fx.archjsonDir)).toBe(beforeRaw);
    } finally {
      await fx.close();
    }
  });

  it('rejects invalid arguments, unknown model and unknown view without writing', async () => {
    const fx = await makeFixture(createPolicyEngine({ mode: 'allow-all' }));
    try {
      const beforeRaw = await readRaw(fx.archjsonDir);
      const badArgs = await fx.client.callTool({ name: 'set_view_profile', arguments: { modelId: 'fixture', viewId: 'default' } });
      expect(badArgs.isError).toBe(true);
      expect((badArgs.structuredContent as { code: string }).code).toBe('VALIDATION_FAILED');

      const noModel = await fx.client.callTool({ name: 'set_view_profile', arguments: { ...ARGS, modelId: 'nope' } });
      expect(noModel.isError).toBe(true);
      expect((noModel.structuredContent as { code: string }).code).toBe('MODEL_NOT_FOUND');

      const noView = await fx.client.callTool({ name: 'set_view_profile', arguments: { ...ARGS, viewId: 'nope' } });
      expect(noView.isError).toBe(true);
      expect((noView.structuredContent as { code: string }).code).toBe('NOT_FOUND');

      expect(await readRaw(fx.archjsonDir)).toBe(beforeRaw);
      const lines = await auditLines(fx.dir);
      expect(lines.some((l) => l.action === 'mcp:set_view_profile')).toBe(false);
    } finally {
      await fx.close();
    }
  });

  it('denies the write when the policy denies it: FORBIDDEN, audit deny, file unchanged, tool unlisted', async () => {
    const fx = await makeFixture(stubPolicy({ listSetViewProfile: false, decideSetViewProfile: false }));
    try {
      const tools = await fx.client.listTools();
      const names = tools.tools.map((t) => t.name);
      expect(names).not.toContain('set_view_profile');
      // Other write tools stay listed (the gate is per-tool).
      expect(names).toContain('canvas_act');

      const beforeRaw = await readRaw(fx.archjsonDir);
      const res = await fx.client.callTool({ name: 'set_view_profile', arguments: ARGS });
      expect(res.isError).toBe(true);
      const err = res.structuredContent as { code: string; message: string };
      expect(err.code).toBe('FORBIDDEN');
      expect(err.message).toContain('policy.write.denied');
      expect(await readRaw(fx.archjsonDir)).toBe(beforeRaw);

      const lines = await auditLines(fx.dir);
      const deny = lines.find((l) => l.action === 'mcp:set_view_profile' && l.result === 'deny');
      expect(deny).toBeDefined();
      expect(deny?.reasonCode).toBe('policy.write.denied');
    } finally {
      await fx.close();
    }
  });

  it('sends a minimal policy input: no model, no operations, no catalog', async () => {
    const seen: PolicyInput[] = [];
    const fx = await makeFixture(stubPolicy({ listSetViewProfile: true, decideSetViewProfile: true, seen }));
    try {
      const res = await fx.client.callTool({ name: 'set_view_profile', arguments: ARGS });
      expect(res.isError).toBeFalsy();
      const input = seen.find((i) => (i.resource as { tool?: string }).tool === 'set_view_profile');
      expect(input).toBeDefined();
      expect(input?.action).toBe('write');
      expect(Object.keys(input?.resource ?? {}).sort()).toEqual(['kind', 'modelId', 'profileId', 'tool', 'viewId']);
      expect(input?.resource.kind).toBe('mcp');
      expect(typeof input?.revision).toBe('string');
    } finally {
      await fx.close();
    }
  });

  it('lists set_view_profile in tools/list when the policy allows the write', async () => {
    const fx = await makeFixture(createPolicyEngine({ mode: 'allow-all' }));
    try {
      const tools = await fx.client.listTools();
      const names = tools.tools.map((t) => t.name).sort();
      expect(names).toEqual([
        'canvas_act',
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
        'set_view_profile',
        'validate_operations',
      ]);
      const tool = tools.tools.find((t) => t.name === 'set_view_profile');
      expect(tool?.inputSchema).toBeDefined();
    } finally {
      await fx.close();
    }
  });
});

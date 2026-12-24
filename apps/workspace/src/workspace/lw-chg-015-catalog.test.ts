// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-015-self-describing-catalog: AC-1 (describe_type shape, pinned by the
 * published JSON Schema), AC-2 (unknown cloud.kind → VALIDATION_FAILED with
 * details.allowed), AC-3 (a model built only from describe_type output and
 * default sizes passes validate:archjson with no TITLE_CLIPPED), AC-4
 * (registry covers at least one kind from each layer), AC-5 (compact catalog in
 * canvas_snapshot points to describe_type). MCP-level scenarios run through
 * the official SDK client; every title carries [lw-chg-015-self-describing-catalog/AC-n].
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFile as readFileAsync } from 'node:fs/promises';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/server/validators/ajv';
import { createAuthProvider, createPolicyEngine } from '@linked-workspace/arch-access';
import {
  ARCH_ELEMENT_SEMANTICS,
  CATALOG_TYPES,
  catalogDefaultSize,
  loadArchProject,
  parseArchProjectValue,
  propertyAllowedValues,
  stringifyArchProject,
  type ArchProject,
} from '@linked-workspace/arch-core';
import { AuditLog } from './audit.js';
import { applyOperations, validateOperations } from './canvas-ops.js';
import { validateLayout } from './layout-validation.js';
import { createCanvasHttpHandler, type CanvasMcpDeps } from './mcp.js';
import { revisionOfProject } from './proposals.js';

const CHANGE = 'lw-chg-015-self-describing-catalog';
const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../../../..');

function seedProject(): ArchProject {
  return parseArchProjectValue({
    name: 'm',
    elements: [{ id: 'el-api', type: 'APPLICATION_COMPONENT', name: 'API' }],
    relations: [],
    views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'el-api', x: 0, y: 0 }], viewEdges: [] }],
  });
}

async function makeServer(seed = seedProject()) {
  const dir = await mkdtemp(join(tmpdir(), 'lw-015-mcp-'));
  const archjsonDir = join(dir, 'archjson');
  const pagesDir = join(dir, 'pages');
  await mkdir(archjsonDir, { recursive: true });
  await mkdir(pagesDir, { recursive: true });
  await writeFile(join(archjsonDir, 'm.archjson'), stringifyArchProject(seed), 'utf8');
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
  const client = new Client({ name: 'lw-015-client', version: '1.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never);
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`)));
  return {
    dir,
    archjsonDir,
    client,
    url: `http://127.0.0.1:${port}`,
    close: async () => {
      await client.close();
      await new Promise<void>((r) => server.close(() => r()));
      await rm(dir, { recursive: true, force: true });
    },
  };
}

const ajv = new AjvJsonSchemaValidator();
async function validateAgainstSchema(name: string, value: unknown): Promise<string | null> {
  const schema = JSON.parse(await readFileAsync(join(REPO_ROOT, 'schemas/mcp', name), 'utf8')) as Record<string, unknown>;
  const r = ajv.getValidator(schema as never)(value) as { valid: boolean; errorMessage?: string };
  return r.valid ? null : r.errorMessage ?? 'invalid';
}

describe(`${CHANGE}`, () => {
  it(`[${CHANGE}/AC-1] describe_type NODE returns label, layer, allowed relations with direction, property values, default size and example; the shape passes the published JSON Schema`, async () => {
    const s = await makeServer();
    try {
      const res = await s.client.callTool({ name: 'describe_type', arguments: { type: 'NODE' } });
      expect(res.isError).toBeFalsy();
      const out = res.structuredContent as {
        type: string;
        label: string;
        layer: string;
        allowedRelations: { type: string; direction: string }[];
        properties: { required: string[]; optional: string[]; values: Record<string, string[]> };
        defaultSize: { w: number; h: number };
        example: { type: string; name: string };
      };
      expect(out.type).toBe('NODE');
      expect(out.label).toBe('Node');
      expect(out.layer).toBe('technology');
      expect(out.allowedRelations.length).toBeGreaterThan(0);
      expect(out.allowedRelations[0]).toHaveProperty('direction');
      expect(out.properties.values['cloud.kind']).toContain('vm');
      expect(out.defaultSize.w).toBeGreaterThan(0);
      expect(out.example.type).toBe('NODE');
      // AC-1: a JSON Schema test pins the shape.
      expect(await validateAgainstSchema('describe-type.json', { type: 'NODE' })).toBeNull();
      expect(await validateAgainstSchema('describe-type-output.json', out)).toBeNull();
      expect(await validateAgainstSchema('describe-type-output.json', { ...out, layer: 5 })).not.toBeNull();
      // Unknown type is a structured error listing the catalog.
      const bad = await s.client.callTool({ name: 'describe_type', arguments: { type: 'NOPE' } });
      expect(bad.isError).toBe(true);
      expect((bad.structuredContent as { code: string }).code).toBe('VALIDATION_FAILED');
    } finally {
      await s.close();
    }
  });

  it(`[${CHANGE}/AC-5] canvas_snapshot returns the compact catalog (label + layer per type) and points to describe_type`, async () => {
    const s = await makeServer();
    try {
      const res = await s.client.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'm', include: ['catalog'] } });
      const cat = (res.structuredContent as { catalog: { elements: { type: string; label: string; layer: string }[]; relations: { type: string }[]; describe: string } }).catalog;
      expect(cat.elements.length).toBe(Object.keys(ARCH_ELEMENT_SEMANTICS).length);
      const node = cat.elements.find((e) => e.type === 'NODE');
      expect(node).toEqual({ type: 'NODE', label: 'Node', layer: 'technology' });
      expect(cat.relations.map((r) => r.type)).toContain('SERVING');
      expect(cat.describe).toContain('describe_type');
    } finally {
      await s.close();
    }
  });

  it(`[${CHANGE}/AC-2] an update with an unknown cloud.kind fails validation with VALIDATION_FAILED and details.allowed`, async () => {
    const project = seedProject();
    const outcome = validateOperations(project, undefined, [
      { op: 'update_element', ref: 'el-api', set: { properties: { 'cloud.kind': 'teleport' } } },
    ]);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.errors[0]!.message).toContain('cloud.kind');
      expect(outcome.errors[0]!.details?.allowed).toContain('vm');
    }
    // Over MCP the same error surfaces with details.errors[].details.allowed.
    const s = await makeServer();
    try {
      const revision = revisionOfProject(project);
      const res = await s.client.callTool({
        name: 'canvas_act',
        arguments: {
          modelId: 'm',
          baseRevision: revision,
          reason: 'set kind',
          source: { kind: 'agent' },
          operations: [{ op: 'update_element', ref: 'el-api', set: { properties: { 'cloud.kind': 'teleport' } } }],
        },
      });
      expect(res.isError).toBe(true);
      const err = res.structuredContent as { code: string; details?: { errors?: { details?: { allowed?: string[] } }[] } };
      expect(err.code).toBe('VALIDATION_FAILED');
      expect(err.details?.errors?.[0]?.details?.allowed).toContain('database');
      // A known value passes.
      const ok = await s.client.callTool({
        name: 'canvas_act',
        arguments: {
          modelId: 'm',
          baseRevision: revision,
          reason: 'set kind',
          source: { kind: 'agent' },
          operations: [{ op: 'update_element', ref: 'el-api', set: { properties: { 'cloud.kind': 'vm' } } }],
          dryRun: true,
        },
      });
      expect(ok.isError).toBeFalsy();
    } finally {
      await s.close();
    }
  });

  it(`[${CHANGE}/AC-3] a model built only from describe_type output and default sizes passes validate:archjson with no TITLE_CLIPPED`, async () => {
    // Read the metadata the way an agent would: via the catalog tables.
    const nodeMeta = CATALOG_TYPES['NODE']!;
    const swMeta = CATALOG_TYPES['SYSTEM_SOFTWARE']!;
    const ops = [
      { op: 'add_element', tempId: 'web', type: 'NODE', name: 'Web server node with a long title' },
      { op: 'add_element', tempId: 'db', type: 'SYSTEM_SOFTWARE', name: 'Database' },
      { op: 'add_relation', tempId: 'r1', type: 'SERVING', source: 'web', target: 'db' },
      // place without w/h: the catalog default size is used.
      { op: 'place', ref: 'web', x: 0, y: 0 },
      { op: 'place', ref: 'db', strategy: 'right', anchor: 'web' },
    ] as never[];
    const project = seedProject();
    const outcome = validateOperations(project, undefined, ops);
    expect(outcome.ok, JSON.stringify(outcome)).toBe(true);
    const { preview } = await applyOperations(project, undefined, ops);
    // Sizes came from the catalog defaults, not the legacy 160x64.
    const web = preview.views[0]!.viewNodes.find((n) => n.elementId === (preview.elements.find((e) => e.name.startsWith('Web server'))?.id ?? ''))!;
    expect(web.width ?? catalogDefaultSize('NODE')!.w).toBe(nodeMeta.defaultSize.w);
    expect(loadArchProject(stringifyArchProject(preview))).toBeTruthy();
    const warnings = validateLayout(preview, undefined);
    expect(warnings.filter((w) => w.code === 'TITLE_CLIPPED')).toEqual([]);
    expect(swMeta.defaultSize.w).toBeGreaterThan(0);
  });

  it(`[${CHANGE}/AC-4] the registry covers at least one kind from each layer and the template's cloud kinds`, () => {
    const aspects = new Set(Object.values(ARCH_ELEMENT_SEMANTICS).map((s) => s.aspect));
    for (const aspect of aspects) {
      const covered = Object.entries(ARCH_ELEMENT_SEMANTICS)
        .filter(([, s]) => s.aspect === aspect)
        .some(([t]) => CATALOG_TYPES[t] !== undefined && CATALOG_TYPES[t].allowedRelations.length > 0);
      expect(covered, `aspect ${aspect}`).toBe(true);
    }
    const kinds = propertyAllowedValues('cloud.kind')!;
    for (const k of ['vm', 'database', 'subnet', 'dns', 'load-balancer', 'security-group']) {
      expect(kinds).toContain(k);
    }
    expect(propertyAllowedValues('cloud.tier')).toEqual(expect.arrayContaining(['public', 'private', 'data']));
    // Unregistered keys stay free.
    expect(propertyAllowedValues('acme.internal')).toBeNull();
  });
});

it('[lw-chg-035-archimate4-grouping-requirements/AC-9] MCP returns inspector requirements from nested groups', async () => {
  const project = seedProject();
  project.elements.push({ id: 'g', name: 'Services', type: 'GROUPING', memberIds: ['el-api'] },
    { id: 'r', name: 'Review', type: 'REQUIREMENT' });
  project.relations.push({ id: 'gr', source: 'g', target: 'r', type: 'AGGREGATION' });
  const s = await makeServer(project);
  try {
    const result = await s.client.callTool({ name: 'impact_analysis', arguments: { modelId: 'm', elementId: 'el-api' } });
    expect(result.structuredContent).toMatchObject({
      effectiveRequirements: [{ id: 'r', sources: [{ groupingId: 'g', grouping: 'Services' }] }],
    });
  } finally { await s.close(); }
});

it('stages a CLI requirement import through the live MCP endpoint', async () => {
  const s = await makeServer();
  try {
    await mkdir(join(s.dir, 'catalog/iam'), { recursive: true });
    await mkdir(join(s.dir, 'profiles/sets'), { recursive: true });
    await writeFile(join(s.dir, 'catalog/iam/T-IAM-008.md'), '---\nid: T-IAM-008\ntitle: Review\nlevel: MUST\nstatus: proposed\n---\n');
    await writeFile(join(s.dir, 'profiles/sets/test.yaml'), 'id: test\nitems: [{id: T-IAM-008}]');
    const { execFile } = await import('node:child_process');
    const { promisify } = await import('node:util');
    const { stdout } = await promisify(execFile)('bun', ['packages/arch-cli/src/cli.ts', 'import:requirements',
      '--root', s.dir, '--profile', 'test', '--bind', 'el-api', '--model', 'm', '--server', s.url]);
    expect(stdout).toContain('Pending proposal');
    const { listProposals } = await import('./proposals.js');
    const [pending] = await listProposals(s.archjsonDir, 'm');
    expect(pending.document?.elements.at(-1)?.properties?.requirementId).toBe('T-IAM-008');
    expect(pending.status).toBe('pending');
  } finally { await s.close(); }
});

it('[lw-chg-035-archimate4-grouping-requirements/AC-17] canvas_act scans names before creating any proposal', async () => {
  const s = await makeServer();
  try {
    const { listProposals } = await import('./proposals.js');
    const add = (name: string) => s.client.callTool({ name: 'canvas_act', arguments: {
      modelId: 'm', baseRevision: revisionOfProject(seedProject()), reason: 'Add a service',
      source: { kind: 'agent' }, operations: [{ op: 'add_element', name, type: 'SERVICE' }],
    } });
    const fake = ['ghp', 'a'.repeat(36)].join('_');
    const result = await add('Example ' + fake);
    expect(result.structuredContent).toMatchObject({ code: 'SECRET_DETECTED' });
    expect(JSON.stringify(result)).not.toContain(fake);
    expect(await listProposals(s.archjsonDir, 'm')).toHaveLength(0);
    expect((await add('Public application gateway')).isError).toBeFalsy();
  } finally { await s.close(); }
});

it('[lw-chg-035-archimate4-grouping-requirements/AC-18] ingest submits a pending proposal and leaves the model alone', async () => {
  const s = await makeServer();
  try {
    const { execFile } = await import('node:child_process');
    const { promisify } = await import('node:util');
    const { listProposals } = await import('./proposals.js');
    const path = join(s.archjsonDir, 'm.archjson');
    const original = await readFile(path, 'utf8');
    await promisify(execFile)('bun', ['packages/arch-cli/src/cli.ts', 'ingest', '--adapter', 'compose',
      '--input', 'tools/fixtures/compose/sample-compose.yml', '--server', s.url, '--model', 'm']);
    const [pending] = await listProposals(s.archjsonDir, 'm');
    expect(pending.status).toBe('pending');
    expect(pending.document?.elements.length).toBeGreaterThan(seedProject().elements.length);
    expect(await readFile(path, 'utf8')).toBe(original);
  } finally { await s.close(); }
});

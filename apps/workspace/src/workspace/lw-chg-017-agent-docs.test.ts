// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-017-agent-docs-and-conformance, agent-docs scenarios over the
 * Streamable HTTP transport:
 *   AC-1: every tool name from tools/list appears in docs/agents.md;
 *   AC-2: the README MCP section states the preview stand is throwaway and
 *         how to keep a workspace;
 *   AC-4: render_png returns a non-empty PNG of one view.
 * Every test title carries [lw-chg-017-agent-docs-and-conformance/AC-n].
 */
import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/server/validators/ajv';
import { createAuthProvider, createPolicyEngine } from '@linked-workspace/arch-access';
import { parseArchProjectValue, stringifyArchProject } from '@linked-workspace/arch-core';
import { AuditLog } from './audit.js';
import { createCanvasHttpHandler, type CanvasMcpDeps } from './mcp.js';

const CHANGE = 'lw-chg-017-agent-docs-and-conformance';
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

type Fixture = { dir: string; deps: CanvasMcpDeps };

async function makeFixture(): Promise<Fixture> {
  const dir = await mkdtemp(join(tmpdir(), 'lw-017-'));
  const archjsonDir = join(dir, 'archjson');
  const pagesDir = join(dir, 'pages');
  await mkdir(archjsonDir, { recursive: true });
  await mkdir(pagesDir, { recursive: true });
  await writeFile(join(archjsonDir, 'fixture.archjson'), stringifyArchProject(seedModel()), 'utf8');
  const deps: CanvasMcpDeps = {
    archjsonDir,
    pagesDir,
    auth: createAuthProvider({ mode: 'no-auth' }),
    policy: createPolicyEngine({ mode: 'allow-all' }),
    audit: new AuditLog(dir),
    fontsDir: join(REPO_ROOT, 'apps/workspace/public/fonts'),
  };
  return { dir, deps };
}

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
    close: () => new Promise<void>((resolveClose) => server.close(() => resolveClose())),
  };
}

async function httpClient(port: number): Promise<Client> {
  const client = new Client({ name: 'lw-test-client', version: '1.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never);
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`)));
  return client;
}

const ajvProvider = new AjvJsonSchemaValidator();
function validateAgainst(schema: Record<string, unknown>, value: unknown): string | null {
  const r = ajvProvider.getValidator(schema as never)(value) as { valid: boolean; errorMessage?: string };
  return r.valid ? null : r.errorMessage ?? 'invalid';
}

describe(`${CHANGE} agent docs and render_png`, () => {
  it(`[${CHANGE}/AC-3] the unconfigured agent state names the settings and links to docs/agents.md`, async () => {
    const html = await readFile(join(REPO_ROOT, 'apps/workspace/public/index.html'), 'utf8');
    const block = html.match(/<div id="agent-disabled"[\s\S]*?<\/div>/)?.[0] ?? '';
    expect(block, '#agent-disabled block').not.toBe('');
    const link = block.match(/<a [^>]*id="agent-docs-link"[^>]*>/)?.[0] ?? '';
    expect(link, 'docs link inside #agent-disabled').not.toBe('');
    expect(link).toContain('docs/agents.md');
    expect(link).toContain('data-i18n="agent.docsLink"');
    for (const loc of ['en', 'ru', 'zh-CN']) {
      const strings = JSON.parse(await readFile(join(REPO_ROOT, `apps/workspace/public/i18n/${loc}/strings.json`), 'utf8')) as Record<string, string>;
      expect(strings['agent.unconfigured'], `${loc} agent.unconfigured`).toContain('AGENT_MODEL');
      expect(strings['agent.unconfigured'], `${loc} agent.unconfigured`).toContain('AGENT_BASE_URL');
      expect(strings['agent.unconfigured'], `${loc} agent.unconfigured`).toContain('AGENT_API_KEY');
      expect(strings['agent.docsLink'], `${loc} agent.docsLink`).toContain('docs/agents.md');
    }
  });

  it('[lw-chg-017-agent-docs-and-conformance/AC-2] the README MCP section states the preview stand is throwaway and how to keep a workspace', async () => {
    const readme = await readFile(join(REPO_ROOT, 'README.md'), 'utf8');
    expect(readme).toContain('throwaway data directory');
    expect(readme).toContain('nothing in it survives a restart');
    // How to keep a workspace: persistent DATA_DIR or --workspace.
    expect(readme).toMatch(/persistent `DATA_DIR`/);
    expect(readme).toContain('--workspace');
  });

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

  it(`[${CHANGE}/AC-1] every tool name from tools/list appears in docs/agents.md`, async () => {
    const client = await httpClient(http.port);
    try {
      const tools = await client.listTools();
      const names = tools.tools.map((t) => t.name);
      expect(names.length).toBeGreaterThanOrEqual(8);
      const doc = await readFile(join(REPO_ROOT, 'docs/agents.md'), 'utf8');
      for (const name of names) {
        expect(doc.includes(`\`${name}\``), `docs/agents.md must name the tool \`${name}\``).toBe(true);
      }
    } finally {
      await client.close();
    }
  });

  it(`[${CHANGE}/AC-4] render_png returns a non-empty PNG of one view`, async () => {
    const client = await httpClient(http.port);
    try {
      const result = await client.callTool({ name: 'render_png', arguments: { modelId: 'fixture', viewId: 'default' } });
      expect(result.isError).toBeFalsy();
      const content = result.content as { type: string; data?: string; mimeType?: string; text?: string }[];
      const image = content.find((c) => c.type === 'image');
      expect(image, 'an image content item').toBeDefined();
      expect(image!.mimeType).toBe('image/png');
      const png = Buffer.from(image!.data!, 'base64');
      expect(png.length).toBeGreaterThan(8);
      // PNG signature
      expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const structured = result.structuredContent as Record<string, unknown>;
      expect(structured.modelId).toBe('fixture');
      expect(structured.viewId).toBe('default');
      expect(structured.bytes).toBe(png.length);
      expect(structured.sha256).toBe(`sha256:${createHash('sha256').update(png).digest('hex')}`);
      // The structured output matches the published schema.
      const schema = JSON.parse(await readFile(join(REPO_ROOT, 'schemas/mcp/render-png-output.json'), 'utf8')) as Record<string, unknown>;
      expect(validateAgainst(schema, structured)).toBeNull();

      // Unknown model and unknown view answer in the one error shape.
      const noModel = await client.callTool({ name: 'render_png', arguments: { modelId: 'nope' } });
      expect(noModel.isError).toBe(true);
      expect((noModel.structuredContent as { code?: string }).code).toBe('MODEL_NOT_FOUND');
      const noView = await client.callTool({ name: 'render_png', arguments: { modelId: 'fixture', viewId: 'nope' } });
      expect(noView.isError).toBe(true);
      expect((noView.structuredContent as { code?: string }).code).toBe('NOT_FOUND');
    } finally {
      await client.close();
    }
  });
});

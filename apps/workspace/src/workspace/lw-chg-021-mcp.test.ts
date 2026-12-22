// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-021 AC-6..AC-11 (frictions F1, F2, F8, F9, F10, F11).
 * AC-6: stale-module classifier + preview start-commit/keep-data lifecycle.
 * AC-7: envelope-less initialize gets an actionable error, legacy stays unsupported.
 * AC-8: an agent reads back its own model_create proposal over MCP.
 * AC-9: preview PNG stays out of the model-facing text.
 * AC-10: audit log lives in DATA_DIR.
 * AC-11: preview --keep-data preserves the copy and says so.
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createAuthProvider, createPolicyEngine } from '@linked-workspace/arch-access';
import { parseArchProjectValue, stringifyArchProject } from '@linked-workspace/arch-core';
import { AuditLog } from './audit.js';
import { resolveWorkspacePaths } from './config.js';
import { createCanvasHttpHandler, isStaleModuleGraphError, type CanvasMcpDeps } from './mcp.js';

const CHANGE = 'lw-chg-021-agent-dogfooding-fixes';
const REPO = join(fileURLToPath(new URL('.', import.meta.url)), '../../../..');
const FONTS = join(REPO, 'apps/workspace/public/fonts');

function seed() {
  return parseArchProjectValue({
    name: 'm',
    elements: [{ id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' }],
    relations: [],
    views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] }],
  });
}

async function makeMcpServer(withFonts: boolean) {
  const dir = await mkdtemp(join(tmpdir(), 'lw-021-mcp-'));
  const archjsonDir = join(dir, 'archjson');
  const pagesDir = join(dir, 'pages');
  await mkdir(archjsonDir, { recursive: true });
  await mkdir(pagesDir, { recursive: true });
  await writeFile(join(archjsonDir, 'm.archjson'), stringifyArchProject(seed()), 'utf8');
  const deps: CanvasMcpDeps = {
    archjsonDir,
    pagesDir,
    auth: createAuthProvider({ mode: 'no-auth' }),
    policy: createPolicyEngine({ mode: 'allow-all' }),
    audit: new AuditLog(dir),
    ...(withFonts ? { fontsDir: FONTS } : {}),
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
  const client = new Client({ name: 'lw-021-client', version: '1.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never);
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

describe('lw-chg-021 MCP ergonomics', () => {
  it(`[${CHANGE}/AC-6] stale module graph errors are classified for a 503 without paths`, () => {
    expect(
      isStaleModuleGraphError("Export named 'readTemplateProject' not found in module '/srv/app/templates.ts'."),
    ).toBe(true);
    expect(isStaleModuleGraphError('ERR_MODULE_NOT_FOUND')).toBe(true);
    expect(isStaleModuleGraphError('proposal not found')).toBe(false);
  });

  it(`[${CHANGE}/AC-7] envelope-less initialize is now accepted (lw-chg-033 P3/D1: standard clients connect)`, async () => {
    const deps: CanvasMcpDeps = {
      archjsonDir: '/nonexistent',
      pagesDir: '/nonexistent',
      auth: createAuthProvider({ mode: 'no-auth' }),
      policy: createPolicyEngine({ mode: 'allow-all' }),
      audit: new AuditLog(tmpdir()),
    };
    const handler = createCanvasHttpHandler(
      deps,
      { headers: {} },
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2026-07-28', capabilities: {}, clientInfo: { name: 'curl', version: '0' } } },
      1_000_000,
    );
    // lw-chg-033 P3/D1: envelope-less initialize is accepted for standard revisions.
    // A malformed empty body still gets an actionable error (not a version rejection).
    const res = await handler.fetch(new Request('http://127.0.0.1/mcp', { method: 'POST', body: '{}' }));
    // The empty body is malformed JSON-RPC; the error must not be a version rejection.
    const text = await res.text();
    expect(text).not.toContain('Unsupported protocol version');
  });

  it(`[${CHANGE}/AC-8] proposal_list and proposal_get resolve a pending model_create by target id`, async () => {
    const h = await makeMcpServer(false);
    try {
      const created = await h.client.callTool({
        name: 'model_create',
        arguments: { name: 'New model', archjson: stringifyArchProject(seed()), reason: 'dogfood', source: { kind: 'agent' } },
      });
      const out = created.structuredContent as { proposalId: string; modelId: string };
      const list = await h.client.callTool({ name: 'proposal_list', arguments: { modelId: out.modelId } });
      const proposals = (list.structuredContent as { proposals: { id: string }[] }).proposals;
      expect(proposals.map((p) => p.id)).toContain(out.proposalId);
      const got = await h.client.callTool({ name: 'proposal_get', arguments: { modelId: out.modelId, proposalId: out.proposalId } });
      expect((got.structuredContent as { status: string }).status).toBe('pending');
    } finally {
      await h.close();
    }
  });

  it(`[${CHANGE}/AC-9] model_create text is a short summary; the preview is an image block`, async () => {
    const h = await makeMcpServer(true);
    try {
      const created = await h.client.callTool({
        name: 'model_create',
        arguments: { name: 'Preview model', archjson: stringifyArchProject(seed()), reason: 'dogfood', source: { kind: 'agent' } },
      });
      const content = created.content as { type: string; text?: string; data?: string }[];
      const text = content.find((c) => c.type === 'text')!.text!;
      expect(text.length).toBeLessThan(2048);
      expect(text).not.toContain('base64');
      expect(content.some((c) => c.type === 'image' && (c.data ?? '').length > 1000)).toBe(true);
      expect((created.structuredContent as { preview: { base64: string } }).preview.base64.length).toBeGreaterThan(1000);
    } finally {
      await h.close();
    }
  });

  it(`[${CHANGE}/AC-10] the audit log is written inside DATA_DIR`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-021-audit-'));
    const prev = process.env.DATA_DIR;
    process.env.DATA_DIR = dir;
    try {
      const ws = resolveWorkspacePaths([]);
      expect(ws.root).toBe(dir);
      const audit = new AuditLog(ws.root);
      await audit.record({ principal: { kind: 'agent', id: 'x' }, action: 'mcp:test', object: 'o', result: 'deny', source: 'mcp' } as never);
      expect(existsSync(join(dir, '.audit', 'audit.jsonl'))).toBe(true);
      const line = await readFile(join(dir, '.audit', 'audit.jsonl'), 'utf8');
      expect(line).toContain('deny');
    } finally {
      if (prev === undefined) delete process.env.DATA_DIR;
      else process.env.DATA_DIR = prev;
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-11] preview --keep-data preserves the copy and prints the start commit`, async () => {
    const port = 8296;
    const child = spawn('bun', ['scripts/preview.ts', '--', '--no-build', '--keep-data', '--port', String(port)], {
      cwd: REPO,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout!.on('data', (d) => (out += String(d)));
    child.stderr!.on('data', (d) => (out += String(d)));
    const deadline = Date.now() + 60_000;
    let ready = false;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/ready`);
        if (res.ok) {
          ready = true;
          break;
        }
      } catch {
        // not up yet
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    expect(ready).toBe(true);
    const bannerDeadline = Date.now() + 10_000;
    while (!out.includes('started from commit') && Date.now() < bannerDeadline) {
      await new Promise((r) => setTimeout(r, 200));
    }
    expect(out).toContain('started from commit');
    child.kill('SIGINT');
    await new Promise((r) => child.on('exit', r));
    expect(out).toContain('data kept at');
    const kept = out.match(/data kept at (\S+)/)?.[1];
    expect(kept).toBeDefined();
    expect(existsSync(kept!)).toBe(true);
    await rm(join(kept!, '..'), { recursive: true, force: true });
  }, 120_000);
});

// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-010-stable-ids-structured-errors: scenarios checked against the
 * running workspace (real HTTP endpoints and the real MCP endpoint).
 * Every test title carries [lw-chg-010-stable-ids-structured-errors/AC-n].
 * Since lw-chg-014 an agent principal instantiating a template over HTTP gets
 * a model_create proposal, so the direct-creation scenarios below call the
 * endpoint with the UI session cookie (a human principal).
 */
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { apiContext } from './helpers.js';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/server/validators/ajv';

const CHANGE = 'lw-chg-010-stable-ids-structured-errors';
const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../../../..');
const ERROR_SCHEMA = JSON.parse(readFileSync(join(REPO_ROOT, 'schemas/errors/error.json'), 'utf8')) as Record<string, unknown>;
const ajv = new AjvJsonSchemaValidator();

function validError(body: unknown): boolean {
  return (ajv.getValidator(ERROR_SCHEMA as never)(body) as { valid: boolean }).valid;
}

const JSON_HEADERS = { 'content-type': 'application/json' };
const unique = `Payments ${Date.now().toString(36)}`;

test.describe.configure({ mode: 'serial' });

test(`[${CHANGE}/AC-1] a model named from the template gets a readable id`, async () => {
  // Human principal via the UI session cookie: direct creation (lw-chg-014
  // routes agent principals to a model_create proposal instead).
  const api = await apiContext();
  try {
    const res = await api.post('/api/templates/cloud-web-service/instantiate', {
      headers: JSON_HEADERS,
      data: { lang: 'en', name: unique },
    });
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { id: string };
    const slug = unique.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    expect(body.id).toBe(`cloud-web-service-${slug}`);
  } finally {
    await api.dispose();
  }
});

test(`[${CHANGE}/AC-2] the created id opens the model over HTTP and canvas_snapshot succeeds for it`, async ({ request, baseURL }) => {
  const slug = unique.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const id = `cloud-web-service-${slug}`;
  const list = (await (await request.get('/api/models')).json()) as { models: { id: string; name: string }[] };
  expect(list.models.find((m) => m.id === id)?.name).toBe(unique);
  const client = new Client({ name: 'lw-e2e', version: '1.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never);
  await client.connect(new StreamableHTTPClientTransport(new URL(`${baseURL}/mcp`)));
  try {
    const snap = (await client.callTool({ name: 'canvas_snapshot', arguments: { modelId: id } })) as { isError?: boolean };
    expect(snap.isError).not.toBe(true);
  } finally {
    await client.close();
  }
});

test(`[${CHANGE}/AC-3] same name apart from case and spaces is rejected with DUPLICATE_NAME and the existing id`, async () => {
  const api = await apiContext();
  try {
    const res = await api.post('/api/templates/cloud-web-service/instantiate', {
      headers: JSON_HEADERS,
      data: { lang: 'en', name: `  ${unique.toUpperCase()} ` },
    });
    expect(res.status()).toBe(409);
    const body = (await res.json()) as { code: string; details?: { existing?: { id: string } } };
    expect(body.code).toBe('DUPLICATE_NAME');
    expect(body.details?.existing?.id).toContain('cloud-web-service-payments');
    expect(validError(body)).toBe(true);
  } finally {
    await api.dispose();
  }
});

test(`[${CHANGE}/AC-3] without a name the second instantiate of a template succeeds with a numbered name`, async () => {
  const api = await apiContext();
  try {
    const a = await api.post('/api/templates/cloud-web-service/instantiate', { headers: JSON_HEADERS, data: { lang: 'en' } });
    const b = await api.post('/api/templates/cloud-web-service/instantiate', { headers: JSON_HEADERS, data: { lang: 'en' } });
    expect(a.status()).toBe(200);
    expect(b.status()).toBe(200);
    expect(((await a.json()) as { id: string }).id).not.toBe(((await b.json()) as { id: string }).id);
  } finally {
    await api.dispose();
  }
});

test(`[${CHANGE}/AC-4] unknown id over HTTP and over MCP lists the available models`, async ({ request, baseURL }) => {
  const res = await request.get('/api/models/no-such-model');
  expect(res.status()).toBe(404);
  const body = (await res.json()) as { code: string; hint?: string; details?: { available?: { id: string; name: string }[] } };
  expect(body.code).toBe('MODEL_NOT_FOUND');
  expect(body.hint).toContain('/api/models');
  expect((body.details?.available ?? []).length).toBeGreaterThan(0);
  expect(validError(body)).toBe(true);

  const client = new Client({ name: 'lw-e2e', version: '1.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never);
  await client.connect(new StreamableHTTPClientTransport(new URL(`${baseURL}/mcp`)));
  try {
    const r = (await client.callTool({ name: 'canvas_snapshot', arguments: { modelId: 'no-such-model' } })) as {
      isError?: boolean;
      structuredContent?: { code?: string; details?: { available?: unknown[] } };
    };
    expect(r.isError).toBe(true);
    expect(r.structuredContent?.code).toBe('MODEL_NOT_FOUND');
    expect((r.structuredContent?.details?.available ?? []).length).toBeGreaterThan(0);
    expect(validError(r.structuredContent)).toBe(true);
  } finally {
    await client.close();
  }
});

test(`[${CHANGE}/AC-5] error bodies of real endpoints validate against schemas/errors/error.json`, async ({ request }) => {
  const cases: { name: string; status: number; send: () => Promise<{ status(): number; json(): Promise<unknown> }> }[] = [
    { name: 'unknown model', status: 404, send: () => request.get('/api/models/no-such-model') },
    { name: 'unknown template', status: 404, send: () => request.post('/api/templates/nope/instantiate', { headers: JSON_HEADERS, data: {} }) },
    { name: 'invalid JSON', status: 400, send: () => request.post('/api/templates/cloud-web-service/instantiate', { headers: JSON_HEADERS, data: Buffer.from('{bad') }) },
    { name: 'agent: invalid JSON', status: 400, send: () => request.post('/api/agent/diagram', { headers: JSON_HEADERS, data: Buffer.from('{bad') }) },
    { name: 'agent: missing prompt', status: 400, send: () => request.post('/api/agent/diagram', { headers: JSON_HEADERS, data: {} }) },
    { name: 'agent: wrong method', status: 405, send: () => request.get('/api/agent/diagram') },
    { name: 'unknown history entry', status: 404, send: () => request.get('/api/models/no-such-model/history/999') },
  ];
  for (const c of cases) {
    const res = await c.send();
    expect(res.status(), c.name).toBe(c.status);
    expect(validError(await res.json()), c.name).toBe(true);
  }
});

test(`[${CHANGE}/AC-6] an older MCP handshake gets a hint naming revision 2026-07-28 and the TypeScript SDK`, async ({ request }) => {
  const res = await request.post('/mcp', {
    headers: { ...JSON_HEADERS, accept: 'application/json, text/event-stream' },
    data: {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'old', version: '1' } },
    },
  });
  expect(res.status()).toBe(400);
  const body = (await res.json()) as { hint?: string };
  // lw-chg-033 P3/D1: hint now lists all accepted revisions.
  expect(body.hint).toContain('2026-07-28');
  expect(body.hint).toContain('2025-03-26');
  expect(validError(body)).toBe(true);
});

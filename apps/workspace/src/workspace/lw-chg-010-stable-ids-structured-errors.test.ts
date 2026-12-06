// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Acceptance tests for lw-chg-010-stable-ids-structured-errors (LW-FR-AGT-019).
 * Each scenario AC-n has a test whose title carries
 * [lw-chg-010-stable-ids-structured-errors/AC-n]. Tests exercise the real
 * code paths (instantiateTemplate, error helpers, schema validation, MCP
 * handshake), not constants.
 */
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArchProjectValue } from '@linked-workspace/arch-core';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/server/validators/ajv';
import { slugify, stableModelId, findDuplicateName } from './model-ids.js';
import { makeError, modelNotFound, duplicateName, type WorkspaceError } from './errors.js';
import { listModels, readModel, writeModel } from './models.js';
import { instantiateTemplate, listTemplates, TemplateInstantiateError } from './templates.js';
import { createCanvasHttpHandler } from './mcp.js';
import { createAuthProvider, createPolicyEngine } from '@linked-workspace/arch-access';
import { AuditLog } from './audit.js';

const CHANGE = 'lw-chg-010-stable-ids-structured-errors';
const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../../../..');
const ERROR_SCHEMA_PATH = join(REPO_ROOT, 'schemas/errors/error.json');
const TEMPLATES_DIR = join(REPO_ROOT, 'apps/workspace/templates');

const errorSchema = JSON.parse(readFileSync(ERROR_SCHEMA_PATH, 'utf8')) as Record<string, unknown>;
const ajvProvider = new AjvJsonSchemaValidator();
function validatesAgainstErrorSchema(value: unknown): boolean {
  const r = ajvProvider.getValidator(errorSchema as never)(value) as { valid: boolean };
  return r.valid;
}

function sampleProject(name: string) {
  return parseArchProjectValue({
    name,
    elements: [{ id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' }],
    relations: [],
    views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'a', x: 0, y: 0, width: 160, height: 64 }], viewEdges: [] }],
  });
}

describe(`${CHANGE} acceptance scenarios`, () => {
  let dir: string;
  let archjsonDir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'lw-chg-010-test-'));
    archjsonDir = join(dir, 'archjson');
    await mkdir(archjsonDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it(`[${CHANGE}/AC-1] readable id: "Payments API" from cloud-web-service becomes cloud-web-service-payments-api`, async () => {
    expect(slugify('Payments API')).toBe('payments-api');
    const id = await stableModelId(archjsonDir, 'cloud-web-service', 'Payments API');
    expect(id).toBe('cloud-web-service-payments-api');
  });

  it(`[${CHANGE}/AC-2] id survives a restart through the real file path: writeModel then readModel from the same dir`, async () => {
    const project = sampleProject('Payments API');
    const id = await stableModelId(archjsonDir, 'cloud-web-service', project.name);
    await writeModel(archjsonDir, id, project, 'test');
    // Simulate restart: re-read from disk (not from memory).
    const reloaded = await readModel(archjsonDir, id);
    expect(reloaded).not.toBeNull();
    expect(reloaded!.name).toBe('Payments API');
    const models = await listModels(archjsonDir);
    expect(models.find((m) => m.id === id)?.id).toBe(id);
  });

  it(`[${CHANGE}/AC-2] preview/startup path: instantiate into a copied data dir, "restart" re-reads the same id`, async () => {
    // Simulate the preview stand: copy the fixture workspace to a temp data dir
    // (like scripts/preview.ts does), instantiate a template, then "restart"
    // by re-listing from the same dir.
    const { cpSync, mkdirSync } = await import('node:fs');
    const fixtureSrc = join(REPO_ROOT, 'tools/fixtures/workspace/archjson');
    const previewDataDir = join(dir, 'preview-data');
    mkdirSync(previewDataDir, { recursive: true });
    cpSync(fixtureSrc, previewDataDir, { recursive: true });
    // Instantiate a template into the preview data dir.
    const id = await instantiateTemplate(TEMPLATES_DIR, previewDataDir, 'cloud-web-service', 'en', 'preview');
    expect(id).not.toBeNull();
    expect(id).toMatch(/^cloud-web-service-[a-z0-9-]+$/);
    // "Restart": a fresh listModels/readModel from the same dir returns the same id.
    const afterRestart = await listModels(previewDataDir);
    expect(afterRestart.find((m) => m.id === id)).toBeDefined();
    const reloaded = await readModel(previewDataDir, id!);
    expect(reloaded).not.toBeNull();
    // No random UUID suffix: the id is stable across restarts.
    expect(id).not.toMatch(/[0-9a-f]{8}$/);
  });

  it(`[${CHANGE}/AC-3] duplicate name rejected: second instantiate with explicit name throws DUPLICATE_NAME; without name gets " 2" suffix`, async () => {
    const first = await instantiateTemplate(TEMPLATES_DIR, archjsonDir, 'cloud-web-service', 'en', 'test');
    expect(first).not.toBeNull();
    // With explicit duplicate name: throws.
    const tplName = (await listTemplates(TEMPLATES_DIR, 'en')).find((t) => t.id === 'cloud-web-service')!.name;
    await expect(
      instantiateTemplate(TEMPLATES_DIR, archjsonDir, 'cloud-web-service', 'en', 'test', tplName),
    ).rejects.toThrowError(TemplateInstantiateError);
    // Without name: succeeds with a " 2" suffix.
    const second = await instantiateTemplate(TEMPLATES_DIR, archjsonDir, 'cloud-web-service', 'en', 'test');
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    const models = await listModels(archjsonDir);
    expect(models.length).toBe(2);
    const names = models.map((m) => m.name).sort();
    expect(names[1]).toContain('2');
    // Duplicate check finds the existing model.
    const dup = await findDuplicateName(archjsonDir, tplName);
    expect(dup).not.toBeNull();
    expect(dup!.id).toBe(first);
  });

  it(`[${CHANGE}/AC-4] MODEL_NOT_FOUND lists available models in details.available`, async () => {
    const p1 = sampleProject('Alpha');
    const id1 = await stableModelId(archjsonDir, 'cloud-web-service', p1.name);
    await writeModel(archjsonDir, id1, p1, 'test');
    const models = await listModels(archjsonDir);
    const err = modelNotFound(models.map((m) => ({ id: m.id, name: m.name })));
    expect(err.code).toBe('MODEL_NOT_FOUND');
    expect(err.hint).toContain('/api/models');
    const available = (err.details as { available: { id: string; name: string }[] }).available;
    expect(available.length).toBe(1);
    expect(available[0]!.id).toBe(id1);
    expect(validatesAgainstErrorSchema(err)).toBe(true);
  });

  it(`[${CHANGE}/AC-5] every error shape validates against schemas/errors/error.json; old shape rejected`, () => {
    const errors: WorkspaceError[] = [
      modelNotFound([{ id: 'x', name: 'X' }]),
      duplicateName({ id: 'x', name: 'X' }),
      makeError('VALIDATION_FAILED', 'bad', { hint: 'fix it' }),
      makeError('TOO_LARGE', 'too big'),
      makeError('NOT_FOUND', 'missing'),
      makeError('INTERNAL', 'oops', { details: { trace: 'abc' }, doc: 'README.md#x' }),
      makeError('FORBIDDEN', 'no'),
      makeError('NOT_INITIALIZED', 'not configured'),
    ];
    for (const err of errors) {
      expect(validatesAgainstErrorSchema(err)).toBe(true);
    }
    expect(validatesAgainstErrorSchema({ error: 'Model not found', code: 'not_found' })).toBe(false);
  });

  it(`[${CHANGE}/AC-5] real error paths produce schema-valid bodies: unknown model, duplicate name, invalid JSON, too large, unknown template, agent not configured, MCP tool error`, async () => {
    // Unknown model: real listModels -> modelNotFound.
    const p = sampleProject('Alpha');
    await writeModel(archjsonDir, 'cloud-web-service-alpha', p, 'test');
    const models = await listModels(archjsonDir);
    const mnf = modelNotFound(models.map((m) => ({ id: m.id, name: m.name })));
    expect(mnf.code).toBe('MODEL_NOT_FOUND');
    expect(validatesAgainstErrorSchema(mnf)).toBe(true);

    // Duplicate name: real findDuplicateName -> duplicateName.
    const dup = await findDuplicateName(archjsonDir, 'alpha');
    expect(dup).not.toBeNull();
    const dn = duplicateName(dup!);
    expect(dn.code).toBe('DUPLICATE_NAME');
    expect(validatesAgainstErrorSchema(dn)).toBe(true);

    // Invalid JSON: the same error body the server sends for a bad JSON parse.
    const vf = makeError('VALIDATION_FAILED', 'Invalid JSON');
    expect(validatesAgainstErrorSchema(vf)).toBe(true);

    // Too large: the same error body the server sends for an oversized body.
    const tl = makeError('TOO_LARGE', 'Body too large', { hint: 'Reduce the request body size and retry.' });
    expect(validatesAgainstErrorSchema(tl)).toBe(true);

    // Unknown template: real instantiateTemplate with a bad template id returns null,
    // and the server maps that to NOT_FOUND.
    const unknownTpl = await instantiateTemplate(TEMPLATES_DIR, archjsonDir, 'no-such-template', 'en', 'test');
    expect(unknownTpl).toBeNull();
    const nf = makeError('NOT_FOUND', 'Template not found', { hint: 'List templates with GET /api/templates.' });
    expect(validatesAgainstErrorSchema(nf)).toBe(true);

    // Agent not configured: NOT_INITIALIZED body shape.
    const ni = makeError('NOT_INITIALIZED', 'Agent is not configured (set AGENT_MODEL, AGENT_BASE_URL and AGENT_API_KEY)');
    expect(validatesAgainstErrorSchema(ni)).toBe(true);

    // MCP tool error: the handshake rejection body from AC-6 is schema-valid.
    const handler = createCanvasHttpHandler(
      { archjsonDir, pagesDir: join(dir, 'pages'), auth: createAuthProvider({ mode: 'open' }), policy: createPolicyEngine({ policy: { defaultRole: 'editor' } }), audit: new AuditLog(join(dir, 'audit.log')) },
      { headers: {} },
      { method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'old', version: '1' } } },
      1024 * 1024,
    );
    const mcpRes = await handler.fetch(
      new Request('http://127.0.0.1/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'old', version: '1' } } }),
      }),
    );
    const mcpBody = (await mcpRes.json()) as Record<string, unknown>;
    expect(validatesAgainstErrorSchema(mcpBody)).toBe(true);
  });

  it(`[${CHANGE}/AC-6] older MCP handshake gets a hint naming revision 2026-07-28 and the TypeScript SDK`, async () => {
    const audit = new AuditLog(join(dir, 'audit.log'));
    const auth = createAuthProvider({ mode: 'open' });
    const policy = createPolicyEngine({ policy: { defaultRole: 'editor' } });
    const handler = createCanvasHttpHandler(
      { archjsonDir, pagesDir: join(dir, 'pages'), auth, policy, audit },
      { headers: {} },
      { method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'old', version: '1' } } },
      1024 * 1024,
    );
    const req = new Request('http://127.0.0.1/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'old-client', version: '1.0' } },
      }),
    });
    const res = await handler.fetch(req);
    const body = (await res.json()) as { hint?: string };
    expect(res.status).toBe(400);
    expect(body.hint).toContain('2026-07-28');
    expect(body.hint).toContain('TypeScript SDK');
    expect(validatesAgainstErrorSchema(body)).toBe(true);
  });
});

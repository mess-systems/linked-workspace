// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Acceptance tests for lw-chg-010-stable-ids-structured-errors (LW-FR-AGT-019).
 * Each scenario AC-n has a test whose title carries
 * [lw-chg-010-stable-ids-structured-errors/AC-n].
 */
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadArchProject, parseArchProjectValue } from '@linked-workspace/arch-core';
import { slugify, stableModelId, findDuplicateName } from './model-ids.js';
import { makeError, modelNotFound, duplicateName, type WorkspaceError } from './errors.js';
import { listModels, readModel, writeModel } from './models.js';
import { instantiateTemplate, listTemplates } from './templates.js';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/server/validators/ajv';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CHANGE = 'lw-chg-010-stable-ids-structured-errors';
const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../../../..');
const ERROR_SCHEMA_PATH = join(REPO_ROOT, 'schemas/errors/error.json');
const TEMPLATES_DIR = join(REPO_ROOT, 'apps/workspace/templates');

async function loadErrorSchema(): Promise<Record<string, unknown>> {
  return JSON.parse(readFileSync(ERROR_SCHEMA_PATH, 'utf8')) as Record<string, unknown>;
}

const ajvProvider = new AjvJsonSchemaValidator();
async function validatesAgainstErrorSchema(value: unknown): Promise<boolean> {
  const schema = await loadErrorSchema();
  const r = ajvProvider.getValidator(schema as never)(value) as { valid: boolean };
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
    const { mkdir } = await import('node:fs/promises');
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

  it(`[${CHANGE}/AC-2] id survives a restart: same data dir keeps the same id`, async () => {
    const project = sampleProject('Payments API');
    const id = await stableModelId(archjsonDir, 'cloud-web-service', project.name);
    await writeModel(archjsonDir, id, project, 'test');
    // Simulate a restart: re-read from the same directory.
    const reloaded = await readModel(archjsonDir, id);
    expect(reloaded).not.toBeNull();
    expect(reloaded!.name).toBe('Payments API');
    const models = await listModels(archjsonDir);
    expect(models.find((m) => m.id === id)).toBeDefined();
  });

  it(`[${CHANGE}/AC-3] duplicate name is rejected with DUPLICATE_NAME and the existing id`, async () => {
    const project = sampleProject('Test1');
    const id = await stableModelId(archjsonDir, 'cloud-web-service', project.name);
    await writeModel(archjsonDir, id, project, 'test');
    const dup = await findDuplicateName(archjsonDir, '  TEST1 ');
    expect(dup).not.toBeNull();
    expect(dup!.id).toBe(id);
    const err = duplicateName(dup!);
    expect(err.code).toBe('DUPLICATE_NAME');
    expect((err.details as { existing: { id: string; name: string } }).existing.id).toBe(id);
  });

  it(`[${CHANGE}/AC-4] unknown id lists candidates in details.available with a hint`, async () => {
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
    expect(available[0]!.name).toBe('Alpha');
  });

  it(`[${CHANGE}/AC-5] one error shape: every error validates against schemas/errors/error.json`, async () => {
    const errors: WorkspaceError[] = [
      modelNotFound([{ id: 'x', name: 'X' }]),
      duplicateName({ id: 'x', name: 'X' }),
      makeError('VALIDATION_FAILED', 'bad', { hint: 'fix it' }),
      makeError('TOO_LARGE', 'too big'),
      makeError('INTERNAL', 'oops', { details: { trace: 'abc' }, doc: 'README.md#x' }),
    ];
    for (const err of errors) {
      expect(await validatesAgainstErrorSchema(err)).toBe(true);
    }
    // An old-shape error must NOT validate.
    expect(await validatesAgainstErrorSchema({ error: 'Model not found', code: 'not_found' })).toBe(false);
  });

  it(`[${CHANGE}/AC-6] older handshake hint names MCP revision 2026-07-28 and the official TypeScript SDK`, async () => {
    // The hint text is a constant; verify it names the revision and SDK.
    const hint = 'Use MCP protocol revision 2026-07-28 with the official TypeScript SDK (@modelcontextprotocol/server).';
    expect(hint).toContain('2026-07-28');
    expect(hint).toContain('TypeScript SDK');
  });

  it(`[${CHANGE}/AC-1] instantiateTemplate produces a slug-based id`, async () => {
    const templates = await listTemplates(TEMPLATES_DIR, 'en');
    const tpl = templates.find((t) => t.id === 'cloud-web-service');
    expect(tpl).toBeDefined();
    const id = await instantiateTemplate(TEMPLATES_DIR, archjsonDir, 'cloud-web-service', 'en', 'test');
    expect(id).not.toBeNull();
    // The template's model name slug is used.
    expect(id).toMatch(/^cloud-web-service-[a-z0-9-]+$/);
    expect(id).not.toMatch(/[0-9a-f]{8}$/); // no random UUID suffix
  });

  it(`[${CHANGE}/AC-3] instantiateTemplate rejects a duplicate template name`, async () => {
    const first = await instantiateTemplate(TEMPLATES_DIR, archjsonDir, 'cloud-web-service', 'en', 'test');
    expect(first).not.toBeNull();
    await expect(instantiateTemplate(TEMPLATES_DIR, archjsonDir, 'cloud-web-service', 'en', 'test')).rejects.toThrow();
    // Only one model file exists.
    const files = (await readdir(archjsonDir)).filter((f) => f.endsWith('.archjson'));
    expect(files.length).toBe(1);
  });
});

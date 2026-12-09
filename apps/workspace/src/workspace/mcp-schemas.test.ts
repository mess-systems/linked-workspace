// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Validates fixture outputs against the published schemas in schemas/mcp/
 * (task 2.1 of lw-chg-004-mcp-canvas-snapshot-act), using the MCP SDK's
 * JSON Schema validator.
 */
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/server/validators/ajv';
import { parseArchProjectValue } from '@linked-workspace/arch-core';
import { revisionOfProject } from './proposals.js';

const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../../../..');

async function loadSchema(name: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(join(REPO_ROOT, 'schemas/mcp', name), 'utf8')) as Record<string, unknown>;
}

const ajvProvider = new AjvJsonSchemaValidator();
function validateAgainst(schema: Record<string, unknown>, value: unknown): string | null {
  const r = ajvProvider.getValidator(schema as never)(value) as { valid: boolean; errorMessage?: string };
  return r.valid ? null : r.errorMessage ?? 'invalid';
}

describe('schemas/mcp published schemas', () => {
  it('canvas-snapshot.json validates a fixture snapshot and rejects a broken one', async () => {
    const schema = await loadSchema('canvas-snapshot.json');
    const project = parseArchProjectValue({
      name: 'm',
      elements: [{ id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' }],
      relations: [],
      views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'a', x: 0, y: 0, width: 160, height: 64 }], viewEdges: [] }],
    });
    const snapshot = {
      modelId: 'm',
      viewId: 'default',
      revision: revisionOfProject(project),
      elements: [
        {
          id: 'a',
          type: 'APPLICATION_COMPONENT',
          name: 'A',
          documentation: 'docs',
          tags: ['api'],
        },
      ],
      relations: [],
      layout: [{ ref: 'a', x: 0, y: 0, w: 160, h: 64, container: 'box' }],
      view: {
        id: 'default',
        name: 'D',
        containers: [{ id: 'box', label: 'Box', x: 0, y: 0, width: 400, height: 300 }],
      },
      catalog: { elements: [{ type: 'APPLICATION_COMPONENT', label: 'Application Component', layer: 'application' }], relations: [{ type: 'SERVING', label: 'serves' }], describe: 'Use describe_type' },
      operations: ['add_element', 'update_element', 'add_relation', 'remove', 'place', 'auto_layout'],
      pendingProposals: [],
    };
    expect(validateAgainst(schema, snapshot)).toBeNull();
    expect(validateAgainst(schema, { ...snapshot, revision: 'nope' })).not.toBeNull();
    expect(validateAgainst(schema, { ...snapshot, modelId: 'm', extra: 1 })).not.toBeNull();
  });

  it('canvas-act.json accepts a valid act input and rejects a collector without confidence', async () => {
    const schema = await loadSchema('canvas-act.json');
    const valid = {
      modelId: 'm',
      baseRevision: `sha256:${'a'.repeat(64)}`,
      reason: 'add cache',
      source: { kind: 'agent' },
      operations: [{ op: 'add_element', tempId: 't1', type: 'SYSTEM_SOFTWARE', name: 'Cache' }],
    };
    expect(validateAgainst(schema, valid)).toBeNull();
    expect(
      validateAgainst(schema, { ...valid, source: { kind: 'collector', confidence: 1.5 } }),
    ).not.toBeNull();
    expect(validateAgainst(schema, { ...valid, operations: [{ op: 'explode' }] })).not.toBeNull();
  });

  it('render-png.json accepts a valid input and rejects an unknown field', async () => {
    const schema = await loadSchema('render-png.json');
    expect(validateAgainst(schema, { modelId: 'm' })).toBeNull();
    expect(validateAgainst(schema, { modelId: 'm', viewId: 'default' })).toBeNull();
    expect(validateAgainst(schema, { modelId: 'm', extra: 1 })).not.toBeNull();
    expect(validateAgainst(schema, { viewId: 'default' })).not.toBeNull();
  });

  it('render-png-output.json validates a fixture render output', async () => {
    const schema = await loadSchema('render-png-output.json');
    const output = {
      modelId: 'm',
      viewId: 'default',
      bytes: 38667,
      sha256: `sha256:${'a'.repeat(64)}`,
    };
    expect(validateAgainst(schema, output)).toBeNull();
    expect(validateAgainst(schema, { ...output, bytes: 3 })).not.toBeNull();
    expect(validateAgainst(schema, { ...output, sha256: 'nope' })).not.toBeNull();
  });

  it('canvas-act-output.json validates a fixture act output', async () => {
    const schema = await loadSchema('canvas-act-output.json');
    const output = {
      proposalId: 'prop-x',
      status: 'pending',
      results: [{ ok: true, id: 'el-cache' }],
      preview: { name: 'm', elements: [], relations: [], views: [] },
      conflicts: [],
      warnings: [],
    };
    expect(validateAgainst(schema, output)).toBeNull();
    expect(validateAgainst(schema, { ...output, status: 'accepted' })).not.toBeNull();
  });
});

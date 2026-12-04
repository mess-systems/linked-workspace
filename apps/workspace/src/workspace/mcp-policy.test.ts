// SPDX-License-Identifier: AGPL-3.0-only
// LW-FR-ACC-006: every MCP tools/call passes the same PolicyEngine —
// read tools need action 'read', write_model needs action 'write'.
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleMcpRequest } from './mcp.js';
import { stringifyArchProject, parseArchProjectValue } from '@linked-workspace/arch-core';

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'mcp-pol-'));
  const archjsonDir = join(dir, 'archjson');
  const pagesDir = join(dir, 'pages');
  await mkdir(archjsonDir, { recursive: true });
  await mkdir(pagesDir, { recursive: true });
  const model = parseArchProjectValue({
    name: 'm',
    elements: [{ id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' }],
    relations: [],
    views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] }],
  });
  await writeFile(join(archjsonDir, 'm.archjson'), stringifyArchProject(model), 'utf8');
  return { archjsonDir, pagesDir };
}

describe('LW-FR-ACC-006 MCP policy enforcement', () => {
  it('read_model is denied when policy rejects action read', async () => {
    const { archjsonDir, pagesDir } = await setup();
    const calls: { action: string; resource: Record<string, unknown> }[] = [];
    const res = await handleMcpRequest(
      { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'read_model', arguments: { modelId: 'm' } } },
      archjsonDir,
      pagesDir,
      new Map(),
      async (action, resource) => {
        calls.push({ action, resource });
        return false; // deny everything
      },
    );
    expect(res).toHaveProperty('error');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.action).toBe('read');
  });

  it('write_model requires action write, not read', async () => {
    const { archjsonDir, pagesDir } = await setup();
    const actions: string[] = [];
    const res = await handleMcpRequest(
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'write_model', arguments: { modelId: 'm', project: {} } },
      },
      archjsonDir,
      pagesDir,
      new Map(),
      async (action) => {
        actions.push(action);
        return action === 'write'; // allow only write
      },
    );
    expect(actions).toContain('write');
    expect(res).toHaveProperty('result');
  });

  it('write_model denied when policy allows only read', async () => {
    const { archjsonDir, pagesDir } = await setup();
    const res = await handleMcpRequest(
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'write_model', arguments: { modelId: 'm', project: {} } },
      },
      archjsonDir,
      pagesDir,
      new Map(),
      async (action) => action === 'read', // write denied
    );
    expect(res).toHaveProperty('error');
    const err = (res as { error: { message: string } }).error;
    expect(err.message).toMatch(/Forbidden/);
  });

  it('validate_archjson uses action read', async () => {
    const { archjsonDir, pagesDir } = await setup();
    const actions: string[] = [];
    await handleMcpRequest(
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'validate_archjson', arguments: { json: '{}' } } },
      archjsonDir,
      pagesDir,
      new Map(),
      async (action) => {
        actions.push(action);
        return true;
      },
    );
    expect(actions).toEqual(['read']);
  });
});

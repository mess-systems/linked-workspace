// SPDX-License-Identifier: AGPL-3.0-only
// LW-FR-AGT-005: MCP is read-only by default; a write call returns a proposal id
// and never touches the file system.
import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleMcpRequest } from './mcp.js';
import { stringifyArchProject, parseArchProjectValue } from '@linked-workspace/arch-core';

describe('LW-FR-AGT-005 MCP server', () => {
  it('tools/list contains read_model, validate_archjson, write_model', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mcp-'));
    const res = await handleMcpRequest(
      { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      join(dir, 'archjson'),
      join(dir, 'pages'),
      new Map(),
    );
    expect(res).toHaveProperty('result');
    const tools = (res as { result: { tools: { name: string }[] } }).result.tools;
    const names = tools.map((t) => t.name);
    expect(names).toContain('read_model');
    expect(names).toContain('validate_archjson');
    expect(names).toContain('write_model');
  });

  it('write_model returns a proposal id and does NOT write the file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mcp-'));
    const archjsonDir = join(dir, 'archjson');
    const pagesDir = join(dir, 'pages');
    await mkdir(archjsonDir, { recursive: true });
    await mkdir(pagesDir, { recursive: true });
    // Seed one valid model file.
    const model = parseArchProjectValue({
      name: 'm',
      elements: [{ id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' }],
      relations: [],
      views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] }],
    });
    const modelPath = join(archjsonDir, 'test.archjson');
    await writeFile(modelPath, stringifyArchProject(model), 'utf8');
    const before = await readFile(modelPath, 'utf8');

    const proposals = new Map<string, unknown>();
    const newProject = parseArchProjectValue({
      name: 'm2',
      elements: [
        { id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' },
        { id: 'b', type: 'SYSTEM_SOFTWARE', name: 'B' },
      ],
      relations: [],
      views: [
        { id: 'default', name: 'D', viewNodes: [{ elementId: 'a', x: 0, y: 0 }, { elementId: 'b', x: 100, y: 0 }], viewEdges: [] },
      ],
    });
    const res = await handleMcpRequest(
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'write_model', arguments: { modelId: 'test', project: newProject } },
      },
      archjsonDir,
      pagesDir,
      proposals,
    );
    // Must return a proposal id, not apply the change.
    const result = (res as { result: { content: { text: string }[] } }).result;
    const payload = JSON.parse(result.content[0]!.text);
    expect(payload.ok).toBe(true);
    expect(typeof payload.proposalId).toBe('string');
    expect(proposals.size).toBe(1);
    // The file on disk is unchanged.
    const after = await readFile(modelPath, 'utf8');
    expect(after).toBe(before);
  });

  it('read_model returns the model JSON', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mcp-'));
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
    await writeFile(join(archjsonDir, 'test.archjson'), stringifyArchProject(model), 'utf8');
    const res = await handleMcpRequest(
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'read_model', arguments: { modelId: 'test' } } },
      archjsonDir,
      pagesDir,
      new Map(),
    );
    const result = (res as { result: { content: { text: string }[] } }).result;
    const payload = JSON.parse(result.content[0]!.text);
    expect(payload.name).toBe('m');
    expect(payload.elements).toHaveLength(1);
  });

  it('validate_archjson returns ok:false on a broken document', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mcp-'));
    const res = await handleMcpRequest(
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'validate_archjson', arguments: { json: '{"name":"x","elements":[],"relations":[],"views":[]}' } },
      },
      join(dir, 'a'),
      join(dir, 'p'),
      new Map(),
    );
    const result = (res as { result: { content: { text: string }[] } }).result;
    const payload = JSON.parse(result.content[0]!.text);
    expect(payload.ok).toBe(false);
  });
});

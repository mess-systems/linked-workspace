// SPDX-License-Identifier: AGPL-3.0-only
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { createDiagramAgentTools, type DiagramAgentCapture } from './arch-tools.js';

const repoRoot = join(import.meta.dirname, '../../..');
const fixtureDir = join(repoRoot, 'tools/fixtures/arch-diagram');
const samplePath = join(fixtureDir, 'sample.archjson');

describe('createDiagramAgentTools', () => {
  it('capture records json on validate_archjson success', async () => {
    const cap: DiagramAgentCapture = {};
    const tools = createDiagramAgentTools(tmpdir(), cap);
    const raw = await readFile(samplePath, 'utf8');
    await tools.validate_archjson.execute?.({ json: raw }, { toolCallId: 'x', messages: [] } as never);
    expect(cap.lastValidJson).toContain('"name"');
  });

  it('archjson_schema_hints returns enums from schema', async () => {
    const tools = createDiagramAgentTools(tmpdir());
    const result = await tools.archjson_schema_hints.execute?.(
      {},
      { toolCallId: 'x', messages: [] } as never,
    );
    expect(result).toMatchObject({
      mappingHints: expect.stringContaining('APPLICATION_COMPONENT'),
    });
    expect(result?.elementTypes).toContain('DEVICE');
    expect(result?.elementTypes).toContain('APPLICATION_COMPONENT');
    expect(result?.relationTypes).toContain('FLOW');
    expect(result?.structuralRules).toContain('viewNodes');
    expect(result?.referenceArchjsonRelativePaths).toContain(
      'tools/fixtures/arch-diagram/minimal-smoke.archjson',
    );
    expect(result?.referenceArchjsonRelativePaths).toContain(
      'tools/fixtures/arch-diagram/medium-smoke.archjson',
    );
    expect(result?.referenceArchjsonRelativePaths).toContain(
      'tools/fixtures/arch-diagram/integration-example.archjson',
    );
  });

  it('read_text_file reads fixture when cwd is repo root', async () => {
    const tools = createDiagramAgentTools(repoRoot);
    const result = await tools.read_text_file.execute?.(
      { relativePath: 'tools/fixtures/arch-diagram/sample.archjson' },
      { toolCallId: 'x', messages: [] } as never,
    );
    expect(result).toMatchObject({ ok: true });
    expect((result as { content?: string }).content).toContain('"name"');
  });

  it('read_text_file rejects path outside cwd', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'read-'));
    const tools = createDiagramAgentTools(dir);
    const result = await tools.read_text_file.execute?.(
      { relativePath: '../etc/passwd' },
      { toolCallId: 'x', messages: [] } as never,
    );
    expect(result).toMatchObject({ ok: false });
    await rm(dir, { recursive: true, force: true });
  });

  it('validate_archjson_file reads fixture under cwd', async () => {
    const tools = createDiagramAgentTools(fixtureDir);
    const result = await tools.validate_archjson_file.execute?.(
      { relativePath: 'sample.archjson' },
      { toolCallId: 'x', messages: [] } as never,
    );
    expect(result).toMatchObject({ ok: true, name: 'sample' });
  });

  it('validate_archjson_file accepts minimal-smoke fixture', async () => {
    const tools = createDiagramAgentTools(fixtureDir);
    const result = await tools.validate_archjson_file.execute?.(
      { relativePath: 'minimal-smoke.archjson' },
      { toolCallId: 'x', messages: [] } as never,
    );
    expect(result).toMatchObject({ ok: true, name: 'minimal-smoke', elementCount: 1 });
  });

  it('validate_archjson_file accepts medium-smoke fixture', async () => {
    const tools = createDiagramAgentTools(fixtureDir);
    const result = await tools.validate_archjson_file.execute?.(
      { relativePath: 'medium-smoke.archjson' },
      { toolCallId: 'x', messages: [] } as never,
    );
    expect(result).toMatchObject({
      ok: true,
      name: 'medium-smoke',
      elementCount: 3,
      relationCount: 2,
    });
  });

  it('validate_archjson_file accepts integration-example fixture', async () => {
    const tools = createDiagramAgentTools(fixtureDir);
    const result = await tools.validate_archjson_file.execute?.(
      { relativePath: 'integration-example.archjson' },
      { toolCallId: 'x', messages: [] } as never,
    );
    expect(result).toMatchObject({
      ok: true,
      name: 'integration-example',
      elementCount: 10,
      relationCount: 9,
    });
  });

  it('validate_archjson returns ok for sample fixture', async () => {
    const tools = createDiagramAgentTools(tmpdir());
    const raw = await readFile(samplePath, 'utf8');
    const result = await tools.validate_archjson.execute?.(
      { json: raw },
      { toolCallId: 'x', messages: [] } as never,
    );
    expect(result).toMatchObject({ ok: true, name: 'sample' });
  });

  it('validate_archjson returns error for invalid json', async () => {
    const tools = createDiagramAgentTools(tmpdir());
    const result = await tools.validate_archjson.execute?.(
      { json: '{"version":2,"name":"x"}' },
      { toolCallId: 'x', messages: [] } as never,
    );
    expect(result).toMatchObject({ ok: false });
  });

  it('write_archjson_file writes only under cwd', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'arch-agent-'));
    const tools = createDiagramAgentTools(dir);
    const raw = await readFile(samplePath, 'utf8');
    const out = await tools.write_archjson_file.execute?.(
      { relativePath: 't/arch.archjson', json: raw },
      { toolCallId: 'x', messages: [] } as never,
    );
    expect(out).toMatchObject({ ok: true });
    const round = await readFile(join(dir, 't/arch.archjson'), 'utf8');
    expect(round).toContain('"name"');
    await rm(dir, { recursive: true, force: true });
  });

  it('L-08: read_text_file and write_archjson_file deny the settings/ segment', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'arch-agent-'));
    const tools = createDiagramAgentTools(dir);
    const read = await tools.read_text_file.execute?.(
      { relativePath: 'settings/agent.json' },
      { toolCallId: 'x', messages: [] } as never,
    );
    expect(read).toMatchObject({ ok: false, error: expect.stringMatching(/settings/) });
    const readNested = await tools.read_text_file.execute?.(
      { relativePath: 'archjson/../settings/agent.json' },
      { toolCallId: 'x', messages: [] } as never,
    );
    expect(readNested).toMatchObject({ ok: false });
    const raw = await readFile(samplePath, 'utf8');
    const write = await tools.write_archjson_file.execute?.(
      { relativePath: 'settings/agent.json', json: raw },
      { toolCallId: 'x', messages: [] } as never,
    );
    expect(write).toMatchObject({ ok: false, error: expect.stringMatching(/settings/) });
    await rm(dir, { recursive: true, force: true });
  });

  it('write_archjson_file rejects path outside cwd', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'arch-agent-'));
    const tools = createDiagramAgentTools(dir);
    const raw = await readFile(samplePath, 'utf8');
    const out = await tools.write_archjson_file.execute?.(
      { relativePath: '../outside.archjson', json: raw },
      { toolCallId: 'x', messages: [] } as never,
    );
    expect(out).toMatchObject({
      ok: false,
      error: expect.stringMatching(/Path escapes|escapes working/),
    });
    await rm(dir, { recursive: true, force: true });
  });
});

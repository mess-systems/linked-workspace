// SPDX-License-Identifier: AGPL-3.0-only
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadTargetConfig, resolveTargetConfig, targetConfigSchema } from './target-config.js';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '../../../..');

describe('targetConfigSchema', () => {
  it('applies defaults for archjsonDir, outDir, composeFiles', () => {
    const parsed = targetConfigSchema.parse({ projectRoot: '/tmp/proj' });
    expect(parsed.archjsonDir).toBe('.');
    expect(parsed.outDir).toBe('.');
    expect(parsed.composeFiles).toEqual([]);
  });

  it('rejects a config without projectRoot', () => {
    expect(() => targetConfigSchema.parse({ name: 'x' })).toThrow();
  });
});

describe('resolveTargetConfig', () => {
  it('resolves relative paths: projectRoot against repoRoot, the rest against projectRoot', () => {
    const resolved = resolveTargetConfig(
      {
        projectRoot: 'some/project',
        archjsonDir: 'architecture/archjson',
        outDir: 'architecture/views',
        systemPromptFile: 'prompts/system.md',
        composeFiles: ['platform/a/docker-compose.yml'],
      },
      { repoRoot: '/repo', fallbackName: 'demo' },
    );
    expect(resolved.name).toBe('demo');
    expect(resolved.projectRoot).toBe('/repo/some/project');
    expect(resolved.archjsonDir).toBe('/repo/some/project/architecture/archjson');
    expect(resolved.outDir).toBe('/repo/some/project/architecture/views');
    expect(resolved.pagesDir).toBe('/repo/some/project/architecture/pages');
    expect(resolved.systemPromptFile).toBe('/repo/some/project/prompts/system.md');
    expect(resolved.composeFiles).toEqual(['/repo/some/project/platform/a/docker-compose.yml']);
  });

  it('keeps absolute paths untouched and falls back to projectRoot basename for name', () => {
    const resolved = resolveTargetConfig(
      { projectRoot: '/abs/proj', archjsonDir: '/abs/models' },
      { repoRoot: '/repo' },
    );
    expect(resolved.name).toBe('proj');
    expect(resolved.projectRoot).toBe('/abs/proj');
    expect(resolved.archjsonDir).toBe('/abs/models');
    expect(resolved.outDir).toBe('/abs/proj');
    expect(resolved.pagesDir).toBe('/abs/proj/pages');
  });

  it('honors explicit pagesDir', () => {
    const resolved = resolveTargetConfig(
      { projectRoot: '/proj', archjsonDir: 'a/archjson', pagesDir: 'wiki' },
      { repoRoot: '/repo' },
    );
    expect(resolved.pagesDir).toBe('/proj/wiki');
  });
});

describe('loadTargetConfig', () => {
  it('loads the bundled demo target', () => {
    for (const name of ['demo']) {
      const target = loadTargetConfig(name, repoRoot);
      expect(target.name).toBe(name);
      expect(target.projectRoot.startsWith('/')).toBe(true);
      expect(target.archjsonDir.startsWith(target.projectRoot)).toBe(true);
    }
  });

  it('rejects unsafe target names', () => {
    expect(() => loadTargetConfig('../evil', repoRoot)).toThrow(/Invalid target name/);
  });

  it('reports a missing target config clearly', () => {
    expect(() => loadTargetConfig('does-not-exist', repoRoot)).toThrow(/not found/);
  });
});

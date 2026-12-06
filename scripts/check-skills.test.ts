// SPDX-License-Identifier: AGPL-3.0-only
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const skillsDir = join(root, '.agents', 'skills');
const claudeDir = join(root, '.claude', 'skills');
const skillNames = readdirSync(skillsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

// Em dash and en dash are not allowed in repository documentation.
const LONG_DASH = /[\u2013\u2014]/;

function frontMatter(text: string): Record<string, string> {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!m) throw new Error('missing front matter');
  const out: Record<string, string> = {};
  for (const line of m[1]!.split('\n')) {
    const kv = /^([a-z-]+):\s*(.*)$/.exec(line);
    if (kv) out[kv[1]!] = kv[2]!.trim();
  }
  return out;
}

function markdownFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return markdownFiles(p);
    return e.name.endsWith('.md') ? [p] : [];
  });
}

describe('agent skills', () => {
  it('has the expected skills', () => {
    expect(skillNames).toEqual(['add-dependency', 'batch-retro', 'implement-change', 'propose-change', 'visual-check-against-frame']);
  });

  for (const name of skillNames) {
    describe(name, () => {
      const file = join(skillsDir, name, 'SKILL.md');
      const text = readFileSync(file, 'utf8');

      it('has valid front matter (Agent Skills format)', () => {
        const fm = frontMatter(text);
        expect(fm.name).toBe(name);
        expect(fm.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
        expect(fm.name!.length).toBeLessThanOrEqual(64);
        expect(fm.description!.length).toBeGreaterThan(20);
        expect(fm.description!.length).toBeLessThanOrEqual(1024);
      });

      it('stays under 500 lines', () => {
        expect(text.split('\n').length).toBeLessThan(500);
      });

      it('is linked from .claude/skills', () => {
        const link = join(claudeDir, name);
        expect(lstatSync(link).isSymbolicLink()).toBe(true);
        expect(readlinkSync(link)).toBe(`../../.agents/skills/${name}`);
        expect(realpathSync(link)).toBe(realpathSync(join(skillsDir, name)));
      });

      it('links only to files that exist', () => {
        for (const m of text.matchAll(/\]\((references\/[^)#]+)\)/g)) {
          expect(existsSync(join(skillsDir, name, m[1]!)), m[1]).toBe(true);
        }
      });
    });
  }

  it('has no orphan links in .claude/skills', () => {
    for (const entry of readdirSync(claudeDir)) expect(skillNames).toContain(entry);
  });

  it('keeps agent documents free of long dashes', () => {
    const files = [
      join(root, 'AGENTS.md'),
      join(root, 'AGENTS.local.example.md'),
      join(root, 'CLAUDE.md'),
      join(root, '.agents', 'README.md'),
      join(root, '.github', 'pull_request_template.md'),
      join(root, '.github', 'release.yml'),
      join(root, 'docs', 'acceptance-and-release.md'),
      join(root, 'docs', 'adr', 'ADR-018-acceptance-and-release-notes.md'),
      join(root, 'openspec', 'README.md'),
      join(root, 'openspec', 'config.yaml'),
      ...markdownFiles(skillsDir),
    ];
    for (const f of files) expect(LONG_DASH.test(readFileSync(f, 'utf8')), f).toBe(false);
  });

  it('ships a local notes template and ignores the real file', () => {
    expect(existsSync(join(root, 'AGENTS.local.example.md'))).toBe(true);
    const ignore = readFileSync(join(root, '.gitignore'), 'utf8').split('\n');
    expect(ignore).toContain('AGENTS.local.md');
    expect(ignore).toContain('CLAUDE.local.md');
  });
});

/**
 * Structure check for agent context: skills (Agent Skills format), the .claude/skills links,
 * the size of AGENTS.md and the ignore rules for private notes and reports.
 */
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';

export const AGENTS_MD_MAX_LINES = 150;

export function frontMatter(text: string): Record<string, string> | null {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!m) return null;
  const out: Record<string, string> = {};
  for (const line of m[1]!.split('\n')) {
    const kv = /^([a-z-]+):\s*(.*)$/.exec(line);
    if (kv) out[kv[1]!] = kv[2]!.trim();
  }
  return out;
}

export function checkSkillText(name: string, text: string, existsRef: (rel: string) => boolean): string[] {
  const problems: string[] = [];
  const fm = frontMatter(text);
  if (!fm) return [`${name}: SKILL.md has no front matter`];
  if (fm.name !== name) problems.push(`${name}: front matter name "${fm.name}" must equal the folder name`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(fm.name ?? '') || (fm.name ?? '').length > 64) problems.push(`${name}: name must be lowercase letters, digits and single hyphens, up to 64 characters`);
  const d = fm.description ?? '';
  if (d.length < 20 || d.length > 1024) problems.push(`${name}: description must be 20 to 1024 characters (is ${d.length})`);
  if (text.split('\n').length >= 500) problems.push(`${name}: SKILL.md must stay under 500 lines`);
  for (const m of text.matchAll(/\]\((references\/[^)#]+)\)/g)) {
    if (!existsRef(m[1]!)) problems.push(`${name}: link to missing file ${m[1]}`);
  }
  return problems;
}

export function runSkills(root: string): string[] {
  const problems: string[] = [];
  const skillsDir = join(root, '.agents', 'skills');
  const claudeDir = join(root, '.claude', 'skills');
  const names = existsSync(skillsDir) ? readdirSync(skillsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort() : [];

  for (const name of names) {
    const file = join(skillsDir, name, 'SKILL.md');
    if (!existsSync(file)) {
      problems.push(`${name}: SKILL.md is missing`);
      continue;
    }
    problems.push(...checkSkillText(name, readFileSync(file, 'utf8'), (rel) => existsSync(join(skillsDir, name, rel))));
    const link = join(claudeDir, name);
    if (!existsSync(claudeDir) || !(() => { try { return lstatSync(link).isSymbolicLink(); } catch { return false; } })()) {
      problems.push(`${name}: .claude/skills/${name} must be a symlink to ../../.agents/skills/${name}`);
    } else if (readlinkSync(link) !== `../../.agents/skills/${name}`) {
      problems.push(`${name}: .claude/skills/${name} points to ${readlinkSync(link)}`);
    }
  }
  if (existsSync(claudeDir)) {
    for (const entry of readdirSync(claudeDir)) if (!names.includes(entry)) problems.push(`.claude/skills/${entry} has no skill in .agents/skills`);
  }

  const agents = join(root, 'AGENTS.md');
  if (existsSync(agents)) {
    const lines = readFileSync(agents, 'utf8').split('\n').length;
    if (lines > AGENTS_MD_MAX_LINES) problems.push(`AGENTS.md has ${lines} lines, the limit is ${AGENTS_MD_MAX_LINES}: move procedures into skills`);
  } else problems.push('AGENTS.md is missing');

  const ignore = existsSync(join(root, '.gitignore')) ? readFileSync(join(root, '.gitignore'), 'utf8').split('\n').map((l) => l.trim()) : [];
  for (const entry of ['AGENTS.local.md', 'AGENT-REPORT-*.md']) {
    if (!ignore.includes(entry)) problems.push(`.gitignore must list ${entry}`);
  }
  return problems;
}

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Format check for acceptance scenarios in OpenSpec delta specs.
 *
 * Rules, per change under openspec/changes/<name>/specs/<capability>/spec.md:
 * - every scenario heading is "#### Scenario: AC-<n> <title>" with a unique n inside the change;
 * - every scenario has at least one WHEN bullet and one THEN bullet;
 * - a change has at least one scenario.
 */

export interface Scenario {
  heading: string;
  /** AC number, or null when the heading carries no id. */
  id: number | null;
  hasWhen: boolean;
  hasThen: boolean;
}

export function parseScenarios(markdown: string): Scenario[] {
  const lines = markdown.split('\n');
  const out: Scenario[] = [];
  let current: Scenario | null = null;
  for (const line of lines) {
    const h = /^####\s+Scenario:\s*(.*)$/.exec(line);
    if (h) {
      const idMatch = /^AC-(\d+)\s+\S/.exec(h[1]!.trim());
      current = { heading: h[1]!.trim(), id: idMatch ? Number(idMatch[1]) : null, hasWhen: false, hasThen: false };
      out.push(current);
      continue;
    }
    if (/^#{1,4}\s/.test(line)) {
      current = null;
      continue;
    }
    if (!current) continue;
    if (/^\s*[-*]\s+\*\*WHEN\*\*/.test(line)) current.hasWhen = true;
    if (/^\s*[-*]\s+\*\*THEN\*\*/.test(line)) current.hasThen = true;
  }
  return out;
}

export function checkChange(name: string, specs: Record<string, string>): string[] {
  const problems: string[] = [];
  const seen = new Map<number, string>();
  let total = 0;
  for (const [file, text] of Object.entries(specs)) {
    for (const s of parseScenarios(text)) {
      total += 1;
      const where = `${name} (${file}) "${s.heading}"`;
      if (s.id === null) {
        problems.push(`${where}: heading must start with "AC-<n> " (stable acceptance id)`);
      } else if (seen.has(s.id)) {
        problems.push(`${where}: AC-${s.id} is already used by "${seen.get(s.id)}"`);
      } else {
        seen.set(s.id, s.heading);
      }
      if (!s.hasWhen) problems.push(`${where}: missing a "- **WHEN** ..." bullet`);
      if (!s.hasThen) problems.push(`${where}: missing a "- **THEN** ..." bullet`);
    }
  }
  if (total === 0) problems.push(`${name}: no scenarios`);
  return problems;
}


/** Check every active OpenSpec change under <root>/openspec/changes (the archive folder is skipped). */
export function runAcceptance(root: string): string[] {
  const changesDir = join(root, 'openspec', 'changes');
  if (!existsSync(changesDir)) return [];
  const problems: string[] = [];
  for (const entry of readdirSync(changesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'archive' || entry.name.startsWith('.')) continue;
    const specsDir = join(changesDir, entry.name, 'specs');
    const specs: Record<string, string> = {};
    if (existsSync(specsDir)) {
      for (const cap of readdirSync(specsDir, { withFileTypes: true })) {
        const file = join(specsDir, cap.name, 'spec.md');
        if (cap.isDirectory() && existsSync(file)) specs[`${cap.name}/spec.md`] = readFileSync(file, 'utf8');
      }
    }
    problems.push(...checkChange(entry.name, specs));
  }
  return problems;
}

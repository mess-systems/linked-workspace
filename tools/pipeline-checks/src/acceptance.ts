import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { listFiles, readText } from './files.ts';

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


/**
 * Acceptance ids covered by test titles in one test file's text.
 * Titles are either literal `[<change>/AC-n]` or templated `[${CHANGE}/AC-n]` resolved
 * through the file's `const CHANGE = '<change>'`. Only it(...)/test(...) title lines count.
 */
export function coveredAcsFromTestText(text: string): Map<string, Set<number>> {
  const map = new Map<string, Set<number>>();
  const add = (change: string, id: number) => {
    let set = map.get(change);
    if (!set) map.set(change, (set = new Set()));
    set.add(id);
  };
  const changeConst = /const CHANGE = '([^']+)'/.exec(text)?.[1];
  for (const line of text.split('\n')) {
    // A title is the first quoted argument of a call: it(...), test(...), or an e2e helper
    // that wraps test() (e.g. forEachViewport). A quoted id elsewhere (a const, a comment)
    // is not a test title.
    if (!/^\s*[A-Za-z_$][\w$]*\(\s*['"`]\[/.test(line)) continue;
    for (const m of line.matchAll(/['"`]\[([A-Za-z0-9._-]+)\/AC-(\d+)\]/g)) add(m[1]!, Number(m[2]));
    if (changeConst) for (const m of line.matchAll(/['"`]\[\$\{CHANGE\}\/AC-(\d+)\]/g)) add(changeConst, Number(m[1]));
  }
  return map;
}

/** Union of covered acceptance ids per change across every *.test.ts / *.spec.ts under root. */
export function coveredAcsByChange(root: string): Map<string, Set<number>> {
  const map = new Map<string, Set<number>>();
  for (const file of listFiles(root)) {
    if (!/\.(test|spec)\.ts$/.test(file)) continue;
    const text = readText(join(root, file));
    if (text === null) continue;
    for (const [change, ids] of coveredAcsFromTestText(text)) {
      let set = map.get(change);
      if (!set) map.set(change, (set = new Set()));
      for (const id of ids) set.add(id);
    }
  }
  return map;
}

/**
 * Coverage rule: every acceptance id of an approved (non-proposed) change must have a test
 * titled [<change>/AC-n], unless tasks.md declares that id manual-only. A green format check
 * alone is not acceptance evidence (lesson: an change reached review with zero AC tests).
 */
export function checkCoverage(name: string, specIds: number[], covered: Set<number>, manualOnly: Set<number>): string[] {
  const problems: string[] = [];
  for (const id of specIds) {
    if (!covered.has(id) && !manualOnly.has(id)) {
      problems.push(`${name}: AC-${id} has no test titled [${name}/AC-${id}] and no manual-only declaration in tasks.md`);
    }
  }
  return problems;
}

/** Acceptance ids declared manual-only in a tasks.md text (a line naming AC-n and manual-only). */
export function manualOnlyAcs(tasksText: string): Set<number> {
  const out = new Set<number>();
  for (const line of tasksText.split('\n')) {
    if (!/manual-only/i.test(line)) continue;
    for (const m of line.matchAll(/AC-(\d+)/g)) out.add(Number(m[1]));
  }
  return out;
}

/** Check every active OpenSpec change under <root>/openspec/changes (the archive folder is skipped). */
export function runAcceptance(root: string): string[] {
  const changesDir = join(root, 'openspec', 'changes');
  if (!existsSync(changesDir)) return [];
  const problems: string[] = [];
  for (const entry of readdirSync(changesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'archive' || entry.name.startsWith('.')) continue;
    problems.push(...checkChange(entry.name, readSpecs(join(changesDir, entry.name))));
  }
  return problems;
}

function readSpecs(changeDir: string): Record<string, string> {
  const specsDir = join(changeDir, 'specs');
  const specs: Record<string, string> = {};
  if (existsSync(specsDir)) {
    for (const cap of readdirSync(specsDir, { withFileTypes: true })) {
      const file = join(specsDir, cap.name, 'spec.md');
      if (cap.isDirectory() && existsSync(file)) specs[`${cap.name}/spec.md`] = readFileSync(file, 'utf8');
    }
  }
  return specs;
}

/**
 * Coverage gate, separate from the branch-safe format check: every acceptance id of an
 * approved (non-proposed) change must have a test titled [<change>/AC-n] or a manual-only
 * declaration. Run scoped to the change a pull request implements (`--change <name>`), and
 * unscoped on main after merges; running it unscoped on a single feature branch would flag
 * the other active changes whose tests live on their own branches.
 */
export function runCoverage(root: string, onlyChange?: string): string[] {
  const changesDir = join(root, 'openspec', 'changes');
  if (!existsSync(changesDir)) return [];
  const problems: string[] = [];
  const covered = coveredAcsByChange(root);
  for (const entry of readdirSync(changesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'archive' || entry.name.startsWith('.')) continue;
    if (onlyChange && entry.name !== onlyChange) continue;
    const proposalFile = join(changesDir, entry.name, 'proposal.md');
    const status = existsSync(proposalFile) ? /Status:\s*([a-z-]+)/.exec(readFileSync(proposalFile, 'utf8'))?.[1] : undefined;
    if (!status || status === 'proposed') continue;
    const specIds = [...new Set(Object.values(readSpecs(join(changesDir, entry.name))).flatMap((t) => parseScenarios(t).map((s) => s.id)).filter((id): id is number => id !== null))];
    const tasksFile = join(changesDir, entry.name, 'tasks.md');
    const manual = existsSync(tasksFile) ? manualOnlyAcs(readFileSync(tasksFile, 'utf8')) : new Set<number>();
    problems.push(...checkCoverage(entry.name, specIds, covered.get(entry.name) ?? new Set(), manual));
  }
  return problems;
}

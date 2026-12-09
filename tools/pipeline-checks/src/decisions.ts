/**
 * Uniqueness check for the shared append-only decision log (DECISIONS-NIGHT.md).
 *
 * Parallel feature branches each append a sequentially-numbered entry; merging them
 * produces duplicate numbers (lesson: entries 42-47 were reused across seven branches).
 * This check fails on duplicate top-level entry numbers so the collision is caught in CI
 * and resolved by renumbering at merge, not discovered by a reader afterwards.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function checkDecisionNumbers(text: string, file = 'DECISIONS-NIGHT.md'): string[] {
  const problems: string[] = [];
  const seen = new Map<number, number>();
  text.split('\n').forEach((line, i) => {
    const m = /^(\d+)\.\s/.exec(line);
    if (!m) return;
    const n = Number(m[1]);
    const first = seen.get(n);
    if (first !== undefined) {
      problems.push(`${file}:${i + 1}: duplicate entry number ${n} (first at line ${first}); parallel branches reused it, renumber at merge`);
    } else {
      seen.set(n, i + 1);
    }
  });
  return problems;
}

export function runDecisions(root: string, file = 'DECISIONS-NIGHT.md'): string[] {
  const path = join(root, file);
  if (!existsSync(path)) return [];
  return checkDecisionNumbers(readFileSync(path, 'utf8'), file);
}

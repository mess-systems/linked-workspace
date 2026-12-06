/**
 * Guard for calibrated thresholds.
 *
 * A threshold that a test or a check compares against is marked in code with `@threshold min` (lower bound:
 * lowering it weakens the check) or `@threshold max` (upper bound: raising it weakens the check):
 *
 *   const MIN_SHARPNESS_RATIO = 0.5; // @threshold min
 *
 * Rule for every commit in the range: a commit that changes or removes a marked line
 *   1. carries a `Threshold-Evidence:` trailer that points at the green run the value comes from,
 *   2. touches only files that contain a marker (a separate commit, never mixed with feature work),
 *   3. when it weakens the check, also carries a `Threshold-Weakening:` trailer with the reason.
 * Adding a new marked line is allowed. CODEOWNERS on the files that hold thresholds adds a human review.
 *
 * Why: an agent that sees a red run can make it green by moving the number. The check makes that move visible
 * and separate; it cannot decide whether the new value is right.
 */
import { spawnSync } from 'node:child_process';

const MARKER = /@threshold\s+(min|max)\b/;
const NUMBER = /-?\d+(?:\.\d+)?/;

export interface ThresholdChange {
  file: string;
  kind: 'min' | 'max';
  from: number | null;
  to: number | null;
  weakens: boolean;
}

export interface CommitInfo {
  sha: string;
  subject: string;
  trailers: Record<string, string>;
  changes: ThresholdChange[];
  files: string[];
  /** Files of the commit that carry no marker after the change. */
  unmarkedFiles: string[];
}

function git(root: string, args: string[]): string {
  const res = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr.trim()}`);
  return res.stdout;
}

function num(line: string): number | null {
  const code = line.split(MARKER)[0]!.replace(/\/\/.*$/, '');
  const m = NUMBER.exec(code.slice(code.search(/[=:]/) + 1));
  return m ? Number(m[0]) : null;
}

export function parseTrailers(message: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of message.split('\n')) {
    const m = /^([A-Za-z][A-Za-z-]*):\s*(.+)$/.exec(line);
    if (m) out[m[1]!.toLowerCase()] = m[2]!.trim();
  }
  return out;
}

/** Marked lines removed and added per file, from a unified diff with zero context. */
export function markedChanges(diff: string): ThresholdChange[] {
  const files = new Map<string, { removed: string[]; added: string[] }>();
  let current: { removed: string[]; added: string[] } | null = null;
  let name = '';
  for (const line of diff.split('\n')) {
    const f = /^\+\+\+ b\/(.+)$/.exec(line);
    if (f) {
      name = f[1]!;
      current = { removed: [], added: [] };
      files.set(name, current);
      continue;
    }
    if (line.startsWith('--- ')) continue;
    if (!current) continue;
    if (line.startsWith('-') && MARKER.test(line)) current.removed.push(line.slice(1));
    else if (line.startsWith('+') && MARKER.test(line)) current.added.push(line.slice(1));
  }
  const out: ThresholdChange[] = [];
  for (const [file, { removed, added }] of files) {
    for (let i = 0; i < removed.length; i++) {
      const kind = (MARKER.exec(removed[i]!)![1] as 'min' | 'max');
      const from = num(removed[i]!);
      const addedLine = added[i];
      const to = addedLine ? num(addedLine) : null;
      const weakens =
        addedLine === undefined || from === null || to === null
          ? true
          : kind === 'min'
            ? to < from
            : to > from;
      out.push({ file, kind, from, to, weakens });
    }
  }
  return out;
}

export function inspectCommit(root: string, sha: string): CommitInfo {
  const message = git(root, ['show', '-s', '--format=%B', sha]);
  const subject = message.split('\n')[0] ?? '';
  const diff = git(root, ['show', '--format=', '-U0', '--no-color', sha]);
  const files = git(root, ['show', '--format=', '--name-only', sha]).split('\n').filter(Boolean);
  const unmarkedFiles = files.filter((f) => {
    const res = spawnSync('git', ['-C', root, 'show', `${sha}:${f}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    return res.status !== 0 || !MARKER.test(res.stdout);
  });
  return { sha, subject, trailers: parseTrailers(message), changes: markedChanges(diff), files, unmarkedFiles };
}

export function judge(c: CommitInfo): string[] {
  if (c.changes.length === 0) return [];
  const problems: string[] = [];
  const where = `${c.sha.slice(0, 7)} "${c.subject}"`;
  const list = c.changes.map((x) => `${x.file} ${x.kind} ${x.from} -> ${x.to ?? 'removed'}${x.weakens ? ' (weakens)' : ''}`).join('; ');
  if (!c.trailers['threshold-evidence']) problems.push(`${where}: threshold changed (${list}) without a Threshold-Evidence trailer`);
  if (c.unmarkedFiles.length > 0) problems.push(`${where}: threshold change is mixed with other files (${c.unmarkedFiles.join(', ')}); make it a separate commit`);
  if (c.changes.some((x) => x.weakens) && !c.trailers['threshold-weakening']) {
    problems.push(`${where}: threshold weakens the check (${list}) without a Threshold-Weakening trailer`);
  }
  return problems;
}

/** Check every commit in a revision range such as origin/main..HEAD. */
export function runThresholds(root: string, range: string): string[] {
  const shas = git(root, ['rev-list', '--reverse', '--no-merges', range]).split('\n').filter(Boolean);
  return shas.flatMap((sha) => judge(inspectCommit(root, sha)));
}

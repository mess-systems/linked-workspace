/**
 * The working tree must be clean after the tests: no tracked file changed or deleted, and no new file that
 * is neither committed nor ignored. A test run that rewrites tracked files (screenshots in docs/, snapshots,
 * generated data) changes the reviewed content without anyone deciding to.
 *
 *   pipeline-checks clean-tree
 *
 * Run it after the tests, locally and in CI. Test output belongs in an ignored folder.
 */
import { spawnSync } from 'node:child_process';

const LABELS: Record<string, string> = { '??': 'new, not ignored', ' M': 'modified', 'M ': 'staged', MM: 'modified', ' D': 'deleted', 'D ': 'deleted', A: 'added', R: 'renamed' };

export function runCleanTree(root: string): string[] {
  const res = spawnSync('git', ['-C', root, 'status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (res.status !== 0) return [`git status failed: ${(res.stderr || 'no output').trim()}`];
  const lines = res.stdout.split('\n').filter((l) => l.length > 0);
  if (lines.length === 0) return [];
  const shown = lines.slice(0, 20).map((l) => {
    const code = l.slice(0, 2);
    return `${LABELS[code] ?? LABELS[code[0] ?? ''] ?? 'changed'}: ${l.slice(3)}`;
  });
  const more = lines.length > 20 ? [`... and ${lines.length - 20} more`] : [];
  return [
    `the tests changed the working tree (${lines.length} path${lines.length === 1 ? '' : 's'}). Write test output to an ignored folder, and update stored files with an explicit script.`,
    ...shown,
    ...more,
  ];
}

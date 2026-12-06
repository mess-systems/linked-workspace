import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const SKIP_DIRS = new Set(['.git', 'node_modules']);

/** Tracked and untracked-but-not-ignored files (relative, posix separators). Falls back to a directory walk. */
export function listFiles(root: string): string[] {
  const res = spawnSync('git', ['-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  if (res.status === 0 && res.stdout.length > 0) {
    return res.stdout
      .split('\0')
      .filter((f) => f.length > 0)
      .filter((f) => {
        try {
          return statSync(join(root, f)).isFile();
        } catch {
          return false; // deleted but still listed, or a dangling link
        }
      });
  }
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(e.name)) continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) out.push(relative(root, p).split('\\').join('/'));
    }
  };
  walk(root);
  return out;
}

/** Text of a file, or null for binary content (a NUL byte in the first 8 KiB). */
export function readText(path: string): string | null {
  const buf = readFileSync(path);
  if (buf.subarray(0, 8192).includes(0)) return null;
  return buf.toString('utf8');
}

export function globMatch(patterns: string[], path: string): boolean {
  return patterns.some((p) => new Bun.Glob(p).match(path));
}

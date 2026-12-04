// SPDX-License-Identifier: AGPL-3.0-only
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTargetConfig, type ResolvedTarget } from '@linked-workspace/arch-core/node';

export type { ResolvedTarget };

export function repoRoot(): string {
  return join(dirname(fileURLToPath(import.meta.url)), '../../..');
}

/**
 * Extract `--target <name>` from argv and load the matching `targets/<name>.json`.
 * Returns the remaining args untouched so command-specific parsers stay simple.
 */
export function extractTarget(argv: string[]): { target?: ResolvedTarget; rest: string[] } {
  const rest: string[] = [];
  let target: ResolvedTarget | undefined;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--target') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--')) {
        throw new Error('Missing value for --target');
      }
      target = loadTargetConfig(v, repoRoot());
      i++;
      continue;
    }
    rest.push(argv[i]!);
  }
  return { target, rest };
}

/** Resolve an input path: relative paths go against the target's archjsonDir when set. */
export function resolveTargetInput(path: string, target?: ResolvedTarget): string {
  if (isAbsolute(path) || !target) return resolve(path);
  return resolve(target.archjsonDir, path);
}

/** Resolve an output path: relative paths go against the target's outDir when set. */
export function resolveTargetOut(path: string, target?: ResolvedTarget): string {
  if (isAbsolute(path) || !target) return resolve(path);
  return resolve(target.outDir, path);
}

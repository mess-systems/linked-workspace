// SPDX-License-Identifier: AGPL-3.0-only
import { mkdirSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTargetConfig, type ResolvedTarget } from '@linked-workspace/arch-core/node';

export type WorkspacePaths = {
  /** Human-readable name (target name or "workspace"). */
  name: string;
  /** Absolute root for the workspace (projectRoot or DATA_DIR). */
  root: string;
  archjsonDir: string;
  pagesDir: string;
  outDir: string;
  defaultView?: string;
  /** Absolute path to arch repo (for agent tools / fixtures). */
  repoRoot: string;
};

function repoRootFromHere(): string {
  return join(dirname(fileURLToPath(import.meta.url)), '../../../..');
}

function ensureDir(path: string): void {
  mkdirSync(path, { recursive: true });
}

/**
 * Resolve workspace paths from env / argv.
 *
 * Priority:
 * 1. `--target <name>` or `LINKED_WORKSPACE_TARGET`
 * 2. `DATA_DIR` / `WORKSPACE` (layout: archjson/, pages/, views/)
 * 3. Default: `tools/fixtures/workspace` under the repo (demo workspace)
 */
export function resolveWorkspacePaths(argv: string[] = process.argv.slice(2)): WorkspacePaths {
  const repoRoot = process.env.LINKED_WORKSPACE_REPO_ROOT
    ? resolve(process.env.LINKED_WORKSPACE_REPO_ROOT)
    : repoRootFromHere();

  let targetName: string | undefined = process.env.LINKED_WORKSPACE_TARGET?.trim() || undefined;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--target') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--')) throw new Error('Missing value for --target');
      targetName = v;
      i++;
    }
  }

  if (targetName) {
    const t: ResolvedTarget = loadTargetConfig(targetName, repoRoot);
    ensureDir(t.archjsonDir);
    ensureDir(t.pagesDir);
    ensureDir(t.outDir);
    return {
      name: t.name,
      root: t.projectRoot,
      archjsonDir: t.archjsonDir,
      pagesDir: t.pagesDir,
      outDir: t.outDir,
      defaultView: t.defaultView,
      repoRoot,
    };
  }

  const dataEnv = (process.env.DATA_DIR ?? process.env.WORKSPACE ?? '').trim();
  const root = dataEnv
    ? isAbsolute(dataEnv)
      ? dataEnv
      : resolve(repoRoot, dataEnv)
    : join(repoRoot, 'tools/fixtures/workspace');

  const archjsonDir = join(root, 'archjson');
  const pagesDir = join(root, 'pages');
  const outDir = join(root, 'views');
  ensureDir(archjsonDir);
  ensureDir(pagesDir);
  ensureDir(outDir);

  return {
    name: 'workspace',
    root,
    archjsonDir,
    pagesDir,
    outDir,
    repoRoot,
  };
}

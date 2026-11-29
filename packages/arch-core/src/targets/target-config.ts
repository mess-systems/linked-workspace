// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';
import { basename, isAbsolute, resolve } from 'node:path';
import { z } from 'zod';

/**
 * Target-project config (`targets/<name>.json`).
 *
 * A "target" is any repository or project whose architecture is documented with
 * Path resolution rules:
 * - `projectRoot` — absolute, or relative to the repository root.
 * - `archjsonDir`, `outDir`, `systemPromptFile`, `composeFiles` — absolute, or
 *   relative to the resolved `projectRoot`.
 */
export const targetConfigSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  projectRoot: z.string().min(1),
  archjsonDir: z.string().min(1).default('.'),
  outDir: z.string().min(1).default('.'),
  /** Wiki markdown pages; relative to projectRoot. Default: sibling `pages` next to archjsonDir. */
  pagesDir: z.string().min(1).optional(),
  defaultView: z.string().min(1).optional(),
  systemPromptFile: z.string().min(1).optional(),
  composeFiles: z.array(z.string().min(1)).default([]),
});

export type TargetConfig = z.infer<typeof targetConfigSchema>;

export type ResolvedTarget = {
  name: string;
  description?: string;
  /** Absolute path to the target project's root. */
  projectRoot: string;
  /** Absolute path to the directory holding `.archjson` models. */
  archjsonDir: string;
  /** Absolute path to the directory for rendered PNG/Markdown output. */
  outDir: string;
  /** Absolute path to the wiki pages directory. */
  pagesDir: string;
  defaultView?: string;
  /** Absolute path to an agent system-prompt override, when configured. */
  systemPromptFile?: string;
  /** Compose file paths/globs, resolved to absolute paths. */
  composeFiles: string[];
};

/** Default pages dir: sibling `pages` next to archjsonDir (e.g. architecture/pages). */
export function defaultPagesDirRelative(archjsonDir: string): string {
  const normalized = archjsonDir.replace(/\\/g, '/').replace(/\/+$/, '') || '.';
  // Absolute archjson paths: keep pages relative to projectRoot.
  if (normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized)) return 'pages';
  if (normalized === '.') return 'pages';
  const slash = normalized.lastIndexOf('/');
  if (slash < 0) return 'pages';
  return `${normalized.slice(0, slash)}/pages`;
}

function resolveAgainst(base: string, pathLike: string): string {
  return isAbsolute(pathLike) ? pathLike : resolve(base, pathLike);
}

/** Validate a parsed JSON value and resolve all paths to absolute ones. */
export function resolveTargetConfig(
  value: unknown,
  opts: { repoRoot: string; fallbackName?: string },
): ResolvedTarget {
  const parsed = targetConfigSchema.parse(value);
  const projectRoot = resolveAgainst(opts.repoRoot, parsed.projectRoot);
  const pagesRel = parsed.pagesDir ?? defaultPagesDirRelative(parsed.archjsonDir);
  return {
    name: parsed.name ?? opts.fallbackName ?? basename(projectRoot),
    description: parsed.description,
    projectRoot,
    archjsonDir: resolveAgainst(projectRoot, parsed.archjsonDir),
    outDir: resolveAgainst(projectRoot, parsed.outDir),
    pagesDir: resolveAgainst(projectRoot, pagesRel),
    defaultView: parsed.defaultView,
    systemPromptFile: parsed.systemPromptFile
      ? resolveAgainst(projectRoot, parsed.systemPromptFile)
      : undefined,
    composeFiles: parsed.composeFiles.map((p) => resolveAgainst(projectRoot, p)),
  };
}

/** Load and resolve `targets/<name>.json` from the repository root. */
export function loadTargetConfig(name: string, repoRoot: string): ResolvedTarget {
  if (!/^[A-Za-z0-9._-]+$/.test(name)) {
    throw new Error(`Invalid target name: ${name}`);
  }
  const configPath = resolve(repoRoot, 'targets', `${name}.json`);
  let raw: string;
  try {
    raw = readFileSync(configPath, 'utf8');
  } catch {
    throw new Error(`Target config not found: ${configPath} (expected targets/${name}.json)`);
  }
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch (e) {
    throw new Error(
      `Target config is not valid JSON: ${configPath} (${e instanceof Error ? e.message : e})`,
    );
  }
  return resolveTargetConfig(value, { repoRoot, fallbackName: name });
}

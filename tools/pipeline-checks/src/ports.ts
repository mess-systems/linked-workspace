/**
 * Uniqueness check for end-to-end fixture port defaults (lesson L-017/L-022).
 *
 * Long-running dev or teaching stands collide with e2e fixture ports; the symptom looks like a
 * pre-existing flake ("server did not become ready") instead of a port conflict. This check
 * collects every default port declared by the playwright config and by the specs' own
 * `process.env.LW_E2E_*_PORT ?? 'NNNN'` fallbacks and fails on duplicates, so collisions are
 * caught at authoring time rather than during a full-suite run.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { listFiles } from './files.ts';

const PORT_DEFAULT = /process\.env\.(\w+)\s*\?\?\s*['"](\d{4,5})['"]/g;
const BARE_PORT = /(?:\?\?|:)\s*['"](\d{4,5})['"]/g;

/**
 * A port default belongs to its env var: the same var repeated across files (config + helper
 * building a URL) is ONE declaration, not a collision. Only the same port under different env
 * vars (or bare literals) collides.
 */
export function checkPorts(sources: Record<string, string>): string[] {
  const seen = new Map<string, Map<string, string[]>>();
  for (const [file, text] of Object.entries(sources)) {
    const named = new Set<string>();
    for (const m of text.matchAll(PORT_DEFAULT)) {
      named.add(m[2]!);
      const byEnv = seen.get(m[2]!) ?? new Map<string, string[]>();
      const files = byEnv.get(m[1]!) ?? [];
      files.push(file);
      byEnv.set(m[1]!, files);
      seen.set(m[2]!, byEnv);
    }
    for (const m of text.matchAll(BARE_PORT)) {
      const port = m[1]!;
      if (named.has(port)) continue;
      const byEnv = seen.get(port) ?? new Map<string, string[]>();
      const files = byEnv.get('(literal)') ?? [];
      files.push(file);
      byEnv.set('(literal)', files);
      seen.set(port, byEnv);
    }
  }
  const problems: string[] = [];
  for (const [port, byEnv] of seen) {
    const decls = [...byEnv.entries()].map(([env, files]) => `${env} in ${[...new Set(files)].join(', ')}`);
    if (decls.length > 1) {
      problems.push(`port ${port} default declared by ${decls.join(' AND ')} - e2e fixtures and stands will collide`);
    }
  }
  return problems;
}

export function runPorts(root: string): string[] {
  const sources: Record<string, string> = {};
  const config = join(root, 'playwright.config.ts');
  if (existsSync(config)) sources['playwright.config.ts'] = readFileSync(config, 'utf8');
  for (const file of listFiles(root)) {
    if (!/tests\/e2e\/.*\.ts$/.test(file)) continue;
    const text = readFileSync(join(root, file), 'utf8');
    if (/LW_E2E_\w*PORT/.test(text)) sources[file] = text;
  }
  return checkPorts(sources);
}

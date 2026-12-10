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

const PORT_DEFAULT = /(?:\?\?|:)\s*['"](\d{4,5})['"]/g;

export function checkPorts(sources: Record<string, string>): string[] {
  const seen = new Map<string, string[]>();
  for (const [file, text] of Object.entries(sources)) {
    for (const m of text.matchAll(PORT_DEFAULT)) {
      const port = m[1]!;
      const list = seen.get(port) ?? [];
      list.push(file);
      seen.set(port, list);
    }
  }
  const problems: string[] = [];
  for (const [port, files] of seen) {
    const unique = [...new Set(files)];
    if (unique.length > 1) {
      problems.push(`port ${port} default declared in ${unique.join(', ')} - e2e fixtures and stands will collide`);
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

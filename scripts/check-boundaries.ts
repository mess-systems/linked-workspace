// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Enforces real package boundaries:
 *  - relative imports stay inside the importing package;
 *  - cross-package imports use the package name and are declared dependencies;
 *  - library packages never read process.env (entry points apps/* and arch-cli do).
 *  - lw-chg-032 P0.3/P7.1 (ADR-022): model modules (arch-core/src/schema/) never import
 *    from the presentation module (arch-core/src/presentation/), and behaviour
 *    packages never import presentation internals. Active since P7 created the
 *    presentation module; covered by scripts/check-boundaries.test.ts (AC-51).
 *  - lw-chg-032 P7.6 (ADR-022 decision 5): the set_view_profile MCP tool writes
 *    only the view's profile reference. Its code path in mcp.ts (the handler and
 *    the local helpers it calls, transitively) must not use the model-write
 *    modules (the one write path, the proposal model, the operation applier).
 */
import { readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const importRegex =
  /(?:import\s+[^'"]*from\s+|import\s*\(\s*|export\s+[^'"]*from\s+)["']([^"']+)["']/g;

function norm(p: string): string {
  return p.replaceAll('\\', '/');
}

function isRelative(spec: string): boolean {
  return spec.startsWith('./') || spec.startsWith('../');
}

/** Owning workspace package of a repo-relative path, or null for root scripts. */
function ownerOf(file: string): string | null {
  const m = file.match(/^(packages\/[^/]+|apps\/[^/]+)\//);
  return m ? m[1]! : null;
}

/** All *.ts files under `root`, repo-relative, skipping dependency/build dirs. */
function listTsFiles(root: string): string[] {
  const out: string[] = [];
  const skipDirs = new Set(['node_modules', 'dist', '.qwen', '.git']);
  const walk = (dir: string, prefix: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (skipDirs.has(entry.name)) continue;
        walk(join(dir, entry.name), rel);
      } else if (entry.name.endsWith('.ts')) {
        out.push(rel);
      }
    }
  };
  walk(root, '');
  return out.map(norm);
}

/**
 * lw-chg-032 P7.6 (ADR-022 decision 5): the set_view_profile MCP tool writes
 * only the view's profile reference, so its code path must not use the
 * model-write modules. Those are the one write path (write-path.ts), the
 * proposal model (proposals.ts, proposal-document.ts, proposal-decide.ts) and
 * the operation applier (canvas-ops.ts): all of them can change L0 model data.
 * models.ts (file load/save) and events.ts (revision announcement) are NOT
 * model-write modules; the tool persists through them.
 */
const SET_VIEW_PROFILE_MCP_FILE = 'apps/workspace/src/workspace/mcp.ts';
const SET_VIEW_PROFILE_HANDLER = 'handleSetViewProfile';
const MODEL_WRITE_MODULE_SPECS = ['./write-path.js', './proposals.js', './proposal-document.js', './proposal-decide.js', './canvas-ops.js'];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Skip comments and string/template literals at or after `i`; returns the
 * index of the next plain-code character. Template `${...}` expressions are
 * scanned as code (recursively). Regex literals are NOT recognised: a regex
 * with unbalanced braces inside a scanned body would confuse the brace
 * matching (none exists in the scanned files today).
 */
function skipNonCode(text: string, i: number): number {
  const n = text.length;
  while (i < n) {
    const two = text.slice(i, i + 2);
    if (two === '//') {
      const e = text.indexOf('\n', i + 2);
      i = e < 0 ? n : e + 1;
      continue;
    }
    if (two === '/*') {
      const e = text.indexOf('*/', i + 2);
      i = e < 0 ? n : e + 2;
      continue;
    }
    const c = text[i]!;
    if (c === "'" || c === '"') {
      i++;
      while (i < n && text[i] !== c) {
        if (text[i] === '\\') i++;
        i++;
      }
      i++;
      continue;
    }
    if (c === '`') {
      i++;
      while (i < n) {
        if (text[i] === '\\') {
          i += 2;
          continue;
        }
        if (text[i] === '`') {
          i++;
          break;
        }
        if (text.slice(i, i + 2) === '${') {
          const close = matchBrace(text, i + 1);
          if (close < 0) return n;
          i = close + 1;
          continue;
        }
        i++;
      }
      continue;
    }
    return i;
  }
  return i;
}

/** Index of the `}` matching the `{` at `open`, or -1 when unbalanced. */
function matchBrace(text: string, open: number): number {
  let depth = 0;
  let i = open;
  while (i < text.length) {
    i = skipNonCode(text, i);
    if (i >= text.length) return -1;
    const c = text[i]!;
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return i;
    }
    i++;
  }
  return -1;
}

/** Remove line and block comments; string and template literals are kept verbatim. */
function stripComments(text: string): string {
  let out = '';
  let i = 0;
  const n = text.length;
  while (i < n) {
    const two = text.slice(i, i + 2);
    if (two === '//') {
      const e = text.indexOf('\n', i + 2);
      if (e < 0) break;
      out += '\n';
      i = e + 1;
      continue;
    }
    if (two === '/*') {
      const e = text.indexOf('*/', i + 2);
      i = e < 0 ? n : e + 2;
      continue;
    }
    const c = text[i]!;
    if (c === "'" || c === '"' || c === '`') {
      const start = i;
      i++;
      while (i < n) {
        if (text[i] === '\\') {
          i += 2;
          continue;
        }
        if (text[i] === c) {
          i++;
          break;
        }
        i++;
      }
      out += text.slice(start, i);
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

/** Body (braces included) of a top-level function declaration, or null. */
function extractFunctionBody(text: string, name: string): string | null {
  const decl = new RegExp(`^(?:export\\s+)?(?:async\\s+)?function\\s+${escapeRegExp(name)}\\s*\\(`, 'm');
  const m = decl.exec(text);
  if (!m) return null;
  const open = text.indexOf('{', m.index + m[0].length);
  if (open < 0) return null;
  const close = matchBrace(text, open);
  if (close < 0) return null;
  return text.slice(open, close + 1);
}

/** Names of all top-level function declarations (non-indented, repo style). */
function topLevelFunctionNames(text: string): string[] {
  const re = /^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/gm;
  const names: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) names.push(m[1]!);
  return names;
}

/** Local binding name -> module specifier, for imports from the model-write modules. */
function modelWriteBindings(text: string): Map<string, string> {
  const out = new Map<string, string>();
  const re = /import\s+(?:type\s+)?(?:{([^}]*)}|([A-Za-z0-9_$]+)|\*\s+as\s+([A-Za-z0-9_$]+))\s+from\s+['"]([^'"]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const spec = m[4]!;
    if (!MODEL_WRITE_MODULE_SPECS.includes(spec)) continue;
    if (m[1] !== undefined) {
      for (const part of m[1].split(',')) {
        const trimmed = part.trim().replace(/^type\s+/, '');
        if (!trimmed) continue;
        const asMatch = trimmed.match(/\bas\s+([A-Za-z0-9_$]+)$/);
        out.set(asMatch ? asMatch[1]! : trimmed.split(/\s+/)[0]!, spec);
      }
    } else if (m[2] !== undefined) {
      out.set(m[2], spec);
    } else if (m[3] !== undefined) {
      out.set(m[3], spec);
    }
  }
  return out;
}

/**
 * Boundary rule for the set_view_profile tool (ADR-022 decision 5): the
 * handler and every local helper it calls (transitively, following top-level
 * function declarations) must not reference a binding imported from a
 * model-write module. Comments are stripped first, so a doc comment that
 * names a module or a function never trips the check.
 */
function checkSetViewProfileBoundary(text: string): string[] {
  if (!text.includes('set_view_profile')) return []; // tool not wired yet
  const code = stripComments(text);
  const handler = extractFunctionBody(code, SET_VIEW_PROFILE_HANDLER);
  if (handler === null) {
    return [
      `model-write-in-set-view-profile: ${SET_VIEW_PROFILE_MCP_FILE} wires set_view_profile but the ${SET_VIEW_PROFILE_HANDLER} handler was not found`,
    ];
  }
  const localFunctions = new Set(topLevelFunctionNames(code));
  const seen = new Set<string>([SET_VIEW_PROFILE_HANDLER]);
  const queue: string[] = [SET_VIEW_PROFILE_HANDLER];
  let codePath = handler;
  while (queue.length > 0) {
    const current = queue.shift()!;
    const body = current === SET_VIEW_PROFILE_HANDLER ? handler : extractFunctionBody(code, current);
    if (body === null) continue;
    for (const name of localFunctions) {
      if (seen.has(name)) continue;
      if (new RegExp(`\\b${escapeRegExp(name)}\\b`).test(body)) {
        seen.add(name);
        queue.push(name);
        const extracted = extractFunctionBody(code, name);
        if (extracted !== null) codePath += `\n${extracted}`;
      }
    }
  }
  const violations: string[] = [];
  for (const [local, spec] of modelWriteBindings(code)) {
    if (new RegExp(`\\b${escapeRegExp(local)}\\b`).test(codePath)) {
      violations.push(
        `model-write-in-set-view-profile: ${SET_VIEW_PROFILE_MCP_FILE} set_view_profile code path uses ${local} from ${spec}` +
          ' (ADR-022 decision 5: the tool writes only the view profile reference and must not use model-write modules)',
      );
    }
  }
  return violations;
}

/** Scan the tree at `repoRoot` and return every boundary violation found. */
export async function collectBoundaryViolations(repoRoot: string): Promise<string[]> {
  const files = listTsFiles(repoRoot);

  const manifests = new Map<string, { deps: Set<string> }>();
  async function depsOf(owner: string): Promise<Set<string>> {
    if (manifests.has(owner)) return manifests.get(owner)!.deps;
    const json = JSON.parse(await readFile(join(repoRoot, owner, 'package.json'), 'utf8'));
    const deps = new Set<string>([
      ...Object.keys(json.dependencies ?? {}),
      ...Object.keys(json.devDependencies ?? {}),
    ]);
    manifests.set(owner, { deps });
    return deps;
  }

  const violations: string[] = [];

  for (const file of files) {
    const owner = ownerOf(file);
    const text = await readFile(join(repoRoot, file), 'utf8');
    const fileDir = join(repoRoot, file.substring(0, Math.max(0, file.lastIndexOf('/'))));
    const isTest = file.endsWith('.test.ts');
    const isLibrary = owner?.startsWith('packages/arch-') && owner !== 'packages/arch-cli';
    if (isLibrary && !isTest && /process\.env/.test(text)) {
      violations.push(`env-in-library: ${file} reads process.env (pass options instead)`);
    }

    // lw-chg-032 P7.6 (ADR-022 decision 5): set_view_profile code-path boundary.
    if (file === SET_VIEW_PROFILE_MCP_FILE) {
      violations.push(...checkSetViewProfileBoundary(text));
    }

    let match: RegExpExecArray | null;
    importRegex.lastIndex = 0;
    while ((match = importRegex.exec(text)) !== null) {
      const spec = match[1]!;

      // lw-chg-032 P0.3/P7.1 (ADR-022): model modules must not import presentation internals.
      // Model modules live in packages/arch-core/src/schema/; the presentation module
      // lives in packages/arch-core/src/presentation/ (created in P7). The wire-format
      // and render-input modules (arch-project.ts, render-model.ts) sit at src/ level
      // precisely so they can reference both layers without violating this rule.
      const isModelModule = file.startsWith('packages/arch-core/src/schema/');
      const isPresentationImport =
        spec.includes('/presentation/') ||
        spec.startsWith('./presentation') ||
        spec.startsWith('../presentation');
      if (isModelModule && isPresentationImport && !isTest) {
        violations.push(
          `presentation-in-model: ${file} imports ${spec} (model modules must not import presentation)`,
        );
        continue;
      }

      // Behaviour packages (apps/*/src/client/, packages/arch-collab/) must not
      // import presentation internals directly.
      const isBehaviour =
        file.startsWith('apps/') && file.includes('/src/client/') ||
        file.startsWith('packages/arch-collab/');
      if (isBehaviour && isPresentationImport && !isTest) {
        violations.push(
          `presentation-in-behaviour: ${file} imports ${spec} (behaviour must not import presentation internals)`,
        );
        continue;
      }

      if (isRelative(spec)) {
        const resolved = norm(relative(repoRoot, join(fileDir, spec)));
        const targetOwner = ownerOf(resolved);
        if (owner && targetOwner && targetOwner !== owner) {
          violations.push(`relative-cross-package: ${file} imports ${spec} -> ${resolved}`);
        }
        continue;
      }
      const pkgMatch = spec.match(/^(@linked-workspace\/[^/]+)/);
      if (pkgMatch && owner) {
        const deps = await depsOf(owner);
        if (!deps.has(pkgMatch[1]!)) {
          violations.push(`undeclared-dependency: ${file} imports ${spec} but ${owner} does not declare ${pkgMatch[1]}`);
        }
      }
    }
  }

  return violations;
}

async function main(): Promise<void> {
  const violations = await collectBoundaryViolations(process.cwd());
  if (violations.length > 0) {
    console.error('Boundary check failed:\n');
    for (const v of violations) console.error(`- ${v}`);
    process.exit(1);
  }
  console.log('Boundary check passed.');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

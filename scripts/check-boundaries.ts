// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Enforces real package boundaries:
 *  - relative imports stay inside the importing package;
 *  - cross-package imports use the package name and are declared dependencies;
 *  - library packages never read process.env (entry points apps/* and arch-cli do).
 *  - lw-chg-032 P0.3 (ADR-022): model modules (arch-core/src/schema/) never import
 *    from the presentation module (arch-core/src/presentation/), and behaviour
 *    packages never import presentation internals. Initially a no-op (no
 *    presentation module exists yet); enforced from P7 onward.
 */
import { readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const repoRoot = process.cwd();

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

async function main(): Promise<void> {
  const glob = new Bun.Glob('**/*.ts');
  const files = [...glob.scanSync({ cwd: repoRoot })]
    .map(norm)
    .filter((p) => !p.startsWith('node_modules/') && !p.startsWith('dist/') && !p.startsWith('.qwen/'));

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

    let match: RegExpExecArray | null;
    importRegex.lastIndex = 0;
    while ((match = importRegex.exec(text)) !== null) {
      const spec = match[1]!;

      // lw-chg-032 P0.3 (ADR-022): model modules must not import presentation internals.
      // Model modules live in packages/arch-core/src/schema/; the presentation module
      // will live in packages/arch-core/src/presentation/ (created in P7).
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

// SPDX-License-Identifier: AGPL-3.0-only
import { readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

type Rule = {
  name: string;
  appliesToPrefix: string;
  forbiddenImportPrefixes: string[];
};

const repoRoot = process.cwd();

const rules: Rule[] = [
  {
    name: 'arch-core is domain-only',
    appliesToPrefix: 'packages/arch-core/src/',
    forbiddenImportPrefixes: [
      'packages/arch-render/',
      'packages/arch-export/',
      'packages/arch-collab/',
      'packages/arch-agent/',
      'packages/arch-cli/',
      'apps/',
    ],
  },
  {
    name: 'arch-render does not depend on collab/agent/apps',
    appliesToPrefix: 'packages/arch-render/src/',
    forbiddenImportPrefixes: ['packages/arch-collab/', 'packages/arch-agent/', 'apps/'],
  },
  {
    name: 'arch-export does not depend on collab/agent/apps',
    appliesToPrefix: 'packages/arch-export/src/',
    forbiddenImportPrefixes: ['packages/arch-collab/', 'packages/arch-agent/', 'apps/'],
  },
  {
    name: 'arch-agent does not depend on apps',
    appliesToPrefix: 'packages/arch-agent/src/',
    forbiddenImportPrefixes: ['apps/'],
  },
];

const importRegex =
  /(?:import\s+[^'"]*from\s+|import\s*\(\s*|export\s+[^'"]*from\s+)["']([^"']+)["']/g;

function isRelative(specifier: string): boolean {
  return specifier.startsWith('./') || specifier.startsWith('../');
}

function normalizeRelPath(pathLike: string): string {
  return pathLike.replaceAll('\\', '/');
}

function applies(file: string, rule: Rule): boolean {
  return file.startsWith(rule.appliesToPrefix);
}

async function main(): Promise<void> {
  const glob = new Bun.Glob('**/*.ts');
  const files = [...glob.scanSync({ cwd: repoRoot })]
    .map(normalizeRelPath)
    .filter((p) => !p.startsWith('node_modules/') && !p.startsWith('dist/'));

  const violations: string[] = [];

  for (const file of files) {
    if (file.endsWith('.test.ts')) continue;
    const fileAbs = join(repoRoot, file);
    const text = await readFile(fileAbs, 'utf8');
    const fileDir = join(repoRoot, file.substring(0, Math.max(0, file.lastIndexOf('/'))));
    let match: RegExpExecArray | null;
    while ((match = importRegex.exec(text)) !== null) {
      const spec = match[1]!;
      if (!isRelative(spec)) continue;
      const resolved = normalizeRelPath(relative(repoRoot, join(fileDir, spec)));
      for (const rule of rules) {
        if (!applies(file, rule)) continue;
        for (const forbiddenPrefix of rule.forbiddenImportPrefixes) {
          if (resolved.startsWith(forbiddenPrefix)) {
            violations.push(
              `${rule.name}: ${file} imports ${spec} -> ${resolved} (forbidden: ${forbiddenPrefix})`,
            );
          }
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

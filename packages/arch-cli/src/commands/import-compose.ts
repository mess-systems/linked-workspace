// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-034 AC-13: import:compose is a thin alias over the ingest pipeline.
 * It delegates to the compose ingest adapter (which delegates to the single
 * canonical Compose parser in @linked-workspace/arch-import). No duplicate
 * Compose parsing logic lives in this file.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, resolve } from 'node:path';
import { stringifyArchProject } from '@linked-workspace/arch-core';
import { composeAdapter } from '../ingest/adapters/compose.js';
import { extractTarget, type ResolvedTarget } from '../target.js';

const USAGE =
  'Usage: bun run import:compose -- [--target <name>] --file <docker-compose.yml> [--out <file.archjson>] [--name <project-name>] [--view <id>]\n' +
  'With --target, a relative --file resolves against the target projectRoot and --out defaults to <archjsonDir>/<name>.archjson.\n' +
  'IDs are deterministic, so re-importing the same compose file is idempotent.';

function parseArgs(
  argv: string[],
  target?: ResolvedTarget,
): { file: string; out: string; name?: string; viewId?: string } {
  let file: string | undefined;
  let out: string | undefined;
  let name: string | undefined;
  let viewId: string | undefined;
  const missing = (flag: string) => new Error(`Missing value for ${flag}. ${USAGE}`);

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    const next = () => {
      const v = argv[i + 1];
      if (!v || v.startsWith('--')) throw missing(a);
      i++;
      return argv[i]!;
    };
    if (a === '--file') {
      file = next();
      continue;
    }
    if (a === '--out') {
      out = next();
      continue;
    }
    if (a === '--name') {
      name = next();
      continue;
    }
    if (a === '--view') {
      viewId = next();
      continue;
    }
    throw new Error(`Unexpected argument: ${a}. ${USAGE}`);
  }

  if (!file) throw new Error(USAGE);
  const resolvedFile = isAbsolute(file) || !target ? resolve(file) : resolve(target.projectRoot, file);

  let resolvedOut: string;
  if (out) {
    resolvedOut = isAbsolute(out) || !target ? resolve(out) : resolve(target.archjsonDir, out);
  } else if (target) {
    const stem = name ?? basename(dirname(resolvedFile)) ?? 'compose-import';
    resolvedOut = join(target.archjsonDir, `${stem}.archjson`);
  } else {
    const stem = basename(resolvedFile, extname(resolvedFile));
    resolvedOut = resolve(`${stem}.archjson`);
  }
  return { file: resolvedFile, out: resolvedOut, name, viewId };
}

async function main(): Promise<void> {
  const { target, rest } = extractTarget(process.argv.slice(2));
  const { file, out, name, viewId } = parseArgs(rest, target);
  // AC-13: delegate to the compose ingest adapter (single parsing path).
  const project = await composeAdapter.readProject(file, { name, viewId });
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, stringifyArchProject(project), 'utf8');
  console.log(
    `imported ${project.elements.length} element(s), ${project.relations.length} relation(s) from ${file}`,
  );
  console.log('wrote', out);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

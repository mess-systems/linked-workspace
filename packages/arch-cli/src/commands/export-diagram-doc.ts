// SPDX-License-Identifier: AGPL-3.0-only
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { loadArchProject } from '@linked-workspace/arch-core';
import { renderArchJsonToPngBuffer } from '@linked-workspace/arch-render/headless';
import { prependDiagramImageAfterTitle, renderArchProjectToMarkdown } from '@linked-workspace/arch-export';
import { markdownRelativeImageHref } from '@linked-workspace/arch-export/node';
import { extractTarget, resolveTargetInput, resolveTargetOut, type ResolvedTarget , repoRoot } from '../target.js';
import { emitJson, jsonFailure, takeJsonFlag } from './cli-json.js';

const USAGE =
  'Usage: bun run export:diagram-doc -- [--target <name>] [--json] --input <file.archjson> [--out <file.md>] [--png <file.png>] [--view <id>]\n' +
  'With --target, --out defaults to <outDir>/<input stem>.md and relative paths resolve against the target.\n' +
  'Omitting --view on a multi-view project uses the first view for both Markdown and the embedded PNG.';

function parseArgs(argv: string[], target?: ResolvedTarget): { input: string; out: string; png: string; viewId?: string } {
  let input: string | undefined;
  let out: string | undefined;
  let png: string | undefined;
  let viewId: string | undefined;
  const missing = (flag: string) => new Error(`Missing value for ${flag}. ${USAGE}`);

  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--view') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--') || v === '-') {
        throw missing('--view');
      }
      viewId = argv[++i];
      continue;
    }
    if (argv[i] === '--input') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--') || v === '-') {
        throw missing('--input');
      }
      input = argv[++i];
      continue;
    }
    if (argv[i] === '--out') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--') || v === '-') {
        throw missing('--out');
      }
      out = argv[++i];
      continue;
    }
    if (argv[i] === '--png') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--') || v === '-') {
        throw missing('--png');
      }
      png = argv[++i];
      continue;
    }
    if (argv[i].startsWith('-')) {
      throw new Error(`Unknown flag: ${argv[i]}. ${USAGE}`);
    }
    throw new Error(`Unexpected argument: ${argv[i]}. ${USAGE}`);
  }
  if (!input || (!out && !target)) {
    throw new Error(USAGE);
  }
  const resolvedInput = resolveTargetInput(input, target);
  const resolvedOut = out
    ? resolveTargetOut(out, target)
    : join(target!.outDir, `${basename(resolvedInput, extname(resolvedInput))}.md`);
  const ext = extname(resolvedOut);
  const base = ext ? basename(resolvedOut, ext) : basename(resolvedOut);
  const resolvedPng = png
    ? resolveTargetOut(png, target)
    : resolve(join(dirname(resolvedOut), `${base}.png`));
  if (resolvedPng === resolvedOut) {
    throw new Error('--png must not be the same path as --out');
  }
  return { input: resolvedInput, out: resolvedOut, png: resolvedPng, viewId };
}

async function main(): Promise<void> {
  const { json, rest: argv } = takeJsonFlag(process.argv.slice(2));
  try {
  const { target, rest } = extractTarget(argv);
  const { input, out, png, viewId } = parseArgs(rest, target);
  const raw = await readFile(input, 'utf8');
  const project = loadArchProject(raw);
  if (project.views.length === 0) {
    throw new Error('Project has no views; cannot emit diagram-doc.');
  }
  const firstViewId = project.views[0]!.id;
  const targetDefault =
    target?.defaultView && project.views.some((v) => v.id === target.defaultView)
      ? target.defaultView
      : undefined;
  const effectiveViewId = viewId ?? targetDefault ?? firstViewId;
  const title = `Architecture diagram (${basename(input)})`;
  const body = renderArchProjectToMarkdown(project, {
    baseTitle: title,
    viewId: effectiveViewId,
  });
  const rel = markdownRelativeImageHref(out, png);
  const combined = prependDiagramImageAfterTitle(body, rel);

  const pngBuf = await renderArchJsonToPngBuffer(raw, { fontsDir: join(repoRoot(), 'apps/workspace/public/fonts'), viewId: effectiveViewId });
  await mkdir(dirname(png), { recursive: true });
  await mkdir(dirname(out), { recursive: true });
  await writeFile(png, pngBuf);
  await writeFile(out, combined, 'utf8');
  if (json) {
    emitJson({ ok: true, input, out, png, bytes: Buffer.byteLength(combined, 'utf8') });
  } else {
    console.log('wrote', png);
    console.log('wrote', out);
  }
  } catch (e) {
    if (json) jsonFailure(e, 'EXPORT_FAILED');
    throw e;
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

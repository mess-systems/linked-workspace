// SPDX-License-Identifier: AGPL-3.0-only
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { DEFAULT_VIEW_ID, loadArchProject } from '@linked-workspace/arch-core';
import { prependDiagramImageAfterTitle, renderArchProjectToMarkdown } from '@linked-workspace/arch-export';
import { markdownRelativeImageHref } from '@linked-workspace/arch-export/node';
import { renderArchJsonToPngBuffer } from '@linked-workspace/arch-render/headless';
import { extractTarget, resolveTargetInput, resolveTargetOut , repoRoot } from '../target.js';
import { parseMarkdownExportArgs } from './export-markdown-args.js';
import { emitJson, jsonFailure, takeJsonFlag } from './cli-json.js';

function siblingPngPath(mdOutPath: string): string {
  const d = dirname(mdOutPath);
  const ext = extname(mdOutPath);
  const stem = ext ? basename(mdOutPath, ext) : basename(mdOutPath);
  return join(d, `${stem}.png`);
}

async function main(): Promise<void> {
  const { json, rest: argv } = takeJsonFlag(process.argv.slice(2));
  try {
    const { target, rest } = extractTarget(argv);
    const { input, out, withPng, viewId } = parseMarkdownExportArgs(rest, {
      resolveInput: (p) => resolveTargetInput(p, target),
      resolveOut: (p) => resolveTargetOut(p, target),
      defaultOutFor: target
        ? (resolvedInput) =>
            join(target.outDir, `${basename(resolvedInput, extname(resolvedInput))}.md`)
        : undefined,
    });
    const raw = await readFile(input, 'utf8');
    const project = loadArchProject(raw);
    const title = `Architecture diagram (${basename(input)})`;
    let body = renderArchProjectToMarkdown(project, { baseTitle: title, viewId });
    let pngPath: string | undefined;

    if (withPng) {
      pngPath = siblingPngPath(out);
      const pngView = viewId ?? DEFAULT_VIEW_ID;
      const pngBuf = await renderArchJsonToPngBuffer(raw, { fontsDir: join(repoRoot(), 'apps/workspace/public/fonts'), viewId: pngView });
      await mkdir(dirname(pngPath), { recursive: true });
      await mkdir(dirname(out), { recursive: true });
      await writeFile(pngPath, pngBuf);
      const rel = markdownRelativeImageHref(out, pngPath);
      body = prependDiagramImageAfterTitle(body, rel);
      if (!json) console.log('wrote', pngPath);
    }

    await writeFile(out, body, 'utf8');
    if (json) {
      emitJson({
        ok: true,
        input,
        out,
        bytes: Buffer.byteLength(body, 'utf8'),
        ...(pngPath ? { png: pngPath } : {}),
      });
    } else {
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

// SPDX-License-Identifier: AGPL-3.0-only
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_VIEW_ID } from '@linked-workspace/arch-core';
import { loadIconPacks, renderArchJsonFileToPngBuffer } from '@linked-workspace/arch-render/headless';
import { extractTarget, resolveTargetInput, resolveTargetOut, type ResolvedTarget } from '../target.js';
import { createHash } from 'node:crypto';
import { emitJson, jsonFailure, takeJsonFlag } from './cli-json.js';

const headlessDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(headlessDir, '../../../..');
const defaultFixturePath = join(repoRoot, 'tools/fixtures/arch-diagram/sample.archjson');
const defaultOutPath = join(repoRoot, 'tools/out/render-fixture/fixture.png');
const defaultPacksDir = join(repoRoot, 'apps/workspace/public/icons/packs');

const USAGE =
  'Usage: bun packages/arch-cli/src/commands/render-fixture.ts [--target <name>] [--json] [--input <file.archjson>] [--out <file.png>] [--view <viewId>] [--time-layer <id|base>] [--skip-time-layer <id> ...] [--packs-dir <dir>]';

function parseHeadlessArgs(argv: string[], target?: ResolvedTarget): {
  input: string;
  out: string;
  viewId: string;
  timeLayerId?: 'base' | string;
  skipTimeLayerIds?: Set<string>;
  packsDir: string;
} {
  let input = defaultFixturePath;
  let out: string | undefined;
  let viewId = target?.defaultView ?? DEFAULT_VIEW_ID;
  let timeLayerId: 'base' | string | undefined;
  const skipTimeLayerIds = new Set<string>();
  let packsDir = defaultPacksDir;
  const missing = (flag: string) => new Error(`Missing value for ${flag}. ${USAGE}`);

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--input') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--') || v === '-') {
        throw missing('--input');
      }
      input = resolveTargetInput(argv[++i]!, target);
      continue;
    }
    if (a === '--out') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--') || v === '-') {
        throw missing('--out');
      }
      out = resolveTargetOut(argv[++i]!, target);
      continue;
    }
    if (a === '--view') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--') || v === '-') {
        throw missing('--view');
      }
      viewId = argv[++i]!;
      continue;
    }
    if (a === '--time-layer') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--') || v === '-') {
        throw missing('--time-layer');
      }
      timeLayerId = argv[++i]!;
      continue;
    }
    if (a === '--skip-time-layer') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--') || v === '-') {
        throw missing('--skip-time-layer');
      }
      skipTimeLayerIds.add(argv[++i]!);
      continue;
    }
    if (a === '--packs-dir') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--') || v === '-') {
        throw missing('--packs-dir');
      }
      packsDir = argv[++i]!;
      continue;
    }
    if (a.startsWith('-')) {
      throw new Error(`Unknown flag: ${a}. ${USAGE}`);
    }
    throw new Error(`Unexpected argument: ${a}. ${USAGE}`);
  }

  const resolvedOut =
    out ??
    (target
      ? join(target.outDir, `${basename(input, extname(input))}.png`)
      : defaultOutPath);

  return {
    input,
    out: resolvedOut,
    viewId,
    timeLayerId,
    skipTimeLayerIds: skipTimeLayerIds.size > 0 ? skipTimeLayerIds : undefined,
    packsDir,
  };
}

async function main(): Promise<void> {
  const { json, rest: argv } = takeJsonFlag(process.argv.slice(2));
  try {
    const { target, rest } = extractTarget(argv);
    const { input, out, viewId, timeLayerId, skipTimeLayerIds, packsDir } = parseHeadlessArgs(rest, target);
    // lw-chg-027 AC-5: headless CLI renders vendor pack icons like the server export does.
    const { packs } = await loadIconPacks(packsDir);
    const buf = await renderArchJsonFileToPngBuffer(input, {
      viewId,
      timeLayerId,
      skipTimeLayerIds,
      // lw-chg-003: render with the repository fonts only (private aliases).
      fontsDir: join(repoRoot, 'apps/workspace/public/fonts'),
      iconPacks: packs,
    });
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, buf);
    if (json) {
      emitJson({
        ok: true,
        input,
        out,
        viewId,
        bytes: buf.length,
        sha256: `sha256:${createHash('sha256').update(buf).digest('hex')}`,
      });
    } else {
      console.log('wrote', out);
    }
  } catch (err) {
    if (json) jsonFailure(err, 'RENDER_FAILED');
    throw err;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

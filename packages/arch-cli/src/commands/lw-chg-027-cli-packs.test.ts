// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-027 AC-5: the headless CLI loads icon packs like the server export does.
 * Rendering the same model with the fixture packs dir and with an empty dir must
 * produce different PNGs (the pack icon is drawn only in the first case). The
 * fixture pack lives in tools/fixtures/icon-packs; the CLI takes one packs
 * directory, so the test copies the fixture pack into a temporary one and the
 * CLI default stays apps/workspace/public/icons/packs.
 */
import { expect, test } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm, cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const repoRoot = join(fileURLToPath(new URL('.', import.meta.url)), '../../../..');
const SCRIPT = join(repoRoot, 'packages/arch-cli/src/commands/render-fixture.ts');
const FIXTURE_PACKS = join(repoRoot, 'tools/fixtures/icon-packs');

test('[lw-chg-027-add-element-set/AC-5] CLI render draws pack icons; empty packs dir falls back', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lw-027-cli-'));
  try {
    const input = join(dir, 'm.archjson');
    await writeFile(
      input,
      JSON.stringify({
        name: 'm',
        elements: [{ id: 'vm', type: 'NODE', name: 'VM', properties: { provider: 'fixturecloud', kind: 'compute' } }],
        relations: [],
        views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'vm', x: 40, y: 40 }], viewEdges: [] }],
      }),
    );
    const packs = join(dir, 'packs');
    await cp(FIXTURE_PACKS, packs, { recursive: true });
    const empty = join(dir, 'empty-packs');
    await mkdir(empty, { recursive: true });
    const outWith = join(dir, 'with.png');
    const outWithout = join(dir, 'without.png');
    await run('bun', [SCRIPT, '--input', input, '--out', outWith, '--packs-dir', packs], { cwd: repoRoot });
    await run('bun', [SCRIPT, '--input', input, '--out', outWithout, '--packs-dir', empty], { cwd: repoRoot });
    const a = await readFile(outWith);
    const b = await readFile(outWithout);
    expect(a.equals(b)).toBe(false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}, 60_000);

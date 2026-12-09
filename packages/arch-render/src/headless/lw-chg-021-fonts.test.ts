// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-021 AC-1 (friction F3): headless PNG must render Latin and Cyrillic with
 * real glyphs. The merged headless faces must rasterise exactly like a
 * single-script registration of the same script, and differently from the
 * wrong-script registration that produced tofu.
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, copyFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderArchJsonToPngBuffer } from './render.js';

const REPO_FONTS = join(fileURLToPath(new URL('.', import.meta.url)), '../../../../apps/workspace/public/fonts');

function model(label: string): string {
  return JSON.stringify({
    name: 'fonts',
    elements: [{ id: 'a', type: 'APPLICATION_COMPONENT', name: label }],
    relations: [],
    views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'a', x: 40, y: 40 }], viewEdges: [] }],
  });
}

async function singleScriptFontsDir(script: 'latin' | 'cyrillic'): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'lw-021-fonts-'));
  const manifest = JSON.parse(await (await import('node:fs/promises')).readFile(join(REPO_FONTS, 'fonts-manifest.json'), 'utf8')) as {
    file: string;
    family: string;
    weight: number;
  }[];
  const kept = manifest.filter((e) => e.file.includes(`-${script}-`));
  await mkdir(dir, { recursive: true });
  for (const e of kept) await copyFile(join(REPO_FONTS, e.file), join(dir, e.file));
  await writeFile(join(dir, 'fonts-manifest.json'), JSON.stringify(kept), 'utf8');
  return dir;
}

describe('lw-chg-021 headless font coverage', () => {
  it('[lw-chg-021-agent-dogfooding-fixes/AC-1] Latin labels render like a Latin-only registration, not like the Cyrillic-first tofu', async () => {
    const latinDir = await singleScriptFontsDir('latin');
    const merged = await renderArchJsonToPngBuffer(model('API Gateway'), { fontsDir: REPO_FONTS });
    const latinOnly = await renderArchJsonToPngBuffer(model('API Gateway'), { fontsDir: latinDir });
    // If the merged face resolved to a Cyrillic-first subset (the F3 tofu), the
    // raster would differ from a genuine Latin registration.
    expect(merged.equals(latinOnly)).toBe(true);
  });

  it('[lw-chg-021-agent-dogfooding-fixes/AC-1] Cyrillic labels render like a Cyrillic-only registration', async () => {
    const cyrillicDir = await singleScriptFontsDir('cyrillic');
    const merged = await renderArchJsonToPngBuffer(model('\u0428\u043b\u044e\u0437 API'), { fontsDir: REPO_FONTS });
    const cyrillicOnly = await renderArchJsonToPngBuffer(model('\u0428\u043b\u044e\u0437 API'), { fontsDir: cyrillicDir });
    expect(merged.equals(cyrillicOnly)).toBe(true);
  });
});

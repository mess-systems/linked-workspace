#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Copy self-hosted brand fonts from @fontsource packages into
 * apps/workspace/public/fonts and generate public/styles/fonts.css.
 * Run after `bun install`. Fonts are SIL OFL 1.1 (see NOTICE and the LICENSE
 * files copied next to them).
 *
 * lw-chg-003: faces are registered under PRIVATE family aliases
 * (lw-plex-sans, lw-plex-mono, lw-noto-sc) so a system-installed font cannot
 * shadow the repository files on the canvas, in the UI or in headless PNGs.
 * Noto Sans SC ships as unicode-range slices (weights 400/700 only), so a page
 * without Chinese text never requests a Chinese file.
 *
 * A manifest fonts/fonts-manifest.json maps each file to its alias + weight so
 * the headless renderer can register the same aliases from the same files.
 */
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(repoRoot, 'apps/workspace/public/fonts');
const cssOut = join(repoRoot, 'apps/workspace/public/styles/fonts.css');

const ALIAS = {
  '@fontsource/ibm-plex-sans': 'lw-plex-sans',
  '@fontsource/ibm-plex-mono': 'lw-plex-mono',
  '@fontsource/noto-sans-sc': 'lw-noto-sc',
} as const;

/** Files to copy per package: exact names for Plex, weight-filtered slices for Noto. */
const WANTED: Record<string, (file: string) => boolean> = {
  '@fontsource/ibm-plex-sans': (f) =>
    /^ibm-plex-sans-(latin|cyrillic)-(400|500|600)-normal\.woff2$/.test(f),
  '@fontsource/ibm-plex-mono': (f) =>
    /^ibm-plex-mono-(latin|cyrillic)-(400|500)-normal\.woff2$/.test(f),
  '@fontsource/noto-sans-sc': (f) =>
    // only the numbered unicode-range slices of the chinese-simplified subset
    // (the full per-weight file is intentionally NOT shipped: slices cover the
    // same glyphs and are fetched on demand)
    /^noto-sans-sc-\d+-(400|700)-normal\.woff2$/.test(f),
};

async function filesDir(pkg: string): Promise<string> {
  const base = join(repoRoot, 'node_modules', pkg, 'files');
  try {
    await readdir(base);
    return base;
  } catch {
    // bun may nest under .bun
    const bunDir = join(repoRoot, 'node_modules/.bun');
    const entries = await readdir(bunDir);
    const hit = entries.find((e) => e.startsWith(`@fontsource+${pkg.split('/')[1]}@`));
    if (!hit) throw new Error(`Could not find files/ for ${pkg}; run bun install`);
    return join(bunDir, hit, 'node_modules', pkg, 'files');
  }
}

/** Parse a fontsource per-weight css into @font-face blocks keyed by file name. */
function parseFontFaces(css: string): Map<string, { weight: number; unicodeRange: string }> {
  const out = new Map<string, { weight: number; unicodeRange: string }>();
  const re = /@font-face\s*{([^}]*)}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css)) !== null) {
    const body = m[1]!;
    const file = /url\(\.\/files\/([^)]+?\.woff2)\)/.exec(body)?.[1];
    const weight = Number(/font-weight:\s*(\d+)/.exec(body)?.[1]);
    const ur = /unicode-range:\s*([^;]+);/.exec(body)?.[1]?.trim();
    if (file && weight && ur) out.set(file, { weight, unicodeRange: ur });
  }
  return out;
}

type ManifestEntry = { file: string; family: string; weight: number; unicodeRange?: string };
const manifest: ManifestEntry[] = [];
const cssBlocks: string[] = [];

await mkdir(outDir, { recursive: true });

for (const [pkg, alias] of Object.entries(ALIAS)) {
  const dir = await filesDir(pkg);
  const all = await readdir(dir);
  const wanted = all.filter((f) => WANTED[pkg]!(f)).sort();
  // weight css for unicode ranges (fontsource per-weight files: <weight>.css)
  const faces = new Map<string, { weight: number; unicodeRange: string }>();
  for (const w of new Set(wanted.map((f) => /-(\d+)-normal\.woff2$/.exec(f)?.[1]))) {
    try {
      const css = await readFile(join(repoRoot, 'node_modules', pkg, `${w}.css`), 'utf8');
      for (const [file, info] of parseFontFaces(css)) faces.set(file, info);
    } catch {
      /* package without per-weight css */
    }
  }
  for (const file of wanted) {
    await copyFile(join(dir, file), join(outDir, file));
    const info = faces.get(file) ?? {
      weight: Number(/-(\d+)-normal\.woff2$/.exec(file)?.[1] ?? 400),
      unicodeRange: '',
    };
    manifest.push({ file, family: alias, weight: info.weight, unicodeRange: info.unicodeRange || undefined });
    cssBlocks.push(
      [
        '@font-face {',
        `  font-family: '${alias}';`,
        '  font-style: normal;',
        '  font-display: swap;',
        `  font-weight: ${info.weight};`,
        `  src: url('/fonts/${file}') format('woff2');`,
        info.unicodeRange ? `  unicode-range: ${info.unicodeRange};` : null,
        '}',
      ]
        .filter(Boolean)
        .join('\n'),
    );
    console.log('copied', file);
  }
  // licence next to the fonts
  try {
    await copyFile(
      join(repoRoot, 'node_modules', pkg, 'LICENSE'),
      join(outDir, `LICENSE-${pkg.split('/')[1]}.txt`),
    );
  } catch {
    /* no LICENSE file in package */
  }
}

cssBlocks.push(
  '/* lw-chg-003: brand token stacks reference the private aliases so system fonts cannot shadow them. */',
  ':root {',
  '  --font-sans: "lw-plex-sans", "lw-noto-sc", system-ui, sans-serif;',
  '  --font-mono: "lw-plex-mono", ui-monospace, monospace;',
  '  --font-zh: "lw-noto-sc", sans-serif;',
  '}',
);

await writeFile(cssOut, '/* Generated by scripts/sync-brand-fonts.ts. Self-hosted IBM Plex + Noto Sans SC (SIL OFL 1.1). */\n\n' + cssBlocks.join('\n\n') + '\n');
await writeFile(join(outDir, 'fonts-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`wrote ${cssOut} (${cssBlocks.length} faces) and fonts-manifest.json (${manifest.length} files)`);

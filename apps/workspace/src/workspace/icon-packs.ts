// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-020-canvas-type-icons: server-side icon-pack loader. Reads
 * `<packsDir>/<pack>/manifest.json` + SVG assets; validates every manifest against
 * the arch-core schema (license and source URL are mandatory, AC-5), and
 * skips invalid packs with a logged warning - startup never crashes (AC-1).
 * Adding a pack is a data-only change: drop a directory in and restart (AC-4).
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { iconPackManifestSchema, type LoadedIconPack } from '@linked-workspace/arch-core';

export type IconPackLoadResult = {
  packs: LoadedIconPack[];
  warnings: string[];
};

/** Public summary for the client (Library panel + canvas icon loading). */
export function packSummaries(packs: readonly LoadedIconPack[]): {
  id: string;
  name: string;
  license: string;
  source: string;
  entries: { provider: string; kind?: string; type?: string; asset: string }[];
}[] {
  return packs.map((p) => ({
    id: p.manifest.id,
    name: p.manifest.name,
    license: p.manifest.license,
    source: p.manifest.source,
    entries: p.manifest.entries.map((e) => ({
      provider: e.provider,
      ...(e.kind !== undefined ? { kind: e.kind } : {}),
      ...(e.type !== undefined ? { type: e.type } : {}),
      asset: e.asset,
    })),
  }));
}

export async function loadIconPacks(packsDir: string): Promise<IconPackLoadResult> {
  const warnings: string[] = [];
  const packs: LoadedIconPack[] = [];
  let dirs: string[] = [];
  try {
    dirs = (await readdir(packsDir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return { packs, warnings }; // no packs directory: no packs, no warnings
  }
  for (const dir of dirs.sort()) {
    const packDir = join(packsDir, dir);
    try {
      const raw = await readFile(join(packDir, 'manifest.json'), 'utf8');
      const parsed = iconPackManifestSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) {
        warnings.push(`icon pack "${dir}": invalid manifest (${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}) - skipped`);
        continue;
      }
      const manifest = parsed.data;
      if (manifest.id !== dir) {
        warnings.push(`icon pack "${dir}": manifest id "${manifest.id}" does not match the directory name - skipped`);
        continue;
      }
      const assets: Record<string, string> = {};
      const wanted = new Set(manifest.entries.map((e) => e.asset));
      for (const asset of wanted) {
        try {
          assets[asset] = await readFile(join(packDir, asset), 'utf8');
        } catch {
          warnings.push(`icon pack "${dir}": missing asset "${asset}" - skipped`);
          throw new Error('missing asset');
        }
      }
      packs.push({ manifest, dir: packDir, assets });
    } catch {
      /* warning already recorded; skip this pack */
    }
  }
  return { packs, warnings };
}

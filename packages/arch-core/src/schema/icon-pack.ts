// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-020-canvas-type-icons: icon packs are DATA. A pack is a directory with
 * `manifest.json` (id, name, license, source URL, entries mapping
 * `{provider, kind|type}` to an SVG asset) plus the SVG files. Licensing
 * metadata is mandatory: a manifest without `license` or `source` is rejected
 * at load. Resolution is by element properties (`provider`, optional `kind`)
 * or the element `type` - never by hardcoded vendor names in renderer code.
 */
import { z } from 'zod';

/** One manifest entry: match rule + the SVG asset file inside the pack dir. */
export const iconPackEntrySchema = z
  .object({
    provider: z.string().min(1).max(120),
    kind: z.string().min(1).max(120).optional(),
    type: z.string().min(1).max(120).optional(),
    /** Asset file name inside the pack directory (single path segment, .svg). */
    asset: z.string().regex(/^[A-Za-z0-9._-]+\.svg$/, 'asset must be a single .svg file name'),
  })
  .refine((e) => e.kind !== undefined || e.type !== undefined, {
    message: 'entry needs at least one of kind / type',
  });

export const iconPackManifestSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, 'lowercase id, digits and hyphens'),
  name: z.string().min(1).max(120),
  /** SPDX license id or short name; mandatory (AC-5). */
  license: z.string().min(1).max(120),
  /** Source URL of the artwork; mandatory (AC-5). */
  source: z.string().url(),
  entries: z.array(iconPackEntrySchema).min(1).max(500),
});

export type IconPackEntry = z.infer<typeof iconPackEntrySchema>;
export type IconPackManifest = z.infer<typeof iconPackManifestSchema>;

/** A validated pack with its SVG assets in memory (asset file name -> SVG text). */
export type LoadedIconPack = {
  manifest: IconPackManifest;
  /** Directory the pack was loaded from (server-side loaders only). */
  dir?: string;
  assets: Record<string, string>;
};

export type PackIconHit = {
  pack: LoadedIconPack;
  entry: IconPackEntry;
  svg: string;
  /** Stable key of the resolved image, `${packId}/${asset}`. */
  imageKey: string;
};

function prop(properties: Record<string, unknown> | undefined, key: string): string | undefined {
  const v = properties?.[key];
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

/**
 * Resolve the pack icon for an element: `provider` (case-insensitive) plus
 * `kind` from properties or `type` of the element. First matching pack entry
 * wins; null when nothing matches (caller falls back to the shape/type icon).
 */
export function resolvePackIcon(
  properties: Record<string, unknown> | undefined,
  elementType: string,
  packs: readonly LoadedIconPack[],
): PackIconHit | null {
  const provider = prop(properties, 'provider')?.toLowerCase();
  if (!provider) return null;
  const kind = prop(properties, 'kind');
  for (const pack of packs) {
    for (const entry of pack.manifest.entries) {
      if (entry.provider.toLowerCase() !== provider) continue;
      const matchesKind = entry.kind !== undefined && kind !== undefined && entry.kind === kind;
      const matchesType = entry.type !== undefined && entry.type === elementType;
      if (!matchesKind && !matchesType) continue;
      const svg = pack.assets[entry.asset];
      if (!svg) continue;
      return { pack, entry, svg, imageKey: `${pack.manifest.id}/${entry.asset}` };
    }
  }
  return null;
}

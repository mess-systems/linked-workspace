// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-020-canvas-type-icons: client-side icon-pack loading. The server
 * validates manifests at startup and serves summaries via /api/icon-packs;
 * the SVG assets are static files under /icons/packs/<pack>/<asset>. The
 * renderer gets a PackIconContext (packs with SVG text + decoded images).
 * Adding a pack is a data-only change: new directory, restart (AC-4).
 */
import type { LoadedIconPack } from '@linked-workspace/arch-core';
import type { PackIconContext, PackIconImages } from '@linked-workspace/arch-render';

export type IconPackSummary = {
  id: string;
  name: string;
  license: string;
  source: string;
  entries: { provider: string; kind?: string; type?: string; asset: string }[];
};

let summariesPromise: Promise<IconPackSummary[]> | null = null;

/** Pack summaries for the Library panel (cached per page load). */
export function iconPackSummaries(): Promise<IconPackSummary[]> {
  summariesPromise ??= fetch('/api/icon-packs')
    .then((r) => (r.ok ? (r.json() as Promise<{ packs: IconPackSummary[] }>) : { packs: [] }))
    .then((b) => b.packs)
    .catch(() => []);
  return summariesPromise;
}

/**
 * Load all valid packs with their SVG assets and decode the images for the
 * canvas renderer. Returns null when no packs are loaded (fallback path, AC-3).
 */
export async function loadPackIconContext(): Promise<PackIconContext | null> {
  const summaries = await iconPackSummaries();
  if (summaries.length === 0) return null;
  const packs: LoadedIconPack[] = [];
  const images: PackIconImages = new Map();
  await Promise.all(
    summaries.map(async (summary) => {
      const assets: Record<string, string> = {};
      await Promise.all(
        summary.entries.map(async (e) => {
          const res = await fetch(`/icons/packs/${encodeURIComponent(summary.id)}/${encodeURIComponent(e.asset)}`);
          if (res.ok) assets[e.asset] = await res.text();
        }),
      );
      packs.push({ manifest: { ...summary, entries: summary.entries }, assets });
      for (const [asset, svg] of Object.entries(assets)) {
        const img = new Image();
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        await img.decode().catch(() => undefined);
        images.set(`${summary.id}/${asset}`, img);
      }
    }),
  );
  if (packs.length === 0) return null;
  return { packs, images };
}

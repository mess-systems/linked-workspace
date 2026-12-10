// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-025: write-target layer kind. The base model is `base`; any named
 * time-slice layer (e.g. 2026-q4) is an `override`. Policy rules match the
 * kind, never a literal layer name (AC-1).
 */
export type LayerKind = 'base' | 'override';

export function layerKindOf(layer: string | undefined): LayerKind {
  return layer !== undefined && layer !== '' && layer !== 'base' ? 'override' : 'base';
}

/** Policy resource for a write targeting the given layer. */
export function writeResourceFor(layer: string | undefined, base: Record<string, unknown>): Record<string, unknown> {
  const id = layer ?? 'base';
  return { ...base, layer: id, layerKind: layerKindOf(layer) };
}

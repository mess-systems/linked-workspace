// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-022: write policy resources carry the model and the catalog as OPA
 * data documents, plus a content revision for the TTL cache key (AC-4).
 */
import { createHash } from 'node:crypto';
import { CATALOG_TYPES } from '@linked-workspace/arch-core';
import { writeResourceFor } from './layer-kind.js';

/** Catalog-meta as an OPA data document shape (types by name). */
export const CATALOG_DOC: Record<string, unknown> = { types: CATALOG_TYPES };

/** Short content hash of a model; changes whenever the model changes. */
export function modelRevisionOf(project: unknown): string {
  return createHash('sha256').update(JSON.stringify(project) ?? '').digest('hex').slice(0, 16);
}

/**
 * Policy resource for a model write: the post-write model and the catalog go
 * in as data so graph rules can evaluate them; the layer kind comes from the
 * target time layer (lw-chg-025).
 */
export function modelWriteResource(
  layer: string | undefined,
  base: Record<string, unknown>,
  model: unknown,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return writeResourceFor(layer, { ...base, model, catalog: CATALOG_DOC, ...extra });
}

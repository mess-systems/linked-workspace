// SPDX-License-Identifier: AGPL-3.0-only
import metadata from '../../../../metamodel/catalog-meta.json' with { type: 'json' };
import { ARCH_ELEMENT_SEMANTICS, ARCH_RELATION_TYPES } from './arch-types.js';

export type CatalogRelationRule = { type: string; direction: 'out' | 'in' | 'both' };
export type CatalogPropertyDef =
  | { aspect: string; values: string[] }
  | { aspect: string; format: string };
export type CatalogTypeMeta = {
  allowedRelations: CatalogRelationRule[];
  properties: { required: string[]; optional: string[] };
  defaultSize: { w: number; h: number };
  example: { type: string; name: string; properties?: Record<string, string> };
};

export const CATALOG_PROPERTIES: Record<string, CatalogPropertyDef> = metadata.properties;
const defaults = metadata.types as Record<string, CatalogTypeMeta>;
export const CATALOG_TYPES: Record<string, CatalogTypeMeta> = Object.fromEntries(
  Object.entries(ARCH_ELEMENT_SEMANTICS).map(([type, { label }]) => {
    const entry = defaults[type];
    return [type, entry ? {
      ...entry,
      allowedRelations: entry.allowedRelations.filter((r) => Object.hasOwn(ARCH_RELATION_TYPES, r.type)),
    } : {
      allowedRelations: Object.keys(ARCH_RELATION_TYPES).map((id) => ({ type: id, direction: 'both' })),
      properties: { required: [], optional: [] },
      defaultSize: { w: 180, h: 80 },
      example: { type, name: label + ' example' },
    }];
  }),
);

/** Property vocabularies with a closed value list. */
export function propertyAllowedValues(key: string): string[] | null {
  const def = CATALOG_PROPERTIES[key];
  return def && 'values' in def ? def.values : null;
}

/** Default node size for a catalog type; undefined for unknown types. */
export function catalogDefaultSize(type: string): { w: number; h: number } | undefined {
  return CATALOG_TYPES[type]?.defaultSize;
}

// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ARCH_ELEMENT_SEMANTICS } from './arch-types.js';
import { CATALOG_PROPERTIES, CATALOG_TYPES } from './catalog-meta.js';

const here = dirname(fileURLToPath(import.meta.url));
const metaPath = join(here, '../../../../metamodel/catalog-meta.json');

describe('catalog metadata (lw-chg-015)', () => {
  it('stays in sync with metamodel/catalog-meta.json', () => {
    const meta = JSON.parse(readFileSync(metaPath, 'utf8')) as {
      properties: Record<string, unknown>;
      types: Record<string, unknown>;
    };
    expect(meta.properties).toEqual(CATALOG_PROPERTIES);
    expect(meta.types).toEqual(CATALOG_TYPES);
  });

  it('describes every catalog element type, with at least one full entry per layer', () => {
    for (const type of Object.keys(ARCH_ELEMENT_SEMANTICS)) {
      expect(CATALOG_TYPES[type], type).toBeDefined();
    }
    const aspects = new Set(Object.values(ARCH_ELEMENT_SEMANTICS).map((s) => s.aspect));
    for (const aspect of aspects) {
      const covered = Object.entries(ARCH_ELEMENT_SEMANTICS)
        .filter(([, s]) => s.aspect === aspect)
        .some(([t]) => {
          const m = CATALOG_TYPES[t];
          return m && m.allowedRelations.length > 0 && m.defaultSize.w > 0 && m.example.name.length > 0;
        });
      expect(covered, `aspect ${aspect}`).toBe(true);
    }
  });
});

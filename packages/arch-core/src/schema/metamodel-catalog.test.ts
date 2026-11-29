// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ARCH_ELEMENT_SEMANTICS, ARCH_RELATION_TYPES } from './arch-types.js';

const here = dirname(fileURLToPath(import.meta.url));
const catalogPath = join(here, '../../../../metamodel/archimate-3.2.json');

describe('user-supplied type catalog', () => {
  it('stays in sync with the bundled TypeScript table', () => {
    const catalog = JSON.parse(readFileSync(catalogPath, 'utf8')) as {
      elements: Record<string, { aspect: string; label: string }>;
      relations: Record<string, { label: string; flow: string }>;
    };
    expect(catalog.elements).toEqual(ARCH_ELEMENT_SEMANTICS);
    const rels = Object.fromEntries(
      Object.entries(ARCH_RELATION_TYPES).map(([k, v]) => [k, { label: v.label, flow: v.flow }]),
    );
    expect(catalog.relations).toEqual(rels);
  });
});

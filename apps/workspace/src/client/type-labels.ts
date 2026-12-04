// SPDX-License-Identifier: AGPL-3.0-only
/**
 * L-12: client-side localization of element/relation type labels.
 * Keys `type.<ID>` / `relation.<ID>` / `aspect.<name>` live in the locale
 * catalogs; arch-core keeps English labels as the fallback (arch-core itself
 * is not modified).
 */
import {
  ARCH_ELEMENT_SEMANTICS,
  ARCH_RELATION_TYPES,
  type ArchAspect,
  type ArchElementType,
  type ArchRelationType,
} from '@linked-workspace/arch-core';
import { tr } from './i18n.js';

export function typeLabel(t: ArchElementType): string {
  const key = `type.${t}`;
  const v = tr(key);
  return v === key ? ARCH_ELEMENT_SEMANTICS[t].label : v;
}

export function relationLabel(t: ArchRelationType): string {
  const key = `relation.${t}`;
  const v = tr(key);
  return v === key ? ARCH_RELATION_TYPES[t].label : v;
}

export function aspectLabel(a: ArchAspect): string {
  const key = `aspect.${a}`;
  const v = tr(key);
  return v === key ? a : v;
}

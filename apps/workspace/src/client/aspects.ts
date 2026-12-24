// SPDX-License-Identifier: AGPL-3.0-only
/** Aspect labels/order and palette swatches shared by library, dropdowns and selection UI. */
import { ARCH_ELEMENT_SEMANTICS, type ArchAspect, type ArchElementType } from '@linked-workspace/arch-core';

export const ASPECT_LABELS: Record<ArchAspect, string> = {
  business: 'Business',
  application: 'Application',
  technology: 'Technology',
  common: 'Common',
  strategy: 'Strategy',
  implementation: 'Implementation',
  composite: 'Composite',
  motivation: 'Motivation',
};

/** Canonical element types grouped by aspect in the add-node dropdown. */
export const ARCHIMATE_NEW_TYPES: ArchElementType[] = Object.keys(ARCH_ELEMENT_SEMANTICS).filter(type => type !== 'DOMAIN_AGGREGATE');

export const ASPECT_ORDER: ArchAspect[] = ['business', 'application', 'technology', 'motivation', 'common', 'strategy', 'implementation', 'composite'];

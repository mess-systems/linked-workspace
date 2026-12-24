// SPDX-License-Identifier: AGPL-3.0-only
import { expect, it, vi } from 'vitest';
import { archElementTypeSchema, archRelationTypeSchema } from '@linked-workspace/arch-core';
import { ARCHIMATE_NEW_TYPES } from './aspects.js';

vi.mock('../../../../metamodel/archimate-4.json', () => ({ default: {
  elements: { CUSTOM: { aspect: 'common', label: 'Custom' } },
  relations: { LINK: { label: 'Link', flow: 'data' } },
} }));

it('[lw-chg-035-archimate4-grouping-requirements/AC-3] palette and validation switch together', () => {
  expect(ARCHIMATE_NEW_TYPES).toEqual(['CUSTOM']);
  expect(archElementTypeSchema.parse('CUSTOM')).toBe('CUSTOM');
  expect(archRelationTypeSchema.parse('LINK')).toBe('LINK');
  expect(archElementTypeSchema.safeParse('NODE').success).toBe(false);
});

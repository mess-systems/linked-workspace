// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { lodForScale } from './lod.js';

describe('lodForScale', () => {
  it('uses full detail near 100%', () => {
    expect(lodForScale(1)).toBe('full');
    expect(lodForScale(0.6)).toBe('full');
  });

  it('drops shadows/labels in the mid zoom band', () => {
    expect(lodForScale(0.4)).toBe('medium');
  });

  it('uses simple rects when zoomed far out', () => {
    expect(lodForScale(0.2)).toBe('simple');
  });
});

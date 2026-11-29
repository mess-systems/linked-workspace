// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { gridScreenSpacing } from './grid-spacing.js';

describe('gridScreenSpacing', () => {
  it('keeps 24px world dots at 100% zoom', () => {
    expect(gridScreenSpacing(1)).toBe(24);
  });

  it('doubles the world step when zoomed out so dots stay sparse', () => {
    // 24 * 0.2 = 4.8 → 48 * 0.2 = 9.6 → 96 * 0.2 = 19.2
    expect(gridScreenSpacing(0.2)).toBeCloseTo(19.2);
  });

  it('returns null for non-positive scale', () => {
    expect(gridScreenSpacing(0)).toBeNull();
  });
});

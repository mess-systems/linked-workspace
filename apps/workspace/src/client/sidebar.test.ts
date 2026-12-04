// SPDX-License-Identifier: AGPL-3.0-only
// L-05 unit: initial sidebar state by stored choice and window width.
import { describe, expect, it } from 'vitest';
import { initialNavCollapsed } from './shell.js';

describe('L-05 initialNavCollapsed', () => {
  it('stored choice wins at any width', () => {
    expect(initialNavCollapsed('1', 1440)).toBe(true);
    expect(initialNavCollapsed('0', 800)).toBe(false);
  });

  it('without a stored choice, narrow windows (<1100px) start collapsed', () => {
    expect(initialNavCollapsed(null, 1099)).toBe(true);
    expect(initialNavCollapsed(null, 1100)).toBe(false);
    expect(initialNavCollapsed(null, 1440)).toBe(false);
  });
});

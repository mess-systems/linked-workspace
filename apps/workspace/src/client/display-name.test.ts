// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import {
  generateGuestName,
  getDisplayColor,
  getDisplayName,
  sanitizeDisplayColor,
  sanitizeDisplayName,
  setDisplayColor,
  setDisplayName,
} from './display-name.js';

describe('display-name', () => {
  it('sanitizes empty and control characters', () => {
    expect(sanitizeDisplayName('')).toBeNull();
    expect(sanitizeDisplayName('   ')).toBeNull();
    expect(sanitizeDisplayName('\n\t')).toBeNull();
    expect(sanitizeDisplayName('  Ada  Lovelace  ')).toBe('Ada Lovelace');
  });

  it('caps length at 32', () => {
    expect(sanitizeDisplayName('a'.repeat(40))).toBe('a'.repeat(32));
  });

  it('generates a guest name', () => {
    expect(generateGuestName()).toMatch(/^User-[A-Z0-9]{4}$/);
  });

  it('keeps a stable name for the session', () => {
    const first = getDisplayName();
    expect(first.length).toBeGreaterThan(0);
    expect(getDisplayName()).toBe(first);
    expect(setDisplayName('  Architect  ')).toBe('Architect');
    expect(getDisplayName()).toBe('Architect');
    expect(setDisplayName('   ')).toBe('Architect');
  });

  it('normalizes hex colors', () => {
    expect(sanitizeDisplayColor('')).toBeNull();
    expect(sanitizeDisplayColor('blue')).toBeNull();
    expect(sanitizeDisplayColor('#0df')).toBe('#00ddff');
    expect(sanitizeDisplayColor('#00D9FF')).toBe('#00d9ff');
    expect(setDisplayColor('#f472b6')).toBe('#f472b6');
    expect(getDisplayColor()).toBe('#f472b6');
  });
});

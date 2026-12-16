// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { SHORTCUTS, displayKeys, matchShortcut, shortcutHelpHtml } from './shortcuts.js';

describe('shortcut registry (EDT-003)', () => {
  it('every entry has keys, a label and a stable action id', () => {
    expect(SHORTCUTS.length).toBeGreaterThan(0);
    for (const s of SHORTCUTS) {
      expect(s.keys.trim()).not.toBe('');
      expect(s.label.trim()).not.toBe('');
      expect(s.action.trim()).not.toBe('');
    }
    // Several key combos may map to one action (e.g. Ctrl+Shift+Z and Ctrl+Y → redo).
    const actions = SHORTCUTS.map((s) => s.action);
    expect(actions.every((a) => /^[a-z-]+$/.test(a))).toBe(true);
  });

  it('covers the required editor actions', () => {
    const actions = new Set(SHORTCUTS.map((s) => s.action));
    for (const required of ['undo', 'redo', 'copy', 'paste', 'duplicate', 'group', 'save', 'delete', 'fit', 'help', 'export-menu']) {
      expect(actions.has(required), `missing action ${required}`).toBe(true);
    }
  });

  it('renders Command on macOS and Ctrl elsewhere', () => {
    expect(displayKeys('Ctrl+S', true)).toBe('⌘+S');
    expect(displayKeys('Ctrl+S', false)).toBe('Ctrl+S');
  });

  it('help html lists every shortcut row', () => {
    const html = shortcutHelpHtml(false);
    for (const s of SHORTCUTS) {
      expect(html).toContain(s.label);
    }
  });

  it('EDT-003 v0.1: Ctrl+K row exists and matchShortcut maps it to command-palette', () => {
    const row = SHORTCUTS.find((s) => s.keys === 'Ctrl+K');
    expect(row).toBeDefined();
    expect(row!.action).toBe('command-palette');
    expect(
      matchShortcut({ key: 'k', code: 'KeyK', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false }),
    ).toBe('command-palette');
    expect(
      matchShortcut({ key: 'k', code: 'KeyK', ctrlKey: false, metaKey: true, shiftKey: false, altKey: false }),
    ).toBe('command-palette');
  });

  it('registry and help show the same rows (acceptance: "?" shows the same strings)', () => {
    const html = shortcutHelpHtml(false);
    for (const s of SHORTCUTS) {
      expect(html).toContain(`<kbd>${s.keys}</kbd>`);
      expect(html).toContain(s.label);
    }
  });
});

describe('L-04 layout independence and new keys', () => {
  const ev = (o: Partial<Parameters<typeof matchShortcut>[0]> & { key: string; code?: string }) =>
    matchShortcut({ ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...o });

  it('RU layout: key is Cyrillic but code decides the action', () => {
    // Ctrl+Z on RU layout: key 'я', code 'KeyZ' -> undo
    expect(ev({ key: 'я', code: 'KeyZ', ctrlKey: true })).toBe('undo');
    // Ctrl+Shift+Z -> redo
    expect(ev({ key: 'Я', code: 'KeyZ', ctrlKey: true, shiftKey: true })).toBe('redo');
    // KeyA on RU: key 'ф' -> agent (not select-all, that needs Ctrl)
    expect(ev({ key: 'ф', code: 'KeyA' })).toBe('agent');
    // Ctrl+A on RU: key 'Ф', code 'KeyA' -> select-all
    expect(ev({ key: 'Ф', code: 'KeyA', ctrlKey: true })).toBe('select-all');
  });

  it('zh layout: Ctrl+Z and Ctrl+A by code', () => {
    expect(ev({ key: 'z', code: 'KeyZ', ctrlKey: true, metaKey: true })).toBe('undo');
    expect(ev({ key: 'a', code: 'KeyA', metaKey: true })).toBe('select-all');
  });

  it('Ctrl+A maps to select-all, also on Cmd (macOS)', () => {
    expect(ev({ key: 'a', code: 'KeyA', ctrlKey: true })).toBe('select-all');
    expect(ev({ key: 'a', code: 'KeyA', metaKey: true })).toBe('select-all');
  });

  it('help key: "?", Shift+Slash and F1 on any layout', () => {
    expect(ev({ key: '?', code: 'Slash', shiftKey: true })).toBe('help');
    expect(ev({ key: '?', code: 'IntlRo' })).toBe('help');
    expect(ev({ key: 'F1', code: 'F1' })).toBe('help');
    expect(ev({ key: '/', code: 'Slash', shiftKey: true })).toBe('help');
  });

  it('digits and numpad are matched by code, not key glyph', () => {
    expect(ev({ key: '0', code: 'Digit0' })).toBe('zoom-reset');
    expect(ev({ key: '0', code: 'Numpad0' })).toBe('zoom-reset');
    expect(ev({ key: '+', code: 'NumpadAdd' })).toBe('zoom-in');
    expect(ev({ key: '-', code: 'NumpadSubtract' })).toBe('zoom-out');
    expect(ev({ key: '=', code: 'Equal' })).toBe('zoom-in');
    expect(ev({ key: '-', code: 'Minus' })).toBe('zoom-out');
  });

  it('select-all is in the registry with Ctrl+A', () => {
    const s = SHORTCUTS.find((x) => x.action === 'select-all');
    expect(s).toBeTruthy();
    expect(s!.keys).toBe('Ctrl+A');
  });

  it('help HTML renders one row per registry entry including Ctrl+A', () => {
    const html = shortcutHelpHtml(false);
    expect(html).toContain('Ctrl+A');
    for (const s of SHORTCUTS) {
      expect(html).toContain(displayKeys(s.keys, false));
    }
  });
});

describe('lw-chg-031 timeline playback shortcuts (EDT-003)', () => {
  const ev = (o: Partial<Parameters<typeof matchShortcut>[0]> & { key: string; code?: string }) =>
    matchShortcut({ ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...o });

  it('[lw-chg-031-timeline-playback/AC-11] P, comma and period are registered in the view group and map to the playback actions', () => {
    const rows = SHORTCUTS.filter((s) => s.action.startsWith('timeline-'));
    expect(rows.map((s) => [s.keys, s.action, s.group])).toEqual([
      ['P', 'timeline-play', 'view'],
      [',', 'timeline-back', 'view'],
      ['.', 'timeline-forward', 'view'],
      ['←', 'timeline-back', 'view'],
      ['→', 'timeline-forward', 'view'],
    ]);
    expect(ev({ key: 'p', code: 'KeyP' })).toBe('timeline-play');
    expect(ev({ key: ',', code: 'Comma' })).toBe('timeline-back');
    expect(ev({ key: '.', code: 'Period' })).toBe('timeline-forward');
    // LW-UI-035: arrows step through the played steps from the canvas.
    expect(ev({ key: 'ArrowLeft', code: 'ArrowLeft' })).toBe('timeline-back');
    expect(ev({ key: 'ArrowRight', code: 'ArrowRight' })).toBe('timeline-forward');
    // Layout independence (L-04): the physical code decides, also on RU/zh layouts.
    expect(ev({ key: 'з', code: 'KeyP' })).toBe('timeline-play');
    expect(ev({ key: 'б', code: 'Comma' })).toBe('timeline-back');
    expect(ev({ key: 'ю', code: 'Period' })).toBe('timeline-forward');
  });

  it('[lw-chg-031-timeline-playback/AC-11] the playback keys collide with no existing binding', () => {
    for (const code of ['KeyP', 'Comma', 'Period', 'ArrowLeft', 'ArrowRight']) {
      const plain = matchShortcut({ key: '', code, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false });
      expect(plain).toMatch(/^timeline-/);
      // With the primary modifier or Alt the playback keys stay unbound.
      expect(matchShortcut({ key: '', code, ctrlKey: true, metaKey: false, shiftKey: false, altKey: false })).toBeNull();
      expect(matchShortcut({ key: '', code, ctrlKey: false, metaKey: false, shiftKey: false, altKey: true })).toBeNull();
    }
    // Every key combo in the registry stays unique.
    const combos = SHORTCUTS.map((s) => s.keys);
    expect(new Set(combos).size).toBe(combos.length);
  });

  it('[lw-chg-031-timeline-playback/AC-11] the help modal lists the playback rows', () => {
    const html = shortcutHelpHtml(false);
    for (const s of SHORTCUTS.filter((x) => x.action.startsWith('timeline-'))) {
      expect(html).toContain(`<kbd>${s.keys}</kbd>`);
      expect(html).toContain(s.label);
    }
  });
});

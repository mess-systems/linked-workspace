// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Single registry of keyboard shortcuts (LW-FR-EDT-003). The help modal and menu
 * key hints render from this list; the canvas keydown handler implements the same
 * actions. "Ctrl" is the primary modifier: Ctrl on Linux/Windows, Command on macOS.
 */
import { tr } from '../i18n.js';

export type ShortcutDef = {
  /** Display keys, e.g. "Ctrl+Shift+Z". */
  keys: string;
  /** Human-readable action label. */
  label: string;
  /** Stable action id implemented by the editor keydown handler. */
  action: string;
  group: 'edit' | 'tools' | 'view' | 'panels' | 'general';
};

export const SHORTCUTS: ShortcutDef[] = [
  { keys: 'Ctrl+A', label: 'Select all in view', action: 'select-all', group: 'edit' },
  { keys: 'Ctrl+Z', label: 'Undo own step', action: 'undo', group: 'edit' },
  { keys: 'Ctrl+Shift+Z', label: 'Redo own step', action: 'redo', group: 'edit' },
  { keys: 'Ctrl+Y', label: 'Redo own step', action: 'redo', group: 'edit' },
  { keys: 'Ctrl+C', label: 'Copy selection', action: 'copy', group: 'edit' },
  { keys: 'Ctrl+V', label: 'Paste', action: 'paste', group: 'edit' },
  { keys: 'Ctrl+D', label: 'Duplicate selection', action: 'duplicate', group: 'edit' },
  { keys: 'Ctrl+G', label: 'Group selection', action: 'group', group: 'edit' },
  { keys: 'Ctrl+Shift+G', label: 'Ungroup frame', action: 'ungroup', group: 'edit' },
  { keys: 'Ctrl+S', label: 'Save model or page', action: 'save', group: 'edit' },
  { keys: 'Delete', label: 'Delete selection', action: 'delete', group: 'edit' },
  { keys: 'V', label: 'Select tool', action: 'tool-select', group: 'tools' },
  { keys: 'C', label: 'Connect tool', action: 'tool-connect', group: 'tools' },
  { keys: 'N', label: 'Add node menu', action: 'add-node', group: 'tools' },
  { keys: 'G', label: 'Toggle grid', action: 'toggle-grid', group: 'view' },
  { keys: 'M', label: 'Toggle minimap', action: 'toggle-minimap', group: 'view' },
  { keys: 'P', label: 'Play / pause timeline', action: 'timeline-play', group: 'view' },
  { keys: ',', label: 'Timeline step back', action: 'timeline-back', group: 'view' },
  { keys: '.', label: 'Timeline step forward', action: 'timeline-forward', group: 'view' },
  // LW-UI-035 hint: arrows step through the played steps (free keys; Space
  // stays the pan hold, so play/pause keeps P to avoid a collision).
  { keys: '←', label: 'Timeline step back', action: 'timeline-back', group: 'view' },
  { keys: '→', label: 'Timeline step forward', action: 'timeline-forward', group: 'view' },
  { keys: 'Ctrl+F', label: 'Find an element', action: 'find-element', group: 'view' },
  { keys: 'F', label: 'Fit view', action: 'fit', group: 'view' },
  { keys: '+', label: 'Zoom in', action: 'zoom-in', group: 'view' },
  { keys: '-', label: 'Zoom out', action: 'zoom-out', group: 'view' },
  { keys: '0', label: 'Reset zoom', action: 'zoom-reset', group: 'view' },
  { keys: 'Space', label: 'Pan (hold)', action: 'pan', group: 'view' },
  { keys: 'Alt', label: 'Bypass snap (hold)', action: 'bypass-snap', group: 'view' },
  { keys: 'L', label: 'Library dock', action: 'library', group: 'panels' },
  { keys: 'A', label: 'Agent dock', action: 'agent', group: 'panels' },
  { keys: 'Ctrl+E', label: 'Export menu', action: 'export-menu', group: 'panels' },
  { keys: 'Escape', label: 'Cancel / deselect / close', action: 'escape', group: 'general' },
  { keys: '?', label: 'Shortcuts help', action: 'help', group: 'general' },
  { keys: 'Ctrl+K', label: 'Command palette', action: 'command-palette', group: 'general' },
  { keys: 'Ctrl+B', label: 'Toggle sidebar', action: 'toggle-sidebar', group: 'panels' },
];

const GROUP_TITLES: Record<ShortcutDef['group'], string> = {
  edit: 'Edit',
  tools: 'Tools',
  view: 'View',
  panels: 'Panels',
  general: 'General',
};

/** Map a keyboard event to a registry action id (pure; used by the keydown handler and tests). */
export function matchShortcut(e: {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): string | null {
  const mod = e.ctrlKey || e.metaKey;
  const code = e.code ?? '';
  const key = e.key;
  if (mod && code === 'KeyF') return 'find-element';
  if (mod && code === 'KeyK') return 'command-palette';
  if (mod && code === 'KeyZ') return e.shiftKey ? 'redo' : 'undo';
  if (mod && code === 'KeyY') return 'redo';
  if (mod && code === 'KeyC') return 'copy';
  if (mod && code === 'KeyV') return 'paste';
  if (mod && code === 'KeyD') return 'duplicate';
  if (mod && code === 'KeyG') return e.shiftKey ? 'ungroup' : 'group';
  if (mod && code === 'KeyS') return 'save';
  if (mod && code === 'KeyE') return 'export-menu';
  if (mod && code === 'KeyA') return 'select-all';
  if (mod && code === 'KeyB') return 'toggle-sidebar';
  if (!mod && !e.altKey) {
    // L-04: match by physical key (event.code) so RU/zh layouts work the same.
    if (code === 'Delete' || code === 'Backspace') return 'delete';
    if (code === 'KeyV') return 'tool-select';
    if (code === 'KeyC') return 'tool-connect';
    if (code === 'KeyN') return 'add-node';
    if (code === 'KeyG') return 'toggle-grid';
    if (code === 'KeyM') return 'toggle-minimap';
    // lw-chg-031: timeline playback (read actions, work in read-only sessions).
    if (code === 'KeyP') return 'timeline-play';
    if (code === 'Comma' || code === 'ArrowLeft') return 'timeline-back';
    if (code === 'Period' || code === 'ArrowRight') return 'timeline-forward';
    if (code === 'KeyF') return 'fit';
    if (code === 'KeyL') return 'library';
    if (code === 'KeyA') return 'agent';
    if (code === 'Equal' || code === 'NumpadAdd' || key === '+') return 'zoom-in';
    if (code === 'Minus' || code === 'NumpadSubtract' || key === '-') return 'zoom-out';
    if (code === 'Digit0' || code === 'Numpad0') return 'zoom-reset';
    if (code === 'Space') return 'pan';
    if (code === 'AltLeft' || code === 'AltRight') return 'bypass-snap';
    // "?" on any layout: key, Shift+Slash, or F1.
    if (key === '?' || code === 'F1' || (e.shiftKey && code === 'Slash')) return 'help';
    if (key === 'Escape' || code === 'Escape') return 'escape';
  }
  return null;
}

/** Replace the Ctrl modifier label with Command on macOS for display. */
export function displayKeys(keys: string, isMac: boolean): string {
  return isMac ? keys.replaceAll('Ctrl', '⌘') : keys;
}

/** Localized action label: catalog `shortcut.<action>`, fallback to the built-in English label. */
export function shortcutLabel(action: string, fallback: string): string {
  const v = tr(`shortcut.${action}`);
  return v !== `shortcut.${action}` ? v : fallback;
}

/** Localized group title: catalog `shortcut.group.<id>`, fallback to built-in. */
export function shortcutGroupTitle(group: string, fallback: string): string {
  const v = tr(`shortcut.group.${group}`);
  return v !== `shortcut.group.${group}` ? v : fallback;
}

/** Build the help modal body grouped by category. Pure DOM-free HTML string. */
export function shortcutHelpHtml(isMac: boolean): string {
  const groups: ShortcutDef['group'][] = ['edit', 'tools', 'view', 'panels', 'general'];
  const sections = groups
    .map((g) => {
      const rows = SHORTCUTS.filter((s) => s.group === g)
        .map(
          (s) =>
            `<div class="shortcut-row"><kbd>${displayKeys(s.keys, isMac)}</kbd><span>${shortcutLabel(s.action, s.label)}</span></div>`,
        )
        .join('');
      return `<section class="shortcut-group"><h4>${shortcutGroupTitle(g, GROUP_TITLES[g])}</h4>${rows}</section>`;
    })
    .join('');
  return `<div class="shortcut-help">${sections}</div>`;
}

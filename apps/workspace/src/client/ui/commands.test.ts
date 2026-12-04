// SPDX-License-Identifier: AGPL-3.0-only
// Command registry (EDT-002/003): palette, island, selection panel and keys
// share one registry; every command has a stable id, label and group.
import { describe, expect, it } from 'vitest';
import { buildCommands, COMMAND_GROUP_TITLES, runCommand } from './commands.js';
import { SHORTCUTS } from './shortcuts.js';

describe('command registry (EDT-002)', () => {
  it('every command has id, label, group and a run handler', () => {
    const cmds = buildCommands();
    expect(cmds.length).toBeGreaterThan(0);
    const ids = new Set<string>();
    for (const c of cmds) {
      expect(c.id.trim()).not.toBe('');
      expect(c.label.trim()).not.toBe('');
      expect(COMMAND_GROUP_TITLES[c.group]).toBeTruthy();
      expect(typeof c.run).toBe('function');
      expect(ids.has(c.id)).toBe(false);
      ids.add(c.id);
    }
  });

  it('covers the palette groups from the approved mock: tools, file, view and navigate, agent', () => {
    const cmds = buildCommands();
    const groups = new Set(cmds.map((c) => c.group));
    expect(groups).toEqual(new Set(['tools', 'file', 'view', 'agent']));
    const ids = cmds.map((c) => c.id);
    for (const required of ['tool-select', 'tool-connect', 'add-node', 'auto-layout', 'group', 'promote', 'save', 'import', 'export', 'toggle-grid', 'toggle-minimap', 'refresh-nav', 'open-by-id', 'agent']) {
      expect(ids).toContain(required);
    }
  });

  it('runCommand dispatches by id and returns false for unknown/disabled commands', () => {
    // No DOM buttons in node env: run() clicks a missing element — must not throw.
    expect(runCommand('no-such-command')).toBe(false);
    expect(() => runCommand('save')).not.toThrow();
  });

  it('Ctrl+K is in the shortcut table and maps to the command-palette action', () => {
    const row = SHORTCUTS.find((s) => s.keys === 'Ctrl+K');
    expect(row).toBeDefined();
    expect(row!.action).toBe('command-palette');
  });
});

// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Single command registry (LW-FR-EDT-002/003): the tool island, the selection
 * panel, the context menu, the command palette and keyboard shortcuts all
 * dispatch through these command ids. Each command runs the same handler as
 * the island button — implemented here as a click on the canonical button, so
 * there is exactly one place where the action lives.
 */

export type CommandGroup = 'tools' | 'file' | 'view' | 'agent';

export type CommandDef = {
  id: string;
  label: string;
  /** Shortcut hint shown in the palette, e.g. "Ctrl+G". */
  keys?: string;
  group: CommandGroup;
  i18nKey?: string;
  run: () => void;
  /** Optional predicate — palette item is disabled when it returns true. */
  isDisabled?: () => boolean;
};

export const COMMAND_GROUP_TITLES: Record<CommandGroup, string> = {
  tools: 'Tools',
  file: 'File',
  view: 'View and navigate',
  agent: 'Agent',
};

function click(id: string): () => void {
  return () => {
    if (typeof document === 'undefined') return;
    document.getElementById(id)?.click();
  };
}

/**
 * Build the command list. Handlers delegate to the canonical UI controls so
 * palette / island / selection panel / context menu / keys share one handler.
 */
export function buildCommands(): CommandDef[] {
  return [
    { id: 'tool-select', label: 'Select', keys: 'V', group: 'tools', i18nKey: 'cmd.select', run: click('btn-select') },
    { id: 'tool-connect', label: 'Connect', keys: 'C', group: 'tools', i18nKey: 'cmd.connect', run: click('btn-connect') },
    { id: 'add-node', label: 'New node', keys: 'N', group: 'tools', i18nKey: 'cmd.newNode', run: click('btn-add-node') },
    { id: 'auto-layout', label: 'Auto layout', group: 'tools', i18nKey: 'cmd.autoLayout', run: click('btn-auto-layout') },
    // lw-chg-032 P6 (design B): the edge reset actions, same as the toolbar.
    {
      id: 'edge-straighten',
      label: 'Straighten edge',
      group: 'tools',
      i18nKey: 'cmd.edgeStraighten',
      run: click('sel-route-straighten'),
      isDisabled: () =>
        typeof document === 'undefined'
          ? false
          : (document.getElementById('sel-route-straighten') as HTMLButtonElement | null)?.hidden ?? true,
    },
    {
      id: 'edge-elbow',
      label: 'Elbow edge',
      group: 'tools',
      i18nKey: 'cmd.edgeElbow',
      run: click('sel-route-elbow'),
      isDisabled: () =>
        typeof document === 'undefined'
          ? false
          : (document.getElementById('sel-route-elbow') as HTMLButtonElement | null)?.hidden ?? true,
    },
    {
      id: 'edge-edit-path',
      label: 'Edit edge path',
      group: 'tools',
      i18nKey: 'cmd.edgeEditPath',
      run: click('sel-route-manual'),
      isDisabled: () =>
        typeof document === 'undefined'
          ? false
          : (document.getElementById('sel-route-manual') as HTMLButtonElement | null)?.hidden ?? true,
    },
    { id: 'group', label: 'Group selection', keys: 'Ctrl+G', group: 'tools', i18nKey: 'cmd.group', run: click('btn-create-group') },
    {
      id: 'settings',
      label: 'Settings…',
      group: 'view',
      i18nKey: 'menu.settings',
      run: () => window.dispatchEvent(new Event('lw:open-settings')),
    },
    {
      id: 'toggle-sidebar',
      label: 'Toggle sidebar',
      keys: 'Ctrl+B',
      group: 'view',
      i18nKey: 'cmd.toggleSidebar',
      run: () => window.dispatchEvent(new Event('lw:toggle-sidebar')),
    },
    {
      id: 'select-all',
      label: 'Select all',
      keys: 'Ctrl+A',
      group: 'tools',
      i18nKey: 'cmd.selectAll',
      run: () =>
        document.dispatchEvent(
          new KeyboardEvent('keydown', { code: 'KeyA', key: 'a', ctrlKey: true, bubbles: true, cancelable: true }),
        ),
    },
    {
      id: 'promote',
      label: 'Promote grouping',
      group: 'tools',
      i18nKey: 'cmd.promote',
      run: click('btn-promote-grouping'),
      isDisabled: () =>
        typeof document === 'undefined'
          ? false
          : (document.getElementById('btn-promote-grouping') as HTMLButtonElement | null)?.disabled ?? false,
    },
    { id: 'save', label: 'Save', keys: 'Ctrl+S', group: 'file', i18nKey: 'save.button', run: click('btn-save') },
    { id: 'import', label: 'Import model', group: 'file', i18nKey: 'menu.import', run: click('btn-import') },
    {
      id: 'new-from-template',
      label: 'New from template…',
      group: 'file',
      i18nKey: 'cmd.newFromTemplate',
      // lw-chg-032 P2: palette handles template selection internally.
      run: () => window.dispatchEvent(new Event('lw:palette-template-step')),
    },
    { id: 'export', label: 'Export…', keys: 'Ctrl+E', group: 'file', i18nKey: 'menu.export', run: click('btn-export-menu') },
    { id: 'toggle-grid', label: 'Toggle grid', keys: 'G', group: 'view', i18nKey: 'cmd.toggleGrid', run: click('btn-grid') },
    { id: 'toggle-minimap', label: 'Toggle minimap', keys: 'M', group: 'view', i18nKey: 'cmd.toggleMinimap', run: click('btn-minimap') },
    { id: 'refresh-nav', label: 'Refresh navigation', group: 'view', i18nKey: 'cmd.refreshNav', run: click('btn-refresh-nav') },
    {
      id: 'open-by-id',
      label: 'Open by id…',
      group: 'view',
      i18nKey: 'nav.openById',
      run: () => {
        const input = document.getElementById('room-input') as HTMLInputElement | null;
        input?.focus();
        input?.select();
      },
    },
    { id: 'agent', label: 'Open agent', keys: 'A', group: 'agent', i18nKey: 'menu.agent', run: click('btn-agent') },
  ];
}

let commands: CommandDef[] = [];

export function getCommands(): CommandDef[] {
  if (commands.length === 0) commands = buildCommands();
  return commands;
}

/** Dispatch a command by id (used by palette, island, selection panel, context menu). */
export function runCommand(id: string): boolean {
  const cmd = getCommands().find((c) => c.id === id);
  if (!cmd || cmd.isDisabled?.()) return false;
  cmd.run();
  return true;
}

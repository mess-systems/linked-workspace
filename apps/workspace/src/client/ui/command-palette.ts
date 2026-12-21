// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Command palette (Ctrl+K) — LW-FR-EDT-002/003 variant B. Dimmed overlay +
 * centered 560x648 window, grouped commands, keyboard navigation.
 * Palette items run the same registry commands as the tool island.
 */
import { getCommands, runCommand, type CommandDef } from './commands.js';
import { tr } from '../i18n.js';

const GROUP_ORDER: CommandDef['group'][] = ['tools', 'file', 'view', 'agent'];

export function installCommandPalette(): {
  open: () => void;
  close: () => void;
  toggle: () => void;
  isOpen: () => boolean;
} {
  const overlayEl = document.getElementById('palette-overlay');
  const inputEl = document.getElementById('palette-search') as HTMLInputElement | null;
  const listEl = document.getElementById('palette-list');
  const btn = document.getElementById('btn-palette');
  if (!overlayEl || !inputEl || !listEl) {
    return { open: () => {}, close: () => {}, toggle: () => {}, isOpen: () => false };
  }
  const overlay: HTMLElement = overlayEl;
  const input: HTMLInputElement = inputEl;
  const list: HTMLElement = listEl;

  let open = false;
  let activeIndex = 0;
  let visible: CommandDef[] = [];

  function flatten(query: string): CommandDef[] {
    const q = query.trim().toLowerCase();
    const all = getCommands();
    const filtered = !q
      ? all
      : all.filter(
          (c) => c.label.toLowerCase().includes(q) || c.id.includes(q) || (c.keys ?? '').toLowerCase().includes(q),
        );
    // lw-chg-032 P1.1: group by GROUP_ORDER (stable inside a group) so each
    // group title appears exactly once. Supports AC-35, AC-36, AC-37.
    return [...filtered].sort((a, b) => {
      const ga = GROUP_ORDER.indexOf(a.group);
      const gb = GROUP_ORDER.indexOf(b.group);
      return ga - gb;
    });
  }

  function render(): void {
    visible = flatten(input.value);
    activeIndex = Math.min(activeIndex, Math.max(visible.length - 1, 0));
    list.innerHTML = '';
    let lastGroup: string | null = null;
    visible.forEach((cmd, i) => {
      if (cmd.group !== lastGroup) {
        lastGroup = cmd.group;
        const title = document.createElement('div');
        title.className = 'palette-group-title';
        title.textContent = tr(`palette.group.${cmd.group}`);
        list.appendChild(title);
      }
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'palette-item' + (i === activeIndex ? ' active' : '');
      item.setAttribute('role', 'option');
      item.dataset.commandId = cmd.id;
      const disabled = cmd.isDisabled?.() ?? false;
      item.disabled = disabled;
      const label = document.createElement('span');
      label.textContent = cmd.i18nKey ? tr(cmd.i18nKey) : cmd.label;
      item.appendChild(label);
      if (cmd.keys) {
        const k = document.createElement('span');
        k.className = 'keys';
        k.textContent = cmd.keys;
        item.appendChild(k);
      }
      item.addEventListener('click', () => runVisible(i));
      item.addEventListener('mousemove', () => {
        if (activeIndex !== i) {
          activeIndex = i;
          markActive();
        }
      });
      list.appendChild(item);
    });
    if (visible.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'palette-group-title';
      empty.textContent = 'No matching commands';
      list.appendChild(empty);
    }
  }

  function markActive(): void {
    list.querySelectorAll('.palette-item').forEach((el, i) => {
      el.classList.toggle('active', i === activeIndex);
      if (i === activeIndex) el.scrollIntoView({ block: 'nearest' });
    });
  }

  function runVisible(i: number): void {
    const cmd = visible[i];
    if (!cmd) return;
    close();
    runCommand(cmd.id);
  }

  function openPalette(): void {
    if (open) return;
    open = true;
    activeIndex = 0;
    input.value = '';
    overlay.hidden = false;
    btn?.classList.add('active');
    render();
    input.focus();
  }

  function close(): void {
    if (!open) return;
    open = false;
    overlay.hidden = true;
    btn?.classList.remove('active');
    input.blur();
  }

  input.addEventListener('input', () => {
    activeIndex = 0;
    render();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeIndex = Math.min(activeIndex + 1, visible.length - 1);
      markActive();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIndex = Math.max(activeIndex - 1, 0);
      markActive();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runVisible(activeIndex);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  });
  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) close();
  });
  btn?.addEventListener('click', () => (open ? close() : openPalette()));

  return {
    open: openPalette,
    close,
    toggle: () => (open ? close() : openPalette()),
    isOpen: () => open,
  };
}

// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Command palette (Ctrl+K) — LW-FR-EDT-002/003 variant B. Dimmed overlay +
 * centered 560x648 window, grouped commands, keyboard navigation.
 * Palette items run the same registry commands as the tool island.
 *
 * lw-chg-032 P2: templates are browsed through a second palette step.
 * Selecting "New from template…" switches to the templates step, which
 * fetches and lists available templates. Escape returns to the commands step.
 */
import { getCommands, runCommand, type CommandDef } from './commands.js';
import { tr } from '../i18n.js';

const GROUP_ORDER: CommandDef['group'][] = ['tools', 'file', 'view', 'agent'];

type PaletteStep = 'commands' | 'templates';

type TemplateInfo = { id: string; name: string; description?: string };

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
  let step: PaletteStep = 'commands';
  let templates: TemplateInfo[] = [];
  let templatesLoading = false;
  let templatesError = false;
  let visibleTemplates: TemplateInfo[] = [];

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

  function filterTemplates(query: string): TemplateInfo[] {
    const q = query.trim().toLowerCase();
    if (!q) return templates;
    return templates.filter(
      (t) => t.name.toLowerCase().includes(q) || (t.description ?? '').toLowerCase().includes(q),
    );
  }

  function renderCommands(): void {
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

  function renderTemplates(): void {
    visibleTemplates = filterTemplates(input.value);
    activeIndex = Math.min(activeIndex, Math.max(visibleTemplates.length - 1, 0));
    list.innerHTML = '';

    if (templatesLoading) {
      const loading = document.createElement('div');
      loading.className = 'palette-group-title';
      loading.textContent = tr('palette.loadingTemplates');
      list.appendChild(loading);
      return;
    }

    if (templatesError) {
      const error = document.createElement('div');
      error.className = 'palette-group-title';
      error.textContent = tr('menu.templatesUnavailable');
      list.appendChild(error);
      return;
    }

    visibleTemplates.forEach((t, i) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'palette-item' + (i === activeIndex ? ' active' : '');
      item.setAttribute('role', 'option');
      item.dataset.templateId = t.id;
      item.dataset.testid = `tpl-item-${t.id}`;
      const label = document.createElement('span');
      label.textContent = t.name;
      item.appendChild(label);
      if (t.description) {
        const desc = document.createElement('span');
        desc.className = 'keys';
        desc.textContent = t.description;
        item.appendChild(desc);
      }
      item.addEventListener('click', () => runTemplate(i));
      item.addEventListener('mousemove', () => {
        if (activeIndex !== i) {
          activeIndex = i;
          markActive();
        }
      });
      list.appendChild(item);
    });

    if (visibleTemplates.length === 0 && !templatesLoading && !templatesError) {
      const empty = document.createElement('div');
      empty.className = 'palette-group-title';
      empty.textContent = tr('palette.noTemplates');
      list.appendChild(empty);
    }
  }

  function render(): void {
    if (step === 'templates') {
      renderTemplates();
    } else {
      renderCommands();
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
    if (cmd.id === 'new-from-template') {
      // lw-chg-032 P2: switch to templates step instead of closing.
      enterTemplatesStep();
      return;
    }
    close();
    runCommand(cmd.id);
  }

  function runTemplate(i: number): void {
    const t = visibleTemplates[i];
    if (!t) return;
    close();
    window.dispatchEvent(new CustomEvent('lw:create-from-template', { detail: t.id }));
  }

  function enterTemplatesStep(): void {
    step = 'templates';
    activeIndex = 0;
    input.value = '';
    input.placeholder = tr('palette.searchTemplates');
    templatesLoading = true;
    templatesError = false;
    render();
    // Fetch templates via the shell event bridge.
    window.dispatchEvent(new Event('lw:fetch-templates'));
  }

  function exitTemplatesStep(): void {
    step = 'commands';
    activeIndex = 0;
    input.value = '';
    input.placeholder = '';
    render();
  }

  function openPalette(): void {
    if (open) return;
    open = true;
    step = 'commands';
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
    step = 'commands';
    overlay.hidden = true;
    btn?.classList.remove('active');
    input.blur();
  }

  // lw-chg-032 P2: template data arrives from shell.ts via events.
  window.addEventListener('lw:templates-loaded', (e) => {
    templates = (e as CustomEvent<TemplateInfo[]>).detail ?? [];
    templatesLoading = false;
    templatesError = false;
    if (step === 'templates') render();
  });
  window.addEventListener('lw:templates-error', () => {
    templatesLoading = false;
    templatesError = true;
    if (step === 'templates') render();
  });

  input.addEventListener('input', () => {
    activeIndex = 0;
    render();
  });
  input.addEventListener('keydown', (e) => {
    const itemCount = step === 'templates' ? visibleTemplates.length : visible.length;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeIndex = Math.min(activeIndex + 1, itemCount - 1);
      markActive();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIndex = Math.max(activeIndex - 1, 0);
      markActive();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (step === 'templates') {
        runTemplate(activeIndex);
      } else {
        runVisible(activeIndex);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (step === 'templates') {
        // lw-chg-032 P2 AC-42: Escape in template step returns to commands.
        exitTemplatesStep();
      } else {
        close();
      }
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

// SPDX-License-Identifier: AGPL-3.0-only
/** Element library side panel: grouped searchable list, place-in-view, dock sync. */
import { archProjectFromYDoc, getActiveTimeLayerId, upsertViewNodePatchInTimeLayer, yWriteElement, yWriteViewNode } from '@linked-workspace/arch-collab';
import { ARCH_ELEMENT_SEMANTICS, DEFAULT_ASPECT_PRESENTATION, type ArchAspect } from '@linked-workspace/arch-core';
import { getCanvasTheme, screenToWorld } from '@linked-workspace/arch-render';
import { ASPECT_LABELS, ASPECT_ORDER } from './aspects.js';
import type { CollabContext } from './context.js';
import { toastApi } from './ui/toast.js';
import { CLOUD_PRESETS } from './cloud-presets.js';
import { tr } from './i18n.js';
import { aspectLabel, typeLabel } from './type-labels.js';
import { humanizeError } from './ui/dialogs.js';

export function installLibrary(collab: CollabContext): void {
  const { ui, ydoc, canvas } = collab;

  function aspectColor(aspect: ArchAspect): string {
    return DEFAULT_ASPECT_PRESENTATION[aspect].stroke;
  }

  function elementTypeMeta(type: string): { label: string; color: string; aspect: ArchAspect | null } {
    const def = (ARCH_ELEMENT_SEMANTICS as Record<string, { label: string; aspect: ArchAspect } | undefined>)[type];
    if (def)
      return {
        label: typeLabel(type as never),
        color: DEFAULT_ASPECT_PRESENTATION[def.aspect].stroke,
        aspect: def.aspect,
      };
    return { label: type, color: getCanvasTheme().borderStrong, aspect: null };
  }

  function renderLibrary(): void {
    const list = document.getElementById('library-list');
    const empty = document.getElementById('library-empty');
    if (!list || !empty) return;
    list.classList.toggle('readonly', !ui.canWrite);

    let project;
    try {
      project = archProjectFromYDoc(ydoc);
    } catch {
      list.innerHTML = '';
      empty.hidden = false;
      empty.textContent = 'Library unavailable (project state is transiently invalid).';
      return;
    }
    const activeView = project.views.find((v) => v.id === ui.activeViewId);
    const inViewIds = new Set<string>(activeView?.viewNodes.map((vn) => vn.elementId) ?? []);
    const search = ui.librarySearch.trim().toLowerCase();

    const grouped = new Map<ArchAspect | 'other', typeof project.elements>();
    const matched: typeof project.elements = [];
    for (const el of project.elements) {
      if (search.length > 0 && !el.name.toLowerCase().includes(search) && !el.id.toLowerCase().includes(search)) continue;
      matched.push(el);
    }
    matched.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    for (const el of matched) {
      const meta = elementTypeMeta(el.type);
      const key: ArchAspect | 'other' = meta.aspect ?? 'other';
      const arr = grouped.get(key) ?? [];
      arr.push(el);
      grouped.set(key, arr);
    }

    list.innerHTML = '';

    // L-10: neutral cloud presets — always on top, add element + place in view.
    const cloudLabel = document.createElement('div');
    cloudLabel.className = 'library-group-label';
    cloudLabel.textContent = tr('library.cloudGroup');
    list.appendChild(cloudLabel);
    for (const preset of CLOUD_PRESETS) {
      const item = document.createElement('button');
      item.className = 'lib-item';
      item.dataset.presetId = preset.id;
      item.setAttribute('data-testid', `cloud-preset-${preset.id}`);
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = elementTypeMeta(preset.type).color;
      const nameEl = document.createElement('span');
      nameEl.className = 'lib-name';
      nameEl.textContent = tr(`cloud.preset.${preset.id}`);
      const typeEl = document.createElement('span');
      typeEl.className = 'lib-type';
      typeEl.textContent = preset.type;
      item.appendChild(dot);
      item.appendChild(nameEl);
      item.appendChild(typeEl);
      item.addEventListener('click', () => {
        if (!collab.requireWriteAccess() || !collab.canEditCanvas()) return;
        const w = screenToWorld(collab.viewport(), canvas.clientWidth / 2, canvas.clientHeight / 2);
        const id = `el_${Math.random().toString(36).slice(2, 10)}`;
        try {
          yWriteElement(ydoc, {
            id,
            type: preset.type,
            name: tr(`cloud.preset.${preset.id}`),
            ...(preset.tags ? { tags: preset.tags } : {}),
            ...(preset.properties ? { properties: preset.properties } : {}),
          });
          yWriteViewNode(ydoc, { elementId: id, x: w.x, y: w.y }, ui.activeViewId);
        } catch (err) {
          toastApi.error(humanizeError(err));
        }
      });
      list.appendChild(item);
    }
    // C-07 (Figma 46:1750): static nesting-rules note under the cloud presets.
    const note = document.createElement('div');
    note.className = 'library-note';
    note.setAttribute('data-testid', 'cloud-nesting-rules');
    const noteTitle = document.createElement('div');
    noteTitle.className = 'library-note-title';
    noteTitle.textContent = tr('library.cloudNestingTitle');
    const noteBody = document.createElement('p');
    noteBody.className = 'library-note-body';
    noteBody.textContent = tr('library.cloudNestingBody');
    note.append(noteTitle, noteBody);
    list.appendChild(note);

    if (project.elements.length === 0) {
      empty.hidden = false;
      empty.textContent = 'No elements yet — use + NODE to create one.';
      return;
    }
    if (matched.length === 0) {
      empty.hidden = false;
      empty.textContent = `No matches for "${ui.librarySearch}".`;
      return;
    }
    empty.hidden = true;

    const orderedGroups: (ArchAspect | 'other')[] = [...ASPECT_ORDER, 'other'];
    for (const aspect of orderedGroups) {
      const items = grouped.get(aspect);
      if (!items || items.length === 0) continue;
      const groupLabel = document.createElement('div');
      groupLabel.className = 'library-group-label';
      groupLabel.textContent = aspect === 'other' ? 'Other' : aspectLabel(aspect);
      list.appendChild(groupLabel);
      for (const el of items) {
        const meta = elementTypeMeta(el.type);
        const item = document.createElement('button');
        item.className = 'lib-item';
        item.dataset.elementId = el.id;
        item.title = el.id;
        const dot = document.createElement('span');
        dot.className = 'dot';
        dot.style.background = meta.color || aspectColor(aspect === 'other' ? 'business' : aspect);
        const nameEl = document.createElement('span');
        nameEl.className = 'lib-name';
        nameEl.textContent = el.name && el.name.length > 0 ? el.name : el.id;
        const typeEl = document.createElement('span');
        typeEl.className = 'lib-type';
        typeEl.textContent = el.type;
        item.appendChild(dot);
        item.appendChild(nameEl);
        item.appendChild(typeEl);
        const inView = inViewIds.has(el.id);
        if (inView) {
          const tag = document.createElement('span');
          tag.className = 'lib-in-view';
          tag.textContent = tr('library.inView');
          item.appendChild(tag);
          item.disabled = true;
          item.title = `${el.id}\nAlready placed in this view`;
        } else {
          item.addEventListener('click', () => {
            if (!collab.requireWriteAccess() || !collab.canEditCanvas()) return;
            const w = screenToWorld(collab.viewport(), canvas.clientWidth / 2, canvas.clientHeight / 2);
            const activeTl = getActiveTimeLayerId(ydoc);
            try {
              upsertViewNodePatchInTimeLayer(ydoc, activeTl, ui.activeViewId, el.id, {
                x: w.x,
                y: w.y,
              });
            } catch (err) {
              toastApi.error(humanizeError(err));
            }
          });
        }
        list.appendChild(item);
      }
    }
  }

  function syncSidePanels(): void {
    // Layout is CSS-driven now (#diagram-pane.dock-open); just re-measure.
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
    });
  }

  function setLibraryOpen(open: boolean): void {
    ui.libraryOpen = open;
    if (open) {
      if (collab.agent.open) collab.setAgentPanelOpen(false);
      collab.openDock('library');
      renderLibrary();
    } else if (collab.dockTab() === 'library') {
      collab.closeDock();
    }
    syncSidePanels();
  }

  document.getElementById('btn-library')?.addEventListener('click', () => {
    setLibraryOpen(!ui.libraryOpen);
  });
  document.getElementById('library-close')?.addEventListener('click', () => {
    setLibraryOpen(false);
  });
  document.getElementById('library-search')?.addEventListener('input', (e) => {
    ui.librarySearch = (e.target as HTMLInputElement).value;
    renderLibrary();
  });

  collab.syncSidePanels = syncSidePanels;
  collab.setLibraryOpen = setLibraryOpen;
  collab.renderLibrary = renderLibrary;
}

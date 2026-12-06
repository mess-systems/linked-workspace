// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One right dock with tabs (Agent / Library / Inspector) — LW-FR-EDT-002
 * variant B. Opened by the Agent top-bar button, the island Library button or
 * the Inspector tab; closed via the × button. While open, the canvas narrows
 * (CSS: #diagram-pane.dock-open) and the zoom block / minimap reposition.
 */
import type { CollabContext } from './context.js';

export type DockTab = 'agent' | 'library' | 'inspector' | 'history' | 'proposals';

export function installDock(collab: CollabContext): void {
  const dockEl = document.getElementById('right-dock');
  const paneEl = document.getElementById('diagram-pane');
  if (!dockEl || !paneEl) return;
  const dock: HTMLElement = dockEl;
  const pane: HTMLElement = paneEl;
  let active: DockTab | null = null;

  function sync(): void {
    dock.classList.toggle('open', active !== null);
    pane.classList.toggle('dock-open', active !== null);
    dock.querySelectorAll<HTMLElement>('.dock-tab').forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.dockTab === active);
      tab.setAttribute('aria-selected', tab.dataset.dockTab === active ? 'true' : 'false');
    });
    dock.querySelectorAll<HTMLElement>('.dock-pane').forEach((p) => {
      p.classList.toggle('active', p.id === `${active}-panel`);
    });
    document.getElementById('btn-agent')?.classList.toggle('active', active === 'agent');
    document.getElementById('btn-library')?.classList.toggle('active', active === 'library');
    window.dispatchEvent(new Event('resize'));
  }

  function openDock(tab: DockTab): void {
    active = tab;
    sync();
  }

  function closeDock(): void {
    active = null;
    sync();
  }

  dock.querySelectorAll<HTMLElement>('.dock-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const t = tab.dataset.dockTab as DockTab | undefined;
      if (!t) return;
      if (active === t) closeDock();
      else openDock(t);
    });
  });
  document.getElementById('dock-close')?.addEventListener('click', closeDock);
  // B-09: other modules (view menu «History») open a dock tab via event.
  window.addEventListener('lw:open-dock', (e) => {
    const t = (e as CustomEvent<string>).detail as DockTab | undefined;
    if (t) openDock(t);
  });

  collab.openDock = openDock;
  collab.closeDock = closeDock;
  collab.dockTab = () => active;
}

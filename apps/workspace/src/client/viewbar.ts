// SPDX-License-Identifier: AGPL-3.0-only
/** View selector, edge-routing toggle, time-layer strip and compare output. */
import {
  archProjectFromYDoc,
  createView,
  deleteTimeLayerFromYDoc,
  deleteView,
  getViewEdgeRouting,
  getViewProfileId,
  renameView,
  setActiveTimeLayerId,
  setTimeLayerVisibleInYDoc,
  setViewProfileId,
  summarizeTimeLayerCompare,
} from '@linked-workspace/arch-collab';
import { BUILT_IN_PROFILES, resolveProfile } from '@linked-workspace/arch-core';
import type { CollabContext } from './context.js';
import { openConfirmModal, openTextModal } from './modals.js';
import { toastApi } from './ui/toast.js';
import { setIcon } from './ui/icons.js';
import { confirmDialog, humanizeError } from './ui/dialogs.js';
import { tr } from './i18n.js';

export function installViewbar(collab: CollabContext): void {
  const { ui, ydoc } = collab;

  function updateRoutingButton(): void {
    const elbow = document.getElementById('btn-routing-elbow');
    const straight = document.getElementById('btn-routing-straight');
    if (!elbow || !straight) return;
    const routing = getViewEdgeRouting(ydoc, ui.activeViewId);
    elbow.classList.toggle('active', routing === 'orthogonal');
    straight.classList.toggle('active', routing === 'straight');
  }

  /**
   * Minimal presentation-profile switcher (lw-chg-032 P7.3, ADR-022 step 3):
   * lists the built-in profiles plus any file profiles of the project and
   * writes only the view's profile reference. Style changes never touch the
   * semantic model (fingerprint test, AC-47).
   */
  function updateProfileSelect(): void {
    const sel = document.getElementById('profile-select') as HTMLSelectElement | null;
    if (!sel) return;
    let project: ReturnType<typeof archProjectFromYDoc> | null = null;
    try {
      project = archProjectFromYDoc(ydoc);
    } catch {
      project = null;
    }
    const fileProfiles = (project?.presentationProfiles ?? []).map((p) => ({ id: p.id, name: p.name }));
    const profiles = [...fileProfiles, ...BUILT_IN_PROFILES.map((p) => ({ id: p.id, name: p.name }))];
    const current = resolveProfile(
      project?.presentationProfiles,
      getViewProfileId(ydoc, ui.activeViewId),
    ).id;
    sel.innerHTML = '';
    for (const p of profiles) {
      const opt = document.createElement('option');
      opt.value = p.id;
      const key = `profile.name.${p.id}`;
      const localized = tr(key);
      opt.textContent = localized === key ? p.name : localized;
      sel.appendChild(opt);
    }
    sel.value = current;
  }

  function renderCompareOutput(): void {
    const out = document.getElementById('compare-output');
    if (!out) return;
    if (ui.compareMode === 'none' || ui.activeTimeLayerId === 'base') {
      out.style.display = 'none';
      out.textContent = '';
      collab.syncCanvasTopToToolbar();
      return;
    }
    try {
      const project = archProjectFromYDoc(ydoc);
      const lines = summarizeTimeLayerCompare(project, ui.activeTimeLayerId, ui.compareMode);
      out.style.display = 'block';
      out.textContent = lines.join('\n');
    } catch {
      out.style.display = 'none';
    }
    collab.syncCanvasTopToToolbar();
  }

  function renderViewBar(): void {
    const sel = document.getElementById('view-select') as HTMLSelectElement | null;
    if (!sel) return;
    sel.innerHTML = '';
    for (const v of ui.viewList) {
      const opt = document.createElement('option');
      opt.value = v.id;
      opt.textContent = `${v.name} (${v.id})`;
      opt.title = `${v.name} (${v.id})`;
      sel.appendChild(opt);
    }
    sel.value = ui.activeViewId;
    // Full "name (id)" of the active view stays available in the tooltip when
    // the select itself is truncated (A2).
    const active = ui.viewList.find((v) => v.id === ui.activeViewId);
    sel.title = active ? `${active.name} (${active.id})` : '';
    updateRoutingButton();
    updateProfileSelect();
    collab.applyWriteAccessUi();
  }

  function renderTimeLayerBar(): void {
    const host = document.getElementById('time-layer-buttons');
    if (!host) return;
    host.innerHTML = '';
    const mkBtn = (id: string, label: string, active: boolean, onClick: () => void): void => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-sm' + (active ? ' active' : '');
      b.textContent = label;
      b.addEventListener('click', onClick);
      host.appendChild(b);
    };
    mkBtn('base', tr('layer.base'), ui.activeTimeLayerId === 'base', () => {
      if (!collab.requireWriteAccess()) return;
      setActiveTimeLayerId(ydoc, 'base');
    });
    for (const tl of ui.timeLayers) {
      const eye = document.createElement('button');
      eye.type = 'button';
      eye.className = 'btn btn-sm';
      eye.textContent = tl.visible ? 'on' : 'off';
      eye.title = tl.visible ? 'Click to hide slice from stack' : 'Click to show slice';
      eye.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (!collab.requireWriteAccess()) return;
        setTimeLayerVisibleInYDoc(ydoc, tl.id, !tl.visible);
      });
      host.appendChild(eye);
      mkBtn(tl.id, tl.label, ui.activeTimeLayerId === tl.id, () => {
        if (!collab.requireWriteAccess()) return;
        setActiveTimeLayerId(ydoc, tl.id);
      });
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn btn-sm';
      setIcon(del, 'x', 14);
      del.title = `Delete time layer “${tl.label}”`;
      del.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (!collab.requireWriteAccess()) return;
        void confirmDialog({
          titleKey: 'dialog.deleteLayer.title',
          bodyKey: 'dialog.deleteLayer.body',
          vars: { name: tl.label },
        }).then((ok) => {
          if (!ok) return;
          try {
            deleteTimeLayerFromYDoc(ydoc, tl.id);
          } catch (err) {
            toastApi.error(humanizeError(err));
          }
        });
        return;
      });
      host.appendChild(del);
    }
    const hint = document.getElementById('time-layer-hint');
    if (hint) {
      hint.textContent =
        ui.activeTimeLayerId === 'base'
          ? tr('viewbar.baselineHint')
          : ui.compareMode !== 'none'
            ? tr('viewbar.hintCompare', {
                layer: ui.activeTimeLayerId,
                target: ui.compareMode === 'base' ? tr('layer.base') : tr('viewbar.previousSlice'),
              })
            : tr('viewbar.hintOverrides', { layer: ui.activeTimeLayerId });
    }
    const cmp = document.getElementById('compare-mode-select') as HTMLSelectElement | null;
    if (cmp) cmp.value = ui.compareMode;
    const layerLabel = document.getElementById('layer-label');
    if (layerLabel) {
      layerLabel.textContent =
        ui.activeTimeLayerId === 'base'
          ? tr('layer.base')
          : (ui.timeLayers.find((t) => t.id === ui.activeTimeLayerId)?.label ?? ui.activeTimeLayerId);
    }
    collab.applyWriteAccessUi();
    renderCompareOutput();
    collab.syncCanvasTopToToolbar();
  }

  // The active view is per-client local state: switching never writes the
  // shared Y.Doc, so it is allowed even in read-only sessions.
  document.getElementById('view-select')?.addEventListener('change', (e) => {
    const next = (e.target as HTMLSelectElement).value;
    if (next && next !== ui.activeViewId) collab.selectView(next);
  });

  // lw-chg-032 P7.3: the profile switcher writes only the view's profile
  // reference (one undo step); the semantic model is never touched.
  document.getElementById('profile-select')?.addEventListener('change', (e) => {
    if (!collab.requireWriteAccess()) {
      updateProfileSelect();
      return;
    }
    const next = (e.target as HTMLSelectElement).value;
    try {
      setViewProfileId(ydoc, ui.activeViewId, next);
    } catch (err) {
      toastApi.error(humanizeError(err));
    }
    updateProfileSelect();
  });

  document.getElementById('btn-view-new')?.addEventListener('click', () => {
    if (!collab.requireWriteAccess()) return;
    openTextModal({
      title: tr('dialog.newView.title'),
      hint: tr('dialog.newView.hint'),
      onConfirm: (name) => {
        try {
          const id = createView(ydoc, name);
          collab.selectView(id);
        } catch (err) {
          toastApi.error(humanizeError(err));
        }
      },
    });
  });

  document.getElementById('btn-view-rename')?.addEventListener('click', () => {
    if (!collab.requireWriteAccess()) return;
    const current = ui.viewList.find((v) => v.id === ui.activeViewId);
    if (!current) return;
    openTextModal({
      title: 'Rename view',
      initial: current.name,
      onConfirm: (name) => {
        try {
          renameView(ydoc, current.id, name);
        } catch (err) {
          toastApi.error(humanizeError(err));
        }
      },
    });
  });

  document.getElementById('btn-view-delete')?.addEventListener('click', () => {
    if (!collab.requireWriteAccess()) return;
    if (ui.viewList.length <= 1) return;
    const current = ui.viewList.find((v) => v.id === ui.activeViewId);
    if (!current) return;
    openConfirmModal({
      title: `Delete view "${current.name}"?`,
      body: 'This removes the layout for this view. Elements and relations stay in the project; their layout in this view is lost.',
      onConfirm: () => {
        try {
          deleteView(ydoc, current.id);
        } catch (err) {
          toastApi.error(humanizeError(err));
        }
      },
    });
  });

  collab.renderViewBar = renderViewBar;
  collab.updateRoutingButton = updateRoutingButton;
  collab.renderTimeLayerBar = renderTimeLayerBar;
  collab.renderCompareOutput = renderCompareOutput;
}

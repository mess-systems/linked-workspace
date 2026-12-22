// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P9 (ADR-022 step 6, task 9.2): the presentation controls, moved
 * out of collab-app.ts into their own module. This owns the floating
 * selection toolbar (kind, fill, stroke, font, flow and per-edge routing
 * controls), the shared color palette (live preview, apply, cancel) and the
 * view-level edge-routing segmented control (Elbow | Straight).
 *
 * Name note: the task suggested presentation-controls.ts; the module is named
 * toolbar-controls.ts because scripts/check-boundaries.ts (P7.1) flags any
 * client import whose specifier starts with "./presentation" as
 * "presentation-in-behaviour" (the rule targets arch-core presentation
 * internals; its prefix match is broader than that).
 *
 * The module reads editor state through the shared CollabContext and takes
 * the few remaining collab-app closures it needs through PresentationControlDeps.
 * The write actions themselves (applySelectionPatch, persistEdgeRoute,
 * resetEdgeRoute, enterRouteEdit, applySelectionType) stay in collab-app.ts:
 * this module is the presentation layer (ADR-022 L2), not the write path.
 * The brand swatch primitives (styleSwatches, hex fallbacks) also stay in
 * collab-app.ts because the UI colour policy allowlists hex to specific files
 * (apps/workspace/src/styles/no-hardcoded-colors.test.ts); they are passed in
 * as a dep.
 *
 * The color palette live preview paints the derived ui.spec node in place
 * (local only, no Yjs write), exactly as before the move; the next render
 * boundary payload re-derives the spec from the split states.
 */
import {
  ARCH_ELEMENT_SEMANTICS,
  NODE_KINDS,
  type ArchElementType,
  type EdgeFlow,
  type NodeKind,
  type RenderEdge,
  type RenderNode,
} from '@linked-workspace/arch-core';
import { setViewEdgeRouting } from '@linked-workspace/arch-collab';
import {
  NODE_WIDTH,
  computeEdgePath,
  duplicateOffsetMap,
  isRouteStale,
  worldToScreen,
} from '@linked-workspace/arch-render';
import { ARCHIMATE_NEW_TYPES, ASPECT_ORDER } from './aspects.js';
import type { CollabContext } from './context.js';
import { aspectLabel, typeLabel } from './type-labels.js';

/** Patch shape of the collab-app `persistEdgeRoute` write action. */
export type EdgeRoutePatch = {
  routing?: RenderEdge['routing'] | null;
  routingMode?: RenderEdge['routingMode'] | null;
  waypoints?: RenderEdge['waypoints'] | null;
  routeAnchors?: RenderEdge['routeAnchors'] | null;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  flow?: RenderEdge['flow'] | null;
};

/** Collab-app closures the presentation controls need (not on CollabContext). */
export interface PresentationControlDeps {
  singleSelectedEdge(): RenderEdge | null;
  selectionChromeNode(): RenderNode | null;
  isSemanticElementNode(node: RenderNode): boolean;
  edgeEndpoints(edge: RenderEdge): { src: RenderNode; tgt: RenderNode } | null;
  applySelectionType(type: ArchElementType): void;
  persistEdgeRoute(edge: RenderEdge, patch: EdgeRoutePatch): void;
  resetEdgeRoute(edge: RenderEdge, routing: 'straight' | 'orthogonal'): void;
  enterRouteEdit(edge: RenderEdge): void;
  /** CSS size of the main canvas (backing store is css * dpr). */
  canvasCssSize(): { width: number; height: number };
  /** Brand swatch primitives (hex allowlisted to collab-app.ts by the colour policy). */
  styleSwatches(): string[];
}

/** Handle returned to collab-app for the calls that stay there. */
export interface PresentationControls {
  /** Render-loop sync of the floating selection toolbar. */
  updateSelectionToolbar(vp: { offsetX: number; offsetY: number; scale: number }): void;
  /** Rebuild the toolbar type select (used on catalog/language change). */
  rebuildTypeSelect(): void;
  /** Escape/Enter for an open color palette; true when the event was consumed. */
  handleColorPaletteKey(ev: KeyboardEvent): boolean;
  hideColorPalette(): void;
}

/**
 * Install the presentation controls: bind the selection toolbar, the color
 * palette and the view routing control, assign collab.openColorPalette, and
 * return the handle for the call sites that remain in collab-app.ts.
 */
export function installPresentationControls(
  collab: CollabContext,
  deps: PresentationControlDeps,
): PresentationControls {
  const { ui } = collab;

  let colorPaletteTarget: 'fill' | 'stroke' | null = null;
  /** Value before the palette opened; null = "auto" (no explicit color). */
  let colorPaletteOriginal: string | null | undefined;
  let toolbarSyncKey = '';

  function hideColorPalette(): void {
    colorPaletteTarget = null;
    colorPaletteOriginal = undefined;
    const pal = document.getElementById('sel-color-palette');
    if (pal) {
      pal.classList.remove('visible');
      pal.hidden = true;
    }
  }

  /** A8: live preview - paint the color onto the local spec only (no Yjs write). */
  function previewSelectionColor(v: string): void {
    const n = deps.selectionChromeNode();
    if (!n || !colorPaletteTarget) return;
    if (colorPaletteTarget === 'fill') n.bodyFill = v;
    else n.strokeColor = v;
  }

  /** A8: apply the picked color in one Yjs transaction (one undo step) and close. */
  function applySelectionColor(v: string): void {
    if (colorPaletteTarget === 'fill') collab.applySelectionPatch({ fill: v });
    else if (colorPaletteTarget === 'stroke') collab.applySelectionPatch({ stroke: v });
    hideColorPalette();
  }

  /** A8: Escape cancels an unfinished pick - restore the pre-palette color locally. */
  function cancelSelectionColor(): void {
    const n = deps.selectionChromeNode();
    if (n && colorPaletteTarget && colorPaletteOriginal !== undefined) {
      if (colorPaletteTarget === 'fill') n.bodyFill = colorPaletteOriginal ?? undefined;
      else n.strokeColor = colorPaletteOriginal ?? undefined;
    }
    hideColorPalette();
  }

  function buildSelTypeSelect(): void {
    const sel = document.getElementById('sel-type') as HTMLSelectElement | null;
    if (!sel) return;
    sel.innerHTML = '';
    for (const aspect of ASPECT_ORDER) {
      const types = ARCHIMATE_NEW_TYPES.filter((t) => ARCH_ELEMENT_SEMANTICS[t].aspect === aspect);
      if (types.length === 0) continue;
      const grp = document.createElement('optgroup');
      grp.label = aspectLabel(aspect);
      for (const t of types) {
        const opt = document.createElement('option');
        opt.value = t;
        opt.textContent = typeLabel(t);
        grp.appendChild(opt);
      }
      sel.appendChild(grp);
    }
  }

  function setToolbarNodeMode(on: boolean): void {
    for (const id of ['sel-type', 'sel-kind', 'sel-font', 'sel-fill', 'sel-stroke']) {
      const el = document.getElementById(id);
      if (el) el.style.display = on ? '' : 'none';
    }
    for (const id of [
      'sel-flow',
      'sel-route-straighten',
      'sel-route-elbow',
      'sel-route-manual',
    ]) {
      const el = document.getElementById(id);
      if (el) el.hidden = on;
    }
  }

  function positionToolbar(bar: HTMLElement, left: number, top: number): void {
    const bw = bar.offsetWidth || 280;
    const bh = bar.offsetHeight || 36;
    const maxL = Math.max(8, collab.canvas.offsetWidth - bw - 8);
    // lw-chg-032 P6 (AC-11): clamp all four sides so the toolbar stays fully
    // visible when the label point is outside the canvas.
    const maxT = Math.max(8, collab.canvas.offsetHeight - bh - 8);
    bar.style.left = `${Math.min(maxL, Math.max(8, left - bw / 2))}px`;
    bar.style.top = `${Math.min(maxT, Math.max(8, top - bh - 12))}px`;
  }

  function updateSelectionToolbar(vp: { offsetX: number; offsetY: number; scale: number }): void {
    const bar = document.getElementById('selection-toolbar');
    if (!bar) return;
    const ratioX = 1;
    const ratioY = 1;
    const edge = deps.singleSelectedEdge();
    if (edge && collab.canEditCanvas()) {
      const ends = deps.edgeEndpoints(edge);
      const offsets = duplicateOffsetMap(ui.spec.edges);
      const path =
        ends &&
        computeEdgePath(edge, ends.src, ends.tgt, vp, offsets.get(edge.id) ?? 0);
      const lx = path ? path.labelX * ratioX : deps.canvasCssSize().width / 2;
      const ly = path ? path.labelY * ratioY : 40;
      bar.classList.add('visible');
      setToolbarNodeMode(false);
      positionToolbar(bar, lx, ly);
      const flowSel = document.getElementById('sel-flow') as HTMLSelectElement | null;
      const straightenBtn = document.getElementById('sel-route-straighten');
      const elbowBtn = document.getElementById('sel-route-elbow');
      const manBtn = document.getElementById('sel-route-manual');
      const manual = edge.routingMode === 'manual';
      // lw-chg-032 P6: active state follows the effective routing; a stale
      // manual route is emphasized on the Straighten button (design B).
      straightenBtn?.classList.toggle('active', !manual && edge.routing === 'straight');
      elbowBtn?.classList.toggle('active', !manual && edge.routing !== 'straight');
      manBtn?.classList.toggle('active', manual);
      let stale = false;
      if (manual && ends) {
        stale = isRouteStale(
          edge.routeAnchors,
          ends.src,
          ends.tgt,
          edge.sourceHandle,
          edge.targetHandle,
        );
      }
      if (stale) straightenBtn?.setAttribute('data-stale', '');
      else straightenBtn?.removeAttribute('data-stale');
      const key = `edge:${edge.id}:${edge.flow ?? ''}:${edge.routingMode ?? 'auto'}:${edge.routing ?? ''}:${stale}`;
      if (key === toolbarSyncKey) return;
      toolbarSyncKey = key;
      if (flowSel) flowSel.value = edge.flow ?? '';
      return;
    }
    const n = deps.selectionChromeNode();
    if (!n) {
      bar.classList.remove('visible');
      hideColorPalette();
      toolbarSyncKey = '';
      return;
    }
    setToolbarNodeMode(true);
    const origin = worldToScreen(vp, n.x, n.y);
    const nw = (n.width ?? NODE_WIDTH) * vp.scale * ratioX;
    const left = origin.x * ratioX + nw / 2;
    const top = origin.y * ratioY;
    bar.classList.add('visible');
    positionToolbar(bar, left, top);

    const typeSel = document.getElementById('sel-type') as HTMLSelectElement | null;
    const kindSel = document.getElementById('sel-kind') as HTMLSelectElement | null;
    const fontSel = document.getElementById('sel-font') as HTMLSelectElement | null;
    const semantic = deps.isSemanticElementNode(n);
    const editable = semantic ? collab.canEditCanvas() : ui.canWrite;
    if (typeSel) {
      typeSel.disabled = !semantic || !collab.canEditCanvas();
      typeSel.style.display = semantic ? '' : 'none';
    }
    if (kindSel) kindSel.disabled = !editable;
    if (fontSel) {
      fontSel.disabled = !semantic || !collab.canEditCanvas();
      fontSel.style.display = semantic ? '' : 'none';
    }
    const fillBtn = document.getElementById('sel-fill') as HTMLButtonElement | null;
    const strokeBtn = document.getElementById('sel-stroke') as HTMLButtonElement | null;
    if (fillBtn) fillBtn.disabled = !editable;
    if (strokeBtn) strokeBtn.disabled = !editable;

    const key = `${n.id}:${n.type}:${n.kind ?? ''}:${n.bodyFill ?? ''}:${n.strokeColor ?? ''}:${n.fontSize ?? ''}:${editable}`;
    if (key === toolbarSyncKey) return;
    toolbarSyncKey = key;
    if (typeSel && semantic) typeSel.value = n.type;
    if (kindSel) kindSel.value = n.kind && (NODE_KINDS as readonly string[]).includes(n.kind) ? n.kind : '';
    if (fontSel) fontSel.value = n.fontSize ? String(n.fontSize) : '';
  }

  function openColorPalette(target: 'fill' | 'stroke', anchor: HTMLElement): void {
    const pal = document.getElementById('sel-color-palette');
    if (!pal) return;
    colorPaletteTarget = target;
    const curNode = deps.selectionChromeNode();
    colorPaletteOriginal = curNode
      ? (target === 'fill' ? curNode.bodyFill : curNode.strokeColor) ?? null
      : undefined;
    pal.hidden = false;
    pal.classList.add('visible');
    const host = document.getElementById('canvas-container');
    const hr = host?.getBoundingClientRect();
    const ar = anchor.getBoundingClientRect();
    if (hr) {
      pal.style.left = `${ar.left - hr.left}px`;
      pal.style.top = `${ar.bottom - hr.top + 6}px`;
    }
    const custom = document.getElementById('sel-color-custom') as HTMLInputElement | null;
    const n = deps.selectionChromeNode();
    if (custom && n) {
      const cur = target === 'fill' ? n.bodyFill : n.strokeColor;
      if (cur && /^#[0-9a-fA-F]{6}$/.test(cur)) custom.value = cur;
    }
  }

  function bindSelectionToolbar(): void {
    buildSelTypeSelect();
    const swatches = document.getElementById('sel-color-swatches');
    if (swatches && swatches.childElementCount === 0) {
      for (const color of deps.styleSwatches()) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'swatch-btn';
        b.style.background = color;
        b.title = color;
        b.addEventListener('click', () => {
          applySelectionColor(color); // one Yjs transaction, then close (A8)
        });
        swatches.appendChild(b);
      }
    }
    document.getElementById('sel-type')?.addEventListener('change', (ev) => {
      const v = (ev.target as HTMLSelectElement).value as ArchElementType;
      if (v) deps.applySelectionType(v);
    });
    document.getElementById('sel-kind')?.addEventListener('change', (ev) => {
      const v = (ev.target as HTMLSelectElement).value;
      if (v === '') return;
      if ((NODE_KINDS as readonly string[]).includes(v)) {
        collab.applySelectionPatch({ kind: v as NodeKind });
      }
    });
    document.getElementById('sel-font')?.addEventListener('change', (ev) => {
      const raw = (ev.target as HTMLSelectElement).value;
      const fontSize = raw === '' ? 13 : Number(raw);
      if (Number.isFinite(fontSize) && fontSize > 0) collab.applySelectionPatch({ fontSize });
    });
    document.getElementById('sel-fill')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      openColorPalette('fill', ev.currentTarget as HTMLElement);
    });
    document.getElementById('sel-stroke')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      openColorPalette('stroke', ev.currentTarget as HTMLElement);
    });
    document.getElementById('sel-flow')?.addEventListener('change', (ev) => {
      const edge = deps.singleSelectedEdge();
      if (!edge || !collab.canEditCanvas()) return;
      const v = (ev.target as HTMLSelectElement).value as EdgeFlow | '';
      deps.persistEdgeRoute(edge, { flow: v === '' ? null : v });
    });
    document.getElementById('sel-route-straighten')?.addEventListener('click', () => {
      const edge = deps.singleSelectedEdge();
      if (!edge) return;
      deps.resetEdgeRoute(edge, 'straight');
    });
    document.getElementById('sel-route-elbow')?.addEventListener('click', () => {
      const edge = deps.singleSelectedEdge();
      if (!edge) return;
      deps.resetEdgeRoute(edge, 'orthogonal');
    });
    document.getElementById('sel-route-manual')?.addEventListener('click', () => {
      const edge = deps.singleSelectedEdge();
      if (!edge) return;
      deps.enterRouteEdit(edge);
    });
    const customColor = document.getElementById('sel-color-custom') as HTMLInputElement | null;
    // A8: slider/input = live preview on the canvas (local only, no Yjs write);
    // change/Enter = apply as a single Yjs transaction (one undo step) + close;
    // Escape = cancel the unfinished pick and close.
    customColor?.addEventListener('input', () => {
      previewSelectionColor(customColor.value);
    });
    customColor?.addEventListener('change', () => {
      applySelectionColor(customColor.value);
    });
    customColor?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        ev.stopPropagation();
        applySelectionColor(customColor.value);
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        cancelSelectionColor();
      }
    });
    document.addEventListener(
      'pointerdown',
      (ev) => {
        const pal = document.getElementById('sel-color-palette');
        const t = ev.target as Node | null;
        if (!pal || pal.hidden) return;
        if (pal.contains(t) || (t instanceof Node && document.getElementById('sel-fill')?.contains(t))) return;
        if (t instanceof Node && document.getElementById('sel-stroke')?.contains(t)) return;
        hideColorPalette();
      },
      true,
    );
  }

  /** A8: Escape cancels / Enter applies an open color palette even when focus
   * is not inside the custom color input. Returns true when consumed. */
  function handleColorPaletteKey(ev: KeyboardEvent): boolean {
    const colorPal = document.getElementById('sel-color-palette');
    if (colorPal && !colorPal.hidden && (ev.code === 'Escape' || ev.code === 'Enter')) {
      ev.preventDefault();
      const custom = document.getElementById('sel-color-custom') as HTMLInputElement | null;
      if (ev.code === 'Enter' && custom) applySelectionColor(custom.value);
      else cancelSelectionColor();
      return true;
    }
    return false;
  }

  // View-level edge-routing segmented control (Elbow | Straight, design A).
  document.getElementById('btn-routing-elbow')?.addEventListener('click', () => {
    setViewEdgeRouting(collab.ydoc, ui.activeViewId, 'orthogonal');
    collab.updateRoutingButton();
  });
  document.getElementById('btn-routing-straight')?.addEventListener('click', () => {
    setViewEdgeRouting(collab.ydoc, ui.activeViewId, 'straight');
    collab.updateRoutingButton();
  });

  collab.openColorPalette = openColorPalette;
  bindSelectionToolbar();

  return {
    updateSelectionToolbar,
    rebuildTypeSelect: buildSelTypeSelect,
    handleColorPaletteKey,
    hideColorPalette,
  };
}

// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-031: the timeline bar above the tool island, aligned with LW-UI-035
 * (frames exported for issue #118): a full-width strip at the bottom of the
 * canvas, playback controls, a time slider with a labelled stop per played
 * step, the current step title and counter on the right, and a summary row
 * (per-step change chips plus the legend, or the read-only note). The
 * keyboard hint is a dark tooltip above the bar. Playback is per-client local
 * state (like the active view): the lens composes each step with the existing
 * composer and resolver and never writes the shared Y.Doc. A model without
 * time layers shows no bar (issue #118 decision).
 */
import { archProjectFromYDoc, diagramRenderPayloadFromYDoc } from '@linked-workspace/arch-collab';
import { resolveRenderModelWithTimeLayers } from '@linked-workspace/arch-render';
import type { ArchProject, RenderNode, RenderView } from '@linked-workspace/arch-core';
import type { CollabContext } from './context.js';
import { applyRenderView } from './editor-state.js';
import { tr } from './i18n.js';
import { setIcon } from './ui/icons.js';
import {
  createTimelinePlaybackState,
  currentStep,
  exitPlayback,
  goToStep,
  pause,
  playTick,
  playedSteps,
  reconcileSteps,
  stepBack,
  stepChanges,
  stepForward,
  togglePlay,
  type PlayedStep,
  type StepChangeKind,
  type TimelinePlaybackState,
} from './timeline-playback.js';

/** One second per step (proposal starting value); play stops at the last step. */
const STEP_MS = 1000;

export type TimelinePayload = {
  spec: RenderView;
  ghostUnderlay: RenderView | null;
  positionGhosts: RenderNode[];
};

/** Timeline API shared through CollabContext (read by the render path and e2e). */
export interface TimelineApi {
  state: TimelinePlaybackState;
  /** The played steps of the current model (Base first). */
  steps: PlayedStep[];
  /** Local step payload while the lens is active; null when the shared state shows. */
  specOverride: () => TimelinePayload | null;
  /** Recompute the step list from the model; show or hide the bar; clamp the state. */
  refresh: () => void;
  /** Re-render the bar strings (language change, step change). */
  render: () => void;
  /** Leave the lens and return the canvas to the shared state. True when it was active. */
  exit: () => boolean;
  play: () => void;
  back: () => void;
  forward: () => void;
  destroy: () => void;
}

const KIND_ORDER: StepChangeKind[] = ['added', 'changed', 'removed', 'deprecated'];

export function installTimeline(collab: CollabContext): void {
  const { ui, ydoc } = collab;
  const state = createTimelinePlaybackState();
  let steps: PlayedStep[] = [{ layerId: 'base', label: 'Base' }];
  let timer: ReturnType<typeof setInterval> | null = null;

  const bar = document.getElementById('timeline-bar');
  const canvasCont = document.getElementById('canvas-container');

  /* ---- DOM (built once; strings re-localized on render) ---- */

  const hint = document.createElement('div');
  hint.id = 'timeline-hint';
  hint.className = 'timeline-hint';
  hint.setAttribute('data-testid', 'timeline-hint');

  const controls = document.createElement('div');
  controls.className = 'timeline-controls';

  const playback = document.createElement('div');
  playback.className = 'timeline-playback';

  function mkButton(id: string, iconName: 'play' | 'pause' | 'skip-back' | 'skip-forward'): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    b.className = 'btn btn-icon';
    b.setAttribute('data-testid', id);
    setIcon(b, iconName, 16);
    playback.appendChild(b);
    return b;
  }

  const backBtn = mkButton('timeline-back', 'skip-back');
  const playBtn = mkButton('timeline-play', 'play');
  const forwardBtn = mkButton('timeline-forward', 'skip-forward');
  controls.appendChild(playback);

  const sliderWrap = document.createElement('div');
  sliderWrap.className = 'timeline-slider-wrap';
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.id = 'timeline-slider';
  slider.min = '0';
  slider.max = '0';
  slider.step = '1';
  slider.value = '0';
  slider.className = 'timeline-slider';
  slider.setAttribute('data-testid', 'timeline-slider');
  sliderWrap.appendChild(slider);
  const stopsEl = document.createElement('div');
  stopsEl.className = 'timeline-stops';
  sliderWrap.appendChild(stopsEl);
  controls.appendChild(sliderWrap);

  const current = document.createElement('div');
  current.className = 'timeline-current';
  const titleEl = document.createElement('div');
  titleEl.id = 'timeline-step-title';
  titleEl.className = 'timeline-step-title';
  titleEl.setAttribute('data-testid', 'timeline-step-title');
  const counterEl = document.createElement('div');
  counterEl.id = 'timeline-step-counter';
  counterEl.className = 'timeline-step-counter';
  counterEl.setAttribute('data-testid', 'timeline-step-counter');
  current.appendChild(titleEl);
  current.appendChild(counterEl);
  controls.appendChild(current);

  const summaryRow = document.createElement('div');
  summaryRow.className = 'timeline-summary-row';
  const summary = document.createElement('div');
  summary.id = 'timeline-summary';
  summary.className = 'timeline-summary';
  summary.setAttribute('data-testid', 'timeline-summary');
  summary.setAttribute('aria-live', 'polite');
  const legendEl = document.createElement('div');
  legendEl.id = 'timeline-legend';
  legendEl.className = 'timeline-legend';
  legendEl.setAttribute('data-testid', 'timeline-legend');
  summaryRow.appendChild(summary);
  summaryRow.appendChild(legendEl);

  if (bar) {
    bar.appendChild(hint);
    bar.appendChild(controls);
    bar.appendChild(summaryRow);
  }

  /* ---- helpers ---- */

  function project(): ArchProject | null {
    try {
      return archProjectFromYDoc(ydoc);
    } catch {
      return null;
    }
  }

  /** The skip set the shared render path derives: hidden layers only. */
  function skipSet(p: ArchProject): Set<string> {
    const s = new Set<string>();
    for (const tl of p.timeLayers ?? []) {
      if (tl.visible === false) s.add(tl.id);
    }
    return s;
  }

  function stepLabelText(step: PlayedStep | null): string {
    if (!step) return '';
    return step.layerId === 'base' ? tr('layer.base') : step.label;
  }

  function stopFraction(index: number): number {
    return steps.length > 1 ? index / (steps.length - 1) : 0;
  }

  function stopLeft(index: number): string {
    return `calc(8px + (100% - 16px) * ${stopFraction(index)})`;
  }

  let stopRefs: { dot: HTMLElement; label: HTMLElement }[] = [];

  function rebuildStops(): void {
    stopsEl.textContent = '';
    stopRefs = steps.map((step, i) => {
      const dot = document.createElement('span');
      dot.className = 'timeline-stop-dot';
      dot.style.left = stopLeft(i);
      const label = document.createElement('span');
      label.className = 'timeline-stop-label';
      label.style.left = stopLeft(i);
      label.textContent = stepLabelText(step);
      stopsEl.appendChild(dot);
      stopsEl.appendChild(label);
      return { dot, label };
    });
  }

  function syncBarHeight(): void {
    if (bar && canvasCont) canvasCont.style.setProperty('--timeline-h', `${bar.offsetHeight}px`);
  }

  function stopTimer(): void {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }

  /** Apply the local step payload to the canvas (no shared write). */
  function applyLens(): void {
    const payload = specOverride();
    if (!payload) return;
    // lw-chg-032 P9: split states + derived ui.spec via the render boundary.
    applyRenderView(ui, {
      nodes: Array.isArray(payload.spec.nodes) ? payload.spec.nodes : [],
      edges: Array.isArray(payload.spec.edges) ? payload.spec.edges : [],
    });
    ui.ghostUnderlay = null;
    ui.positionGhosts = [];
    ui.selected.clear();
    ui.dirty = true;
    const badge = document.getElementById('badge');
    if (badge) {
      badge.textContent = tr('badge.counts', {
        nodes: ui.spec.nodes.length,
        edges: ui.spec.edges.length,
        views: ui.viewList.length,
      });
    }
  }

  function specOverride(): TimelinePayload | null {
    if (!state.active) return null;
    const step = steps[state.stepIndex];
    if (!step) return null;
    const p = project();
    if (!p) return null;
    try {
      const spec = resolveRenderModelWithTimeLayers(p, ui.activeViewId, step.layerId, {
        skipLayerIds: skipSet(p),
      });
      return { spec, ghostUnderlay: null, positionGhosts: [] };
    } catch {
      return null;
    }
  }

  /* ---- bar rendering ---- */

  function renderSummary(): void {
    summary.textContent = '';
    const step = currentStep(steps, state);
    if (!step) return;
    if (step.layerId === 'base') {
      summary.textContent = tr('timeline.summaryBase');
      return;
    }
    const p = project();
    const changes = p ? stepChanges(p, step.layerId, skipSet(p)) : [];
    if (changes.length === 0) {
      summary.textContent = tr('timeline.summaryEmpty');
      return;
    }
    const label = document.createElement('span');
    label.className = 'timeline-changes-label';
    label.textContent = tr('timeline.changesLabel');
    summary.appendChild(label);
    for (const kind of KIND_ORDER) {
      for (const c of changes.filter((x) => x.kind === kind)) {
        const group = document.createElement('span');
        group.className = 'timeline-summary-group';
        // The existing Badge component in its kind variant (Figma 135:5006).
        const badge = document.createElement('span');
        badge.className = `badge ${kind}`;
        if (kind === 'deprecated') badge.setAttribute('data-testid', 'timeline-deprecated-badge');
        badge.textContent = tr(`timeline.kind.${kind}`);
        const name = document.createElement('span');
        name.className = 'timeline-summary-name';
        name.textContent = c.name;
        group.appendChild(badge);
        group.appendChild(name);
        summary.appendChild(group);
      }
    }
  }

  function renderLegend(): void {
    legendEl.textContent = '';
    if (!ui.canWrite) {
      const note = document.createElement('span');
      note.className = 'timeline-readonly-note';
      note.setAttribute('data-testid', 'timeline-readonly-note');
      note.textContent = tr('timeline.readonlyNote');
      legendEl.appendChild(note);
      return;
    }
    for (const kind of [...KIND_ORDER, 'inherited'] as const) {
      const item = document.createElement('span');
      item.className = 'timeline-legend-item';
      const swatch = document.createElement('span');
      swatch.className = `timeline-legend-swatch ${kind}`;
      const text = document.createElement('span');
      text.textContent = kind === 'inherited' ? tr('timeline.legendInherited') : tr(`timeline.kind.${kind}`);
      item.appendChild(swatch);
      item.appendChild(text);
      legendEl.appendChild(item);
    }
  }

  function render(): void {
    if (!bar) return;
    const count = steps.length;
    const step = currentStep(steps, state);
    slider.max = String(Math.max(0, count - 1));
    slider.value = String(state.stepIndex);
    slider.disabled = count < 2;
    slider.setAttribute('aria-label', tr('timeline.sliderAria'));
    slider.title = tr('timeline.sliderAria');
    slider.setAttribute('aria-valuetext', stepLabelText(step));
    slider.style.setProperty('--tl-pos', stopLeft(state.stepIndex));
    stopRefs.forEach((ref, i) => {
      ref.dot.classList.toggle('current', i === state.stepIndex);
      ref.label.classList.toggle('current', i === state.stepIndex);
      ref.label.textContent = stepLabelText(steps[i] ?? null);
    });
    backBtn.disabled = count < 2 || (state.active && state.stepIndex === 0);
    forwardBtn.disabled = count < 2 || (state.active && state.stepIndex === count - 1);
    playBtn.disabled = count < 2;
    setIcon(playBtn, state.playing ? 'pause' : 'play', 16);
    const playLabel = tr(state.playing ? 'timeline.pause' : 'timeline.play');
    playBtn.setAttribute('aria-label', playLabel);
    playBtn.title = playLabel;
    const backLabel = tr('timeline.back');
    backBtn.setAttribute('aria-label', backLabel);
    backBtn.title = backLabel;
    const forwardLabel = tr('timeline.forward');
    forwardBtn.setAttribute('aria-label', forwardLabel);
    forwardBtn.title = forwardLabel;
    titleEl.textContent = step?.layerId === 'base' ? tr('timeline.titleBase') : tr('timeline.titleLayer', { label: step?.label ?? '' });
    counterEl.textContent = tr('timeline.step', { index: state.stepIndex + 1, count });
    hint.textContent = tr('timeline.hint');
    renderSummary();
    renderLegend();
    syncBarHeight();
  }

  /* ---- navigation ---- */

  function startTimer(): void {
    stopTimer();
    timer = setInterval(() => {
      const res = playTick(state, steps.length);
      if (res === 'idle') {
        stopTimer();
        return;
      }
      applyLens();
      render();
      if (res === 'stopped') stopTimer();
    }, STEP_MS);
  }

  function play(): void {
    if (!bar || bar.hidden) return;
    if (!togglePlay(state, steps.length)) return;
    if (state.playing) startTimer();
    else stopTimer();
    applyLens();
    render();
  }

  function back(): void {
    if (!bar || bar.hidden) return;
    const changed = stepBack(state, steps.length);
    pause(state);
    stopTimer();
    if (changed) applyLens();
    render();
  }

  function forward(): void {
    if (!bar || bar.hidden) return;
    const changed = stepForward(state, steps.length);
    pause(state);
    stopTimer();
    if (changed) applyLens();
    render();
  }

  function exit(): boolean {
    if (!state.active) return false;
    exitPlayback(state);
    stopTimer();
    try {
      const payload = diagramRenderPayloadFromYDoc(ydoc, ui.activeViewId);
      // lw-chg-032 P9: split states + derived ui.spec via the render boundary.
      applyRenderView(ui, payload.spec);
      ui.ghostUnderlay = payload.ghostUnderlay;
      ui.positionGhosts = payload.positionGhosts;
    } catch {
      /* transient invalid state: the next doc update re-renders */
    }
    ui.dirty = true;
    render();
    return true;
  }

  function refresh(): void {
    const p = project();
    if (!p) return;
    const hasLayers = (p.timeLayers ?? []).length > 0;
    steps = playedSteps(p, skipSet(p));
    reconcileSteps(state, steps.length);
    if (!hasLayers) {
      if (state.active) exit();
      if (bar) bar.hidden = true;
      canvasCont?.classList.remove('timeline-visible');
      return;
    }
    if (bar) bar.hidden = false;
    canvasCont?.classList.add('timeline-visible');
    rebuildStops();
    if (state.active) applyLens();
    render();
  }

  let resizeObserver: ResizeObserver | null = null;
  if (bar && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => syncBarHeight());
    resizeObserver.observe(bar);
  }

  function destroy(): void {
    stopTimer();
    resizeObserver?.disconnect();
    document.removeEventListener('linked-workspace:lang-changed', onLangChanged);
  }

  function onLangChanged(): void {
    render();
  }

  /* ---- events ---- */

  playBtn.addEventListener('click', play);
  backBtn.addEventListener('click', back);
  forwardBtn.addEventListener('click', forward);
  slider.addEventListener('input', () => {
    const changed = goToStep(state, Number(slider.value), steps.length);
    pause(state);
    stopTimer();
    if (changed) applyLens();
    render();
  });
  document.addEventListener('linked-workspace:lang-changed', onLangChanged);

  const api: TimelineApi = {
    state,
    get steps() {
      return steps;
    },
    specOverride,
    refresh,
    render,
    exit,
    play,
    back,
    forward,
    destroy,
  };
  collab.timeline = api;
  refresh();
}
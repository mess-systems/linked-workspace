// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-031: the timeline bar above the tool island. Playback is per-client
 * local state (like the active view): the lens composes each step with the
 * existing composer and resolver and never writes the shared Y.Doc. The bar
 * is visible whenever the model has time layers; a model without time layers
 * shows no bar. Controls: play/pause, step back, step forward, a time slider
 * and the current step label, plus the per-step change summary.
 */
import { archProjectFromYDoc, diagramRenderPayloadFromYDoc } from '@linked-workspace/arch-collab';
import { resolveRenderModelWithTimeLayers } from '@linked-workspace/arch-render';
import type { ArchProject, RenderNode, RenderView } from '@linked-workspace/arch-core';
import type { CollabContext } from './context.js';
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

  /* ---- DOM (built once; strings re-localized on render) ---- */

  const controls = document.createElement('div');
  controls.className = 'timeline-controls';

  function mkButton(id: string, iconName: 'play' | 'pause' | 'skip-back' | 'skip-forward'): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    b.className = 'btn btn-icon';
    b.setAttribute('data-testid', id);
    setIcon(b, iconName, 16);
    controls.appendChild(b);
    return b;
  }

  const backBtn = mkButton('timeline-back', 'skip-back');
  const playBtn = mkButton('timeline-play', 'play');
  const forwardBtn = mkButton('timeline-forward', 'skip-forward');

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.id = 'timeline-slider';
  slider.min = '0';
  slider.max = '0';
  slider.step = '1';
  slider.value = '0';
  slider.className = 'timeline-slider';
  slider.setAttribute('data-testid', 'timeline-slider');
  controls.appendChild(slider);

  const stepLabel = document.createElement('span');
  stepLabel.id = 'timeline-step-label';
  stepLabel.className = 'timeline-step-label';
  stepLabel.setAttribute('data-testid', 'timeline-step-label');
  controls.appendChild(stepLabel);

  const hint = document.createElement('span');
  hint.id = 'timeline-hint';
  hint.className = 'timeline-hint';
  hint.setAttribute('data-testid', 'timeline-hint');
  controls.appendChild(hint);

  const summary = document.createElement('div');
  summary.id = 'timeline-summary';
  summary.className = 'timeline-summary';
  summary.setAttribute('data-testid', 'timeline-summary');
  summary.setAttribute('aria-live', 'polite');

  if (bar) {
    bar.appendChild(controls);
    bar.appendChild(summary);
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
    ui.spec = {
      nodes: Array.isArray(payload.spec.nodes) ? payload.spec.nodes : [],
      edges: Array.isArray(payload.spec.edges) ? payload.spec.edges : [],
    };
    ui.specRevision += 1;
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
    if (!state.active) {
      summary.textContent = tr('timeline.summaryInactive');
      return;
    }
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
    for (const kind of KIND_ORDER) {
      const group = changes.filter((c) => c.kind === kind);
      if (group.length === 0) continue;
      const row = document.createElement('span');
      row.className = 'timeline-summary-group';
      const kindLabel = document.createElement('span');
      kindLabel.className = 'timeline-summary-kind';
      kindLabel.textContent = `${tr(`timeline.kind.${kind}`)}:`;
      row.appendChild(kindLabel);
      for (const c of group) {
        if (kind === 'deprecated') {
          // The existing Badge component in its Deprecated variant (Figma 135:5006).
          const badge = document.createElement('span');
          badge.className = 'badge deprecated';
          badge.setAttribute('data-testid', 'timeline-deprecated-badge');
          badge.textContent = c.name;
          row.appendChild(badge);
        } else {
          const name = document.createElement('span');
          name.className = 'timeline-summary-name';
          name.textContent = c.name;
          row.appendChild(name);
        }
      }
      summary.appendChild(row);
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
    stepLabel.textContent = tr('timeline.step', {
      index: state.stepIndex + 1,
      count,
      label: stepLabelText(step),
    });
    hint.textContent = tr('timeline.hint');
    renderSummary();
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
      ui.spec = payload.spec;
      ui.specRevision += 1;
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
      return;
    }
    if (bar) bar.hidden = false;
    if (state.active) applyLens();
    render();
  }

  function destroy(): void {
    stopTimer();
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
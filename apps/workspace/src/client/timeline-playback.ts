// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Local (per-client) timeline playback over the ArchJSON time layers
 * (lw-chg-031, LW-FR-MDL-005, LW-FR-EDT-001). Pure logic: no DOM, no Y.Doc,
 * no writes. Like the active view (local-view.ts), the playback state belongs
 * to one client; it never changes the shared active time layer and never
 * touches the shared document. The wiring in timeline.ts composes each step
 * with the existing composer and resolver.
 */
import { composeTimeLayeredProject, sortTimeLayers } from '@linked-workspace/arch-core';
import type { ArchProject } from '@linked-workspace/arch-core';

/** One played step: the baseline first, then each playable time layer in order. */
export type PlayedStep = {
  /** 'base' for the baseline, otherwise the time layer id. */
  layerId: string;
  /** Layer label as stored in the model; the UI localizes the baseline. */
  label: string;
};

/**
 * The played step sequence: Base first, then the time layers in `orderIndex`
 * order (ties by id, as sortTimeLayers), skipping `visible: false` layers and
 * ids in `skipLayerIds`. The counter counts only these steps.
 */
export function playedSteps(
  project: ArchProject,
  skipLayerIds?: ReadonlySet<string>,
): PlayedStep[] {
  const skip = skipLayerIds ?? new Set<string>();
  const steps: PlayedStep[] = [{ layerId: 'base', label: 'Base' }];
  for (const tl of sortTimeLayers(project.timeLayers ?? [])) {
    if (tl.visible === false || skip.has(tl.id)) continue;
    steps.push({ layerId: tl.id, label: tl.label });
  }
  return steps;
}

/** Per-client playback state. `active` means the canvas shows the local step lens. */
export interface TimelinePlaybackState {
  /** Index into the played steps; always clamped to the list. */
  stepIndex: number;
  playing: boolean;
  /** The local lens is active: the canvas shows the composed step, not the shared state. */
  active: boolean;
}

export function createTimelinePlaybackState(): TimelinePlaybackState {
  return { stepIndex: 0, playing: false, active: false };
}

function activateAtBase(state: TimelinePlaybackState): void {
  state.active = true;
  state.stepIndex = 0;
}

/**
 * Step forward. The cursor starts at Base, so the first forward from the
 * ready state activates the lens on the second step; afterwards it advances
 * one played step and clamps at the last step (returns false when nothing
 * changed).
 */
export function stepForward(state: TimelinePlaybackState, stepCount: number): boolean {
  if (!state.active) {
    state.active = true;
    state.stepIndex = Math.min(1, Math.max(0, stepCount - 1));
    return true;
  }
  if (state.stepIndex >= stepCount - 1) return false;
  state.stepIndex += 1;
  return true;
}

/** Step back. The first interaction activates the lens at Base; clamps at the first step. */
export function stepBack(state: TimelinePlaybackState, stepCount: number): boolean {
  if (!state.active) {
    activateAtBase(state);
    return true;
  }
  if (state.stepIndex <= 0) return false;
  state.stepIndex -= 1;
  return true;
}

/** Go to an explicit played step (slider). Activates the lens at the clamped index. */
export function goToStep(state: TimelinePlaybackState, index: number, stepCount: number): boolean {
  const clamped = Math.min(Math.max(0, index), Math.max(0, stepCount - 1));
  const changed = !state.active || state.stepIndex !== clamped;
  state.active = true;
  state.stepIndex = clamped;
  return changed;
}

/**
 * Play / pause toggle. Play needs at least two played steps; it starts at Base
 * when the lens is inactive and restarts from Base when already on the last
 * step (no auto-looping). Returns false when there is nothing to play.
 */
export function togglePlay(state: TimelinePlaybackState, stepCount: number): boolean {
  if (state.playing) {
    state.playing = false;
    return true;
  }
  if (stepCount < 2) return false;
  if (!state.active) activateAtBase(state);
  if (state.stepIndex >= stepCount - 1) state.stepIndex = 0;
  state.playing = true;
  return true;
}

export type TickResult = 'advanced' | 'stopped' | 'idle';

/** One play tick (the 1 s timer). Advances one step; stops at the last step. */
export function playTick(state: TimelinePlaybackState, stepCount: number): TickResult {
  if (!state.playing) return 'idle';
  if (state.stepIndex < stepCount - 1) {
    state.stepIndex += 1;
    return 'advanced';
  }
  state.playing = false;
  return 'stopped';
}

/** Pause without leaving the lens. */
export function pause(state: TimelinePlaybackState): void {
  state.playing = false;
}

/** Exit the lens (Escape, or the shared active layer changed): back to the shared state. */
export function exitPlayback(state: TimelinePlaybackState): void {
  state.active = false;
  state.playing = false;
  state.stepIndex = 0;
}

/**
 * Keep the state valid when the played step list changes (a layer was hidden,
 * deleted or added). Clamps the index; stops play when fewer than two steps
 * remain.
 */
export function reconcileSteps(state: TimelinePlaybackState, stepCount: number): void {
  if (stepCount <= 0) {
    exitPlayback(state);
    return;
  }
  if (state.stepIndex > stepCount - 1) state.stepIndex = stepCount - 1;
  if (stepCount < 2) state.playing = false;
}

/** The current played step, or null when the list is empty. */
export function currentStep(steps: readonly PlayedStep[], state: TimelinePlaybackState): PlayedStep | null {
  return steps[state.stepIndex] ?? null;
}

export type StepChangeKind = 'added' | 'changed' | 'removed' | 'deprecated';

export type StepChange = {
  kind: StepChangeKind;
  id: string;
  name: string;
  object: 'element' | 'relation';
};

/**
 * What changed in one step, from the layer's own deltas (the composed lineage
 * is cumulative and a removed object leaves no lineage entry). Ops map to
 * added / changed / removed / deprecated; viewPatches count as changed for an
 * object with no delta entry of its own. Names resolve from the composed state
 * up to the previous played step; an `add` delta carries its own name. The Base
 * step has no changes.
 */
export function stepChanges(
  project: ArchProject,
  layerId: string,
  skipLayerIds?: ReadonlySet<string>,
): StepChange[] {
  if (layerId === 'base') return [];
  const layers = sortTimeLayers(project.timeLayers ?? []);
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx < 0) return [];
  const layer = layers[idx]!;
  const skip = skipLayerIds ?? new Set<string>();

  let prevId = 'base';
  for (let i = idx - 1; i >= 0; i -= 1) {
    const l = layers[i]!;
    if (l.visible !== false && !skip.has(l.id)) {
      prevId = l.id;
      break;
    }
  }
  const elNames = new Map<string, string>();
  const relNames = new Map<string, string>();
  try {
    const { merged } = composeTimeLayeredProject(project, prevId, { skipLayerIds: skip });
    for (const e of merged.elements) elNames.set(e.id, e.name);
    for (const r of merged.relations) relNames.set(r.id, r.label ?? r.id);
  } catch {
    /* invalid intermediate state: fall back to ids */
  }

  const byId = new Map<string, StepChange>();
  for (const d of layer.elementDeltas) {
    switch (d.op) {
      case 'add':
        byId.set(d.element.id, { kind: 'added', id: d.element.id, name: d.element.name, object: 'element' });
        break;
      case 'patch':
        byId.set(d.id, { kind: 'changed', id: d.id, name: elNames.get(d.id) ?? d.id, object: 'element' });
        break;
      case 'remove':
        byId.set(d.id, { kind: 'removed', id: d.id, name: elNames.get(d.id) ?? d.id, object: 'element' });
        break;
      case 'deprecate':
        byId.set(d.id, { kind: 'deprecated', id: d.id, name: elNames.get(d.id) ?? d.id, object: 'element' });
        break;
      default:
        break;
    }
  }
  for (const d of layer.relationDeltas) {
    switch (d.op) {
      case 'add':
        byId.set(d.relation.id, {
          kind: 'added',
          id: d.relation.id,
          name: d.relation.label ?? d.relation.id,
          object: 'relation',
        });
        break;
      case 'patch':
        byId.set(d.id, { kind: 'changed', id: d.id, name: relNames.get(d.id) ?? d.id, object: 'relation' });
        break;
      case 'remove':
        byId.set(d.id, { kind: 'removed', id: d.id, name: relNames.get(d.id) ?? d.id, object: 'relation' });
        break;
      case 'deprecate':
        byId.set(d.id, { kind: 'deprecated', id: d.id, name: relNames.get(d.id) ?? d.id, object: 'relation' });
        break;
      default:
        break;
    }
  }
  for (const p of Object.values(layer.viewPatches ?? {})) {
    for (const vn of p.viewNodePatches ?? []) {
      if (byId.has(vn.elementId)) continue;
      byId.set(vn.elementId, {
        kind: 'changed',
        id: vn.elementId,
        name: elNames.get(vn.elementId) ?? vn.elementId,
        object: 'element',
      });
    }
  }
  return [...byId.values()];
}
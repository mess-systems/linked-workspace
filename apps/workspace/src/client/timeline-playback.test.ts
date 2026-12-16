// SPDX-License-Identifier: AGPL-3.0-only
// lw-chg-031: pure playback logic over the ArchJSON time layers. The fixture
// is tools/fixtures/arch-diagram/time-layers.archjson (baseline, 2026-q3, 2027).
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArchProject } from '@linked-workspace/arch-core';
import type { ArchProject } from '@linked-workspace/arch-core';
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
} from './timeline-playback.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixturePath = join(here, '../../../../tools/fixtures/arch-diagram/time-layers.archjson');

async function fixture(): Promise<ArchProject> {
  return parseArchProject(await readFile(fixturePath, 'utf8'));
}

function withHidden(project: ArchProject, layerId: string): ArchProject {
  const copy = JSON.parse(JSON.stringify(project)) as ArchProject;
  const layer = copy.timeLayers?.find((l) => l.id === layerId);
  if (layer) layer.visible = false;
  return copy;
}

describe('played steps', () => {
  it('[lw-chg-031-timeline-playback/AC-1] steps are Base, 3Q2026, 2027 with both layers visible; the counter counts three', async () => {
    const project = await fixture();
    const steps = playedSteps(project);
    expect(steps.map((s) => s.layerId)).toEqual(['base', '2026-q3', '2027']);
    expect(steps.map((s) => s.label)).toEqual(['Base', '3Q2026', '2027']);
    expect(steps.length).toBe(3);
  });

  it('[lw-chg-031-timeline-playback/AC-1] ties in orderIndex fall back to id order, as sortTimeLayers', async () => {
    const project = await fixture();
    for (const l of project.timeLayers ?? []) l.orderIndex = 1;
    const steps = playedSteps(project);
    expect(steps.map((s) => s.layerId)).toEqual(['base', '2026-q3', '2027']);
  });

  it('[lw-chg-031-timeline-playback/AC-2] a visible:false layer is skipped; the counter shows two steps', async () => {
    const project = withHidden(await fixture(), '2027');
    const steps = playedSteps(project);
    expect(steps.map((s) => s.layerId)).toEqual(['base', '2026-q3']);
    expect(steps.length).toBe(2);
  });

  it('[lw-chg-031-timeline-playback/AC-2] an id in skipLayerIds is skipped even when visible', async () => {
    const project = await fixture();
    const steps = playedSteps(project, new Set(['2026-q3']));
    expect(steps.map((s) => s.layerId)).toEqual(['base', '2027']);
  });

  it('[lw-chg-031-timeline-playback/AC-9] a model without time layers has only the Base step', async () => {
    const project = await fixture();
    delete project.timeLayers;
    const steps = playedSteps(project);
    expect(steps.map((s) => s.layerId)).toEqual(['base']);
  });
});

describe('navigation', () => {
  it('[lw-chg-031-timeline-playback/AC-4] step forward and back move one played step and clamp at the ends', () => {
    const state = createTimelinePlaybackState();
    expect(state.active).toBe(false);
    // The cursor starts at Base: the first forward activates the lens on step 2.
    expect(stepForward(state, 3)).toBe(true);
    expect(state.active).toBe(true);
    expect(state.stepIndex).toBe(1);
    expect(stepForward(state, 3)).toBe(true);
    expect(state.stepIndex).toBe(2);
    expect(stepForward(state, 3)).toBe(false);
    expect(state.stepIndex).toBe(2);
    expect(stepBack(state, 3)).toBe(true);
    expect(state.stepIndex).toBe(1);
    expect(stepBack(state, 3)).toBe(true);
    expect(state.stepIndex).toBe(0);
    expect(stepBack(state, 3)).toBe(false);
    expect(state.stepIndex).toBe(0);
    // Step back from the ready state activates the lens at Base.
    const fresh = createTimelinePlaybackState();
    expect(stepBack(fresh, 3)).toBe(true);
    expect(fresh.active).toBe(true);
    expect(fresh.stepIndex).toBe(0);
  });

  it('[lw-chg-031-timeline-playback/AC-4] the slider goes to the chosen step, clamped to the played range', () => {
    const state = createTimelinePlaybackState();
    expect(goToStep(state, 2, 3)).toBe(true);
    expect(state.active).toBe(true);
    expect(state.stepIndex).toBe(2);
    expect(goToStep(state, 99, 3)).toBe(false);
    expect(state.stepIndex).toBe(2);
    expect(goToStep(state, -5, 3)).toBe(true);
    expect(state.stepIndex).toBe(0);
    expect(goToStep(state, 0, 3)).toBe(false);
  });

  it('[lw-chg-031-timeline-playback/AC-4] currentStep returns the played step of the index', async () => {
    const steps = playedSteps(await fixture());
    const state = createTimelinePlaybackState();
    goToStep(state, 1, steps.length);
    expect(currentStep(steps, state)?.layerId).toBe('2026-q3');
  });
});

describe('play tempo and end', () => {
  it('[lw-chg-031-timeline-playback/AC-3] play advances one step per tick and stops at the last step without looping', () => {
    const state = createTimelinePlaybackState();
    expect(togglePlay(state, 3)).toBe(true);
    expect(state.playing).toBe(true);
    expect(state.active).toBe(true);
    expect(state.stepIndex).toBe(0);
    expect(playTick(state, 3)).toBe('advanced');
    expect(state.stepIndex).toBe(1);
    expect(playTick(state, 3)).toBe('advanced');
    expect(state.stepIndex).toBe(2);
    expect(playTick(state, 3)).toBe('stopped');
    expect(state.playing).toBe(false);
    expect(state.stepIndex).toBe(2);
    expect(playTick(state, 3)).toBe('idle');
    expect(state.stepIndex).toBe(2);
  });

  it('[lw-chg-031-timeline-playback/AC-3] pause keeps the current step; play resumes from it', () => {
    const state = createTimelinePlaybackState();
    togglePlay(state, 3);
    playTick(state, 3);
    pause(state);
    expect(state.playing).toBe(false);
    expect(state.stepIndex).toBe(1);
    expect(playTick(state, 3)).toBe('idle');
    togglePlay(state, 3);
    expect(state.playing).toBe(true);
    expect(state.stepIndex).toBe(1);
    expect(playTick(state, 3)).toBe('advanced');
    expect(state.stepIndex).toBe(2);
  });

  it('[lw-chg-031-timeline-playback/AC-3] play on the last step restarts at Base; with one step there is nothing to play', () => {
    const state = createTimelinePlaybackState();
    goToStep(state, 2, 3);
    togglePlay(state, 3);
    expect(state.stepIndex).toBe(0);
    expect(state.playing).toBe(true);
    const single = createTimelinePlaybackState();
    expect(togglePlay(single, 1)).toBe(false);
    expect(single.playing).toBe(false);
  });

  it('[lw-chg-031-timeline-playback/AC-3] reconcile stops play when fewer than two steps remain and clamps the index', () => {
    const state = createTimelinePlaybackState();
    togglePlay(state, 3);
    playTick(state, 3);
    playTick(state, 3);
    reconcileSteps(state, 2);
    expect(state.stepIndex).toBe(1);
    expect(state.playing).toBe(true);
    reconcileSteps(state, 1);
    expect(state.stepIndex).toBe(0);
    expect(state.playing).toBe(false);
  });

  it('[lw-chg-031-timeline-playback/AC-7] exit returns to the shared state: lens off, paused, step reset', () => {
    const state = createTimelinePlaybackState();
    togglePlay(state, 3);
    playTick(state, 3);
    exitPlayback(state);
    expect(state.active).toBe(false);
    expect(state.playing).toBe(false);
    expect(state.stepIndex).toBe(0);
  });
});

describe('per-step change summary', () => {
  it('[lw-chg-031-timeline-playback/AC-6] the Base step has no changes', async () => {
    expect(stepChanges(await fixture(), 'base')).toEqual([]);
  });

  it('[lw-chg-031-timeline-playback/AC-6] 3Q2026 lists its own deltas: patched element and relation, moved element', async () => {
    const changes = stepChanges(await fixture(), '2026-q3');
    expect(changes).toEqual([
      { kind: 'changed', id: 'a', name: 'Service A', object: 'element' },
      { kind: 'changed', id: 'r1', name: 'SQL', object: 'relation' },
      { kind: 'changed', id: 'b', name: 'DB B', object: 'element' },
    ]);
  });

  it('[lw-chg-031-timeline-playback/AC-6] 2027 lists the deprecated element with its composed name', async () => {
    const changes = stepChanges(await fixture(), '2027');
    expect(changes).toEqual([{ kind: 'deprecated', id: 'b', name: 'DB B', object: 'element' }]);
  });

  it('[lw-chg-031-timeline-playback/AC-6] add, patch, remove and deprecate map to added, changed, removed, deprecated', async () => {
    const project = parseArchProject(
      JSON.stringify({
        name: 't',
        elements: [
          { id: 'a', type: 'APPLICATION_SERVICE', name: 'A' },
          { id: 'b', type: 'SYSTEM_SOFTWARE', name: 'B' },
          { id: 'c', type: 'APPLICATION_COMPONENT', name: 'C' },
        ],
        relations: [{ id: 'r1', type: 'SERVING', source: 'a', target: 'b', label: 'serves' }],
        views: [
          {
            id: 'default',
            name: 'D',
            viewNodes: [
              { elementId: 'a', x: 0, y: 0 },
              { elementId: 'b', x: 100, y: 0 },
              { elementId: 'c', x: 200, y: 0 },
            ],
            viewEdges: [{ relationId: 'r1' }],
          },
        ],
        timeLayers: [
          {
            id: 'L1',
            label: 'L1',
            orderIndex: 1,
            elementDeltas: [
              { op: 'add', element: { id: 'd', type: 'APPLICATION_SERVICE', name: 'D new' } },
              { op: 'patch', id: 'a', patch: { name: 'A1' } },
              { op: 'remove', id: 'b' },
              { op: 'deprecate', id: 'c' },
            ],
            relationDeltas: [{ op: 'remove', id: 'r1' }],
          },
        ],
      }),
    );
    const changes = stepChanges(project, 'L1');
    expect(changes).toEqual([
      { kind: 'added', id: 'd', name: 'D new', object: 'element' },
      { kind: 'changed', id: 'a', name: 'A', object: 'element' },
      { kind: 'removed', id: 'b', name: 'B', object: 'element' },
      { kind: 'deprecated', id: 'c', name: 'C', object: 'element' },
      { kind: 'removed', id: 'r1', name: 'serves', object: 'relation' },
    ]);
  });

  it('[lw-chg-031-timeline-playback/AC-6] names resolve from the previous played step, skipping hidden layers', async () => {
    const project = await fixture();
    // 2026-q3 renames a; hide it, then the 2027 summary still sees baseline names.
    const hidden = withHidden(project, '2026-q3');
    const changes = stepChanges(hidden, '2027');
    expect(changes).toEqual([{ kind: 'deprecated', id: 'b', name: 'DB B', object: 'element' }]);
  });
});

describe('local purity', () => {
  it('[lw-chg-031-timeline-playback/AC-7] the playback module never references setActiveTimeLayerId or the Y.Doc', async () => {
    const src = await readFile(join(here, 'timeline-playback.ts'), 'utf8');
    const marker = 'setActive' + 'TimeLayerId';
    expect(src).not.toContain(marker);
    expect(src).not.toContain('arch-collab');
    expect(src).not.toContain('yjs');
    expect(src).not.toContain('.transact');
  });

  it('[lw-chg-031-timeline-playback/AC-7] the bar wiring only reads the shared doc: no active-layer setter, no transaction', async () => {
    const src = await readFile(join(here, 'timeline.ts'), 'utf8');
    const marker = 'setActive' + 'TimeLayerId';
    expect(src).not.toContain(marker);
    expect(src).not.toContain('.transact');
    expect(src).not.toContain('yWrite');
    expect(src).not.toContain('setMeta');
  });
});
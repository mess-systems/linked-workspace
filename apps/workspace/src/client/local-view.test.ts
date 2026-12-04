// SPDX-License-Identifier: AGPL-3.0-only
// Phase-1 item 1.2: activeViewId is local per client, never written to the
// shared Y.Doc meta. Two "clients" (two local states over one shared doc):
// switching the view on A changes neither B's view nor the shared document.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { parseArchProjectValue } from '@linked-workspace/arch-core';
import { ensureDocShape, metaMap, replaceProjectInYDoc } from '@linked-workspace/arch-collab';
import { createLocalViewState, reconcileLocalView, selectViewLocal } from './local-view.js';

function sharedDocWithViews(): Y.Doc {
  const ydoc = new Y.Doc();
  ensureDocShape(ydoc);
  replaceProjectInYDoc(
    ydoc,
    parseArchProjectValue({
      name: 'views',
      elements: [{ id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' }],
      relations: [],
      views: [
        { id: 'default', name: 'Default View', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] },
        { id: 'data-flow', name: 'Data Flow', viewNodes: [], viewEdges: [] },
      ],
    }),
  );
  return ydoc;
}

describe('local active view (phase-1 1.2)', () => {
  it('switching view on client A does not change client B and writes nothing to the shared doc', () => {
    const ydoc = sharedDocWithViews();
    const clientA = createLocalViewState('data-flow');
    const clientB = createLocalViewState('default');
    const known = ['default', 'data-flow'];

    const svBefore = Y.encodeStateVector(ydoc);
    const metaBefore = metaMap(ydoc).get('activeViewId');

    expect(selectViewLocal(clientA, 'default', known)).toBe(true);

    expect(clientA.activeViewId).toBe('default');
    expect(clientB.activeViewId).toBe('default'); // unchanged (was already default)
    // B on a different view stays put:
    const clientC = createLocalViewState('data-flow');
    selectViewLocal(clientA, 'data-flow', known);
    expect(clientC.activeViewId).toBe('data-flow');
    expect(clientB.activeViewId).toBe('default');
    // No write to the shared doc: same state vector, same meta.
    expect(Y.encodeStateVector(ydoc)).toEqual(svBefore);
    expect(metaMap(ydoc).get('activeViewId')).toBe(metaBefore);
  });

  it('unknown view id is rejected, state unchanged', () => {
    const state = createLocalViewState('default');
    expect(selectViewLocal(state, 'nope', ['default', 'data-flow'])).toBe(false);
    expect(state.activeViewId).toBe('default');
    expect(selectViewLocal(state, 'default', ['default'])).toBe(false);
  });

  it('reconcile falls back to the first known view when the active one disappears', () => {
    const state = createLocalViewState('data-flow');
    reconcileLocalView(state, ['default']);
    expect(state.activeViewId).toBe('default');
    reconcileLocalView(state, ['default', 'data-flow']);
    expect(state.activeViewId).toBe('default');
  });
});

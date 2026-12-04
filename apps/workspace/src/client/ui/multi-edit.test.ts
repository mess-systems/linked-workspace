// SPDX-License-Identifier: AGPL-3.0-only
// L-06 unit: applyPatchToSelection applies one patch to many targets in ONE
// Yjs transaction (one undo step), and mixedField detects mixed values.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { parseArchProjectValue } from '@linked-workspace/arch-core';
import {
  archProjectFromYDoc,
  ensureDocShape,
  replaceProjectInYDoc,
} from '@linked-workspace/arch-collab';
import { applyPatchToSelection, mixedField } from './multi-edit.js';

function seedDoc(): Y.Doc {
  const ydoc = new Y.Doc();
  ensureDocShape(ydoc);
  replaceProjectInYDoc(
    ydoc,
    parseArchProjectValue({
      name: 't',
      elements: [
        { id: 'a', type: 'APPLICATION_SERVICE', name: 'A' },
        { id: 'b', type: 'APPLICATION_SERVICE', name: 'B' },
        { id: 'c', type: 'SYSTEM_SOFTWARE', name: 'C' },
      ],
      relations: [],
      views: [
        {
          id: 'default',
          name: 'D',
          viewNodes: [
            { elementId: 'a', x: 0, y: 0 },
            { elementId: 'b', x: 100, y: 0 },
            { elementId: 'c', x: 200, y: 0 },
          ],
          viewEdges: [],
        },
      ],
    }),
  );
  return ydoc;
}

function fills(ydoc: Y.Doc): (string | undefined)[] {
  const view = archProjectFromYDoc(ydoc).views.find((v) => v.id === 'default')!;
  return ['a', 'b', 'c'].map((id) => view.viewNodes.find((n) => n.elementId === id)?.fill);
}

describe('L-06 applyPatchToSelection', () => {
  it('applies one patch to all targets in a single undo step', () => {
    const ydoc = seedDoc();
    const um = new Y.UndoManager(ydoc.getMap('views'), { captureTimeout: 0 });
    um.captureTimeout = 0;
    applyPatchToSelection(
      ydoc,
      'default',
      'base',
      [{ elementId: 'a' }, { elementId: 'b' }, { elementId: 'c' }],
      { fill: '#123456' },
    );
    expect(fills(ydoc)).toEqual(['#123456', '#123456', '#123456']);
    // Exactly one undo step reverts all three.
    um.undo();
    expect(fills(ydoc)).toEqual([undefined, undefined, undefined]);
  });

  it('empty target list is a no-op', () => {
    const ydoc = seedDoc();
    applyPatchToSelection(ydoc, 'default', 'base', [], { fill: '#000000' });
    expect(fills(ydoc)).toEqual([undefined, undefined, undefined]);
  });
});

describe('mixedField', () => {
  it('returns the shared value or undefined for mixed', () => {
    expect(mixedField(['#fff', '#fff'])).toBe('#fff');
    expect(mixedField(['#fff', '#000'])).toBeUndefined();
    expect(mixedField([undefined, undefined])).toBeUndefined();
  });
});

// SPDX-License-Identifier: AGPL-3.0-only
// LW-FR-COL-001 RED tests: parallel view creation must not lose nodes.
// Two clients create view "default" and add different nodes WITHOUT pre-sync;
// after exchanging updates both nodes must be present in both docs.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { parseArchProjectValue } from '@linked-workspace/arch-core';
import {
  ensureDocShape,
  replaceProjectInYDoc,
  archProjectFromYDoc,
  yWriteElement,
  yWriteViewNode,
} from './y-arch-sync.js';

describe('LW-FR-COL-001 parallel view creation', () => {
  it('two clients create view default concurrently, both nodes survive merge', () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    ensureDocShape(docA);
    ensureDocShape(docB);
    replaceProjectInYDoc(
      docA,
      parseArchProjectValue({
        name: 'par',
        elements: [],
        relations: [],
        views: [{ id: 'default', name: 'D', viewNodes: [], viewEdges: [] }],
      }),
    );
    // Parallel writes BEFORE any cross-doc sync of the view structure.
    yWriteElement(docA, { id: 'el-a', type: 'APPLICATION_COMPONENT', name: 'A' });
    yWriteViewNode(docA, { elementId: 'el-a', x: 10, y: 10 }, 'default');
    yWriteElement(docB, { id: 'el-b', type: 'SYSTEM_SOFTWARE', name: 'B' });
    yWriteViewNode(docB, { elementId: 'el-b', x: 200, y: 10 }, 'default');

    for (let i = 0; i < 3; i++) {
      Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB, Y.encodeStateVector(docA)));
      Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA, Y.encodeStateVector(docB)));
    }

    const outA = archProjectFromYDoc(docA);
    const outB = archProjectFromYDoc(docB);
    const defA = outA.views.find((v) => v.id === 'default');
    const defB = outB.views.find((v) => v.id === 'default');
    expect(defA, 'view default in A').toBeDefined();
    expect(defB, 'view default in B').toBeDefined();
    expect(defA!.viewNodes.map((n) => n.elementId).sort()).toEqual(['el-a', 'el-b']);
    expect(defB!.viewNodes.map((n) => n.elementId).sort()).toEqual(['el-a', 'el-b']);
  });

  it('second client joining a filled room does not change its data', () => {
    const docA = new Y.Doc();
    ensureDocShape(docA);
    replaceProjectInYDoc(
      docA,
      parseArchProjectValue({
        name: 'filled',
        elements: [
          { id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' },
          { id: 'b', type: 'DATA_OBJECT', name: 'B' },
        ],
        relations: [{ id: 'r1', type: 'ACCESS', source: 'a', target: 'b' }],
        views: [
          {
            id: 'default',
            name: 'D',
            viewNodes: [
              { elementId: 'a', x: 0, y: 0 },
              { elementId: 'b', x: 100, y: 0 },
            ],
            viewEdges: [{ relationId: 'r1' }],
          },
        ],
      }),
    );
    yWriteElement(docA, { id: 'c', type: 'NODE', name: 'C' });
    yWriteViewNode(docA, { elementId: 'c', x: 50, y: 50 }, 'default');

    const before = archProjectFromYDoc(docA);
    const svBefore = Y.encodeStateVector(docA);

    // Second client connects (empty doc) and receives state — must not write skeleton.
    const docB = new Y.Doc();
    ensureDocShape(docB);
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));
    // Simulate second client's ensureDocShape running AFTER sync (upgrade path).
    const outB = archProjectFromYDoc(docB);

    // Push any changes B might have introduced back to A.
    Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB, svBefore));

    const after = archProjectFromYDoc(docA);
    expect(after.elements.map((e) => e.id).sort()).toEqual(before.elements.map((e) => e.id).sort());
    const defAfter = after.views.find((v) => v.id === 'default')!;
    const defBefore = before.views.find((v) => v.id === 'default')!;
    expect(defAfter.viewNodes.map((n) => n.elementId).sort()).toEqual(
      defBefore.viewNodes.map((n) => n.elementId).sort(),
    );
    expect(defAfter.viewEdges.map((e) => e.relationId).sort()).toEqual(
      defBefore.viewEdges.map((e) => e.relationId).sort(),
    );
    expect(outB.views.find((v) => v.id === 'default')!.viewNodes.length).toBe(3);
  });
});

describe('pure Yjs wire-level race', () => {
  it('nested per-view Y.Map loses one side on parallel create (documents the old bug)', () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    const va = new Y.Map<unknown>();
    a.getMap('views').set('default', va);
    const vb = new Y.Map<unknown>();
    b.getMap('views').set('default', vb);
    va.set('node:el-a', 'A');
    vb.set('node:el-b', 'B');
    for (let i = 0; i < 3; i++) {
      Y.applyUpdate(a, Y.encodeStateAsUpdate(b, Y.encodeStateVector(a)));
      Y.applyUpdate(b, Y.encodeStateAsUpdate(a, Y.encodeStateVector(b)));
    }
    const merged = a.getMap('views').get('default') as Y.Map<unknown>;
    // One of the two maps wins the 'default' key (winner depends on clientID) —
    // the other side's nodes are gone.
    const keys = [...merged.keys()].sort();
    expect(keys).toHaveLength(1);
    expect(['node:el-a', 'node:el-b']).toContain(keys[0]);
  });

  it('flat view:<id>:node:<elId> keys in the views root survive the same parallel merge', () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    a.getMap('views').set('view:default:name', 'Default View');
    b.getMap('views').set('view:default:name', 'Default View');
    a.getMap('views').set('view:default:node:el-a', 'A');
    b.getMap('views').set('view:default:node:el-b', 'B');
    for (let i = 0; i < 3; i++) {
      Y.applyUpdate(a, Y.encodeStateAsUpdate(b, Y.encodeStateVector(a)));
      Y.applyUpdate(b, Y.encodeStateAsUpdate(a, Y.encodeStateVector(b)));
    }
    const expected = ['view:default:name', 'view:default:node:el-a', 'view:default:node:el-b'];
    expect([...a.getMap('views').keys()].sort()).toEqual(expected);
    expect([...b.getMap('views').keys()].sort()).toEqual(expected);
  });
});

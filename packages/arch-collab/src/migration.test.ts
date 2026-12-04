// SPDX-License-Identifier: AGPL-3.0-only
// Migration test for migrateViewWire: a legacy view map with nested
// viewNodes/viewEdges Y.Maps is rewritten to flat node:/edge: keys,
// legacy keys are removed, and a second call is a no-op.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  viewsRoot,
  VIEW_KEY_NODES,
  VIEW_KEY_EDGES,
  VIEW_KEY_NAME,
  migrateViewWire,
  isViewNodeKey,
  isViewEdgeKey,
  viewNodeKey,
  viewEdgeKey,
} from './y-arch-keys.js';
import { ensureDocShape, archProjectFromYDoc } from './y-arch-sync.js';

function buildLegacyDoc(): Y.Doc {
  const ydoc = new Y.Doc();
  ensureDocShape(ydoc);
  // elements so the project validates after migration
  const elRoot = ydoc.getMap('elements');
  for (const [id, name] of [['el-a', 'A'], ['el-b', 'B']] as const) {
    const e = new Y.Map<unknown>();
    e.set('type', 'APPLICATION_COMPONENT');
    e.set('name', name);
    elRoot.set(id, e);
  }
  const relRoot = ydoc.getMap('relations');
  const r = new Y.Map<unknown>();
  r.set('type', 'ACCESS');
  r.set('source', 'el-a');
  r.set('target', 'el-b');
  relRoot.set('r1', r);
  const root = viewsRoot(ydoc);
  // Legacy: view 'default' as nested Y.Map with viewNodes/viewEdges Y.Maps.
  const vm = new Y.Map<unknown>();
  root.set('default', vm);
  vm.set(VIEW_KEY_NAME, 'Default View');
  const nodes = new Y.Map<unknown>();
  vm.set(VIEW_KEY_NODES, nodes);
  const n1 = new Y.Map<unknown>();
  n1.set('elementId', 'el-a');
  n1.set('x', 10);
  n1.set('y', 20);
  nodes.set('el-a', n1);
  const n2 = new Y.Map<unknown>();
  n2.set('elementId', 'el-b');
  n2.set('x', 100);
  n2.set('y', 50);
  nodes.set('el-b', n2);
  const edges = new Y.Map<unknown>();
  vm.set(VIEW_KEY_EDGES, edges);
  const e1 = new Y.Map<unknown>();
  e1.set('relationId', 'r1');
  edges.set('r1', e1);
  return ydoc;
}

describe('migrateViewWire legacy → flat', () => {
  it('rewrites nested maps to flat keys, deletes legacy keys, no data loss', () => {
    const ydoc = buildLegacyDoc();
    const root = viewsRoot(ydoc);
    const vm = root.get('default') as Y.Map<unknown>;

    const migrated = migrateViewWire(vm);
    expect(migrated).toBe(true);

    // legacy keys gone
    expect(vm.get(VIEW_KEY_NODES)).toBeUndefined();
    expect(vm.get(VIEW_KEY_EDGES)).toBeUndefined();
    // flat keys present
    expect(isViewNodeKey(viewNodeKey('el-a'))).toBe(true);
    expect(vm.get(viewNodeKey('el-a'))).toBeDefined();
    expect(vm.get(viewNodeKey('el-b'))).toBeDefined();
    expect(vm.get(viewEdgeKey('r1'))).toBeDefined();

    // data intact via archProjectFromYDoc
    const project = archProjectFromYDoc(ydoc);
    const def = project.views.find((v) => v.id === 'default')!;
    expect(def.viewNodes.map((n) => n.elementId).sort()).toEqual(['el-a', 'el-b']);
    expect(def.viewNodes.find((n) => n.elementId === 'el-a')!.x).toBe(10);
    expect(def.viewEdges.map((e) => e.relationId)).toEqual(['r1']);
  });

  it('is idempotent: second call returns false and changes nothing', () => {
    const ydoc = buildLegacyDoc();
    const root = viewsRoot(ydoc);
    const vm = root.get('default') as Y.Map<unknown>;
    expect(migrateViewWire(vm)).toBe(true);
    const snapshot = JSON.stringify([...vm.keys()].sort());
    expect(migrateViewWire(vm)).toBe(false);
    expect(JSON.stringify([...vm.keys()].sort())).toBe(snapshot);
  });
});

// SPDX-License-Identifier: AGPL-3.0-only
import type { Doc as YDoc, Map as YMap } from 'yjs';

export const KEY_META = 'meta';
export const KEY_ELEMENTS = 'elements';
export const KEY_RELATIONS = 'relations';
export const KEY_VIEWS = 'views';
export const KEY_TIME_LAYERS = 'timeLayers';

export const VIEW_KEY_NAME = 'name';
/** Legacy nested-map keys — migrated to flat node:/edge: keys on view read. */
export const VIEW_KEY_NODES = 'viewNodes';
export const VIEW_KEY_EDGES = 'viewEdges';
export const VIEW_KEY_COMPOSITES = 'compositeSymbolsJson';
export const VIEW_KEY_EDGE_ROUTING = 'edgeRouting';
/** Presentation profile reference of the view (ADR-022 L2, lw-chg-032 P7.3). */
export const VIEW_KEY_PROFILE_ID = 'profileId';

/**
 * Flat in-view wire keys: viewNode / viewEdge live directly in the view map
 * under `node:<elementId>` / `edge:<relationId>`. Avoids Y.Map LWW data loss on
 * a nested 'viewNodes' map when two clients write the same view in parallel.
 */
export const VIEW_NODE_PREFIX = 'node:';
export const VIEW_EDGE_PREFIX = 'edge:';

export function viewNodeKey(elementId: string): string {
  return VIEW_NODE_PREFIX + elementId;
}
export function viewEdgeKey(relationId: string): string {
  return VIEW_EDGE_PREFIX + relationId;
}
export function isViewNodeKey(key: string): boolean {
  return key.startsWith(VIEW_NODE_PREFIX);
}
export function isViewEdgeKey(key: string): boolean {
  return key.startsWith(VIEW_EDGE_PREFIX);
}

/** Migrate legacy nested viewNodes/viewEdges maps inside a view map to flat keys. */
export function migrateViewWire(vm: {
  get: (key: string) => unknown;
  set: (key: string, val: unknown) => void;
  delete: (key: string) => void;
  forEach: (fn: (value: unknown, key: string) => void) => void;
}): boolean {
  let migrated = false;
  const nodes = vm.get(VIEW_KEY_NODES);
  if (isYMapLike(nodes)) {
    nodes.forEach((inner, id) => {
      // Yjs does not allow re-integrating the same Y.Map under a new key —
      // copy the fields into a fresh sibling map instead.
      const copy = createSiblingMap<unknown>(vm);
      if (isYMapLike(inner)) {
        inner.forEach((v, k) => copy.set(k, v));
      }
      vm.set(viewNodeKey(id), copy);
    });
    vm.delete(VIEW_KEY_NODES);
    migrated = true;
  }
  const edges = vm.get(VIEW_KEY_EDGES);
  if (isYMapLike(edges)) {
    edges.forEach((inner, id) => {
      const copy = createSiblingMap<unknown>(vm);
      if (isYMapLike(inner)) {
        inner.forEach((v, k) => copy.set(k, v));
      }
      vm.set(viewEdgeKey(id), copy);
    });
    vm.delete(VIEW_KEY_EDGES);
    migrated = true;
  }
  return migrated;
}

export function isYMapLike(
  value: unknown,
): value is {
  get: (key: string) => unknown;
  set: (key: string, val: unknown) => void;
  delete: (key: string) => void;
  forEach: (fn: (value: unknown, key: string) => void) => void;
  clear?: () => void;
} {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.get === 'function' &&
    typeof v.set === 'function' &&
    typeof v.delete === 'function' &&
    typeof v.forEach === 'function'
  );
}

export function createSiblingMap<T>(sampleMap: unknown): YMap<T> {
  const ctor = (sampleMap as { constructor: new () => unknown }).constructor;
  return new ctor() as YMap<T>;
}

export function metaMap(ydoc: YDoc): YMap<number | string> {
  return ydoc.getMap(KEY_META);
}

/** Transaction origin for meta-map housekeeping writes (never mark dirty). */
export const META_ORIGIN = 'lw:meta';

export function setMeta(ydoc: YDoc, key: string, value: number | string): void {
  ydoc.transact(() => {
    metaMap(ydoc).set(key, value);
  }, META_ORIGIN);
}

export function deleteMeta(ydoc: YDoc, key: string): void {
  ydoc.transact(() => {
    metaMap(ydoc).delete(key);
  }, META_ORIGIN);
}

export function elementsMap(ydoc: YDoc): YMap<YMap<unknown>> {
  return ydoc.getMap(KEY_ELEMENTS);
}

export function relationsMap(ydoc: YDoc): YMap<YMap<unknown>> {
  return ydoc.getMap(KEY_RELATIONS);
}

/** Views root holds flat `view:<viewId>:<field>` keys (values may be Y.Maps, strings, etc.). */
export function viewsRoot(ydoc: YDoc): YMap<unknown> {
  return ydoc.getMap(KEY_VIEWS);
}

export function timeLayersMap(ydoc: YDoc): YMap<YMap<unknown>> {
  return ydoc.getMap(KEY_TIME_LAYERS);
}

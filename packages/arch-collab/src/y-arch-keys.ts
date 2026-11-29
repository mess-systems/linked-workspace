// SPDX-License-Identifier: AGPL-3.0-only
import type { Doc as YDoc, Map as YMap } from 'yjs';

export const KEY_NODES = 'nodes';
export const KEY_EDGES = 'edges';
export const KEY_META = 'meta';
export const KEY_ELEMENTS = 'elements';
export const KEY_RELATIONS = 'relations';
export const KEY_VIEWS = 'views';
export const KEY_TIME_LAYERS = 'timeLayers';

export const VIEW_KEY_NAME = 'name';
export const VIEW_KEY_NODES = 'viewNodes';
export const VIEW_KEY_EDGES = 'viewEdges';
export const VIEW_KEY_COMPOSITES = 'compositeSymbolsJson';
export const VIEW_KEY_EDGE_ROUTING = 'edgeRouting';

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

export function nodesMap(ydoc: YDoc): YMap<YMap<unknown>> {
  return ydoc.getMap(KEY_NODES);
}

export function edgesMap(ydoc: YDoc): YMap<YMap<unknown>> {
  return ydoc.getMap(KEY_EDGES);
}

export function elementsMap(ydoc: YDoc): YMap<YMap<unknown>> {
  return ydoc.getMap(KEY_ELEMENTS);
}

export function relationsMap(ydoc: YDoc): YMap<YMap<unknown>> {
  return ydoc.getMap(KEY_RELATIONS);
}

export function viewsRoot(ydoc: YDoc): YMap<YMap<unknown>> {
  return ydoc.getMap(KEY_VIEWS);
}

export function timeLayersMap(ydoc: YDoc): YMap<YMap<unknown>> {
  return ydoc.getMap(KEY_TIME_LAYERS);
}

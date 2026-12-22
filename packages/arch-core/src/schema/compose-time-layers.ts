// SPDX-License-Identifier: AGPL-3.0-only
import type {
  ArchElement,
  ArchProject,
  ArchRelation,
  ArchTimeLayer,
  ArchView,
  ViewLayerPatch,
  ViewNode,
} from '../arch-project.js';
import { parseArchProjectValue } from '../arch-project.js';
import type { TimeLayerElementDelta, TimeLayerRelationDelta } from '../arch-project.js';

export type TimeLayerLineageKind = 'inherited' | 'added' | 'modified' | 'deprecated';

export type TimeLayerLineageEntry = {
  kind: TimeLayerLineageKind;
  /** Layer id that last changed this object; null when identical to base. */
  sourceLayerId: string | null;
};

export type ComposeTimeLayersOptions = {
  /** Layer ids whose deltas are skipped (e.g. hidden in the UI). */
  skipLayerIds?: ReadonlySet<string>;
};

function cloneProject(project: ArchProject): ArchProject {
  return parseArchProjectValue(JSON.parse(JSON.stringify(project)));
}

function mergeElement(base: ArchElement, patch: Partial<ArchElement>): ArchElement {
  const next: ArchElement = {
    ...base,
    ...patch,
    id: base.id,
  };
  if (patch.properties !== undefined || base.properties !== undefined) {
    next.properties = { ...(base.properties ?? {}), ...(patch.properties ?? {}) };
  }
  if (patch.tags !== undefined) next.tags = patch.tags;
  return next;
}

function mergeRelation(base: ArchRelation, patch: Partial<ArchRelation>): ArchRelation {
  const next: ArchRelation = {
    ...base,
    ...patch,
    id: base.id,
  };
  if (patch.properties !== undefined || base.properties !== undefined) {
    next.properties = { ...(base.properties ?? {}), ...(patch.properties ?? {}) };
  }
  return next;
}

function pruneRelationsForElements(
  relationMap: Map<string, ArchRelation>,
  relationLineage: Map<string, TimeLayerLineageEntry>,
  elementIds: Set<string>,
): void {
  for (const [id, r] of [...relationMap]) {
    if (!elementIds.has(r.source) || !elementIds.has(r.target)) {
      relationMap.delete(id);
      relationLineage.delete(id);
    }
  }
}

function applyViewPatchesToViews(views: ArchView[], patchRecord: Record<string, ViewLayerPatch>): ArchView[] {
  return views.map((v) => {
    const p = patchRecord[v.id];
    if (!p?.viewNodePatches?.length) return v;
    const byEl = new Map(v.viewNodes.map((vn) => [vn.elementId, { ...vn }]));
    for (const row of p.viewNodePatches) {
      const cur = byEl.get(row.elementId);
      const patch = row.patch;
      if (cur) {
        byEl.set(row.elementId, { ...cur, ...patch } as ViewNode);
      } else {
        const vn: ViewNode = {
          elementId: row.elementId,
          x: patch.x ?? 0,
          y: patch.y ?? 0,
        };
        if (patch.id !== undefined) vn.id = patch.id;
        if (patch.kind !== undefined) vn.kind = patch.kind;
        if (patch.width !== undefined) vn.width = patch.width;
        if (patch.height !== undefined) vn.height = patch.height;
        if (patch.fill !== undefined) vn.fill = patch.fill;
        if (patch.stroke !== undefined) vn.stroke = patch.stroke;
        if (patch.icon !== undefined) vn.icon = patch.icon;
        if (patch.sublabel !== undefined) vn.sublabel = patch.sublabel;
        if (patch.fontSize !== undefined) vn.fontSize = patch.fontSize;
        byEl.set(row.elementId, vn);
      }
    }
    return { ...v, viewNodes: [...byEl.values()] };
  });
}

export function sortTimeLayers(layers: ArchTimeLayer[]): ArchTimeLayer[] {
  return [...layers].sort((a, b) => {
    if (a.orderIndex !== b.orderIndex) return a.orderIndex - b.orderIndex;
    return a.id.localeCompare(b.id);
  });
}

/** Wire viewEdges for relations introduced only via time-layer `add` deltas (no viewEdge row yet). */
function syncViewEdgesForAddedRelations(
  views: ArchView[],
  relationMap: Map<string, ArchRelation>,
  relationLineage: Map<string, TimeLayerLineageEntry>,
): ArchView[] {
  return views.map((v) => {
    const vnEl = new Set(v.viewNodes.map((vn) => vn.elementId));
    const seen = new Set(v.viewEdges.map((ve) => ve.relationId));
    const next = [...v.viewEdges];
    for (const r of relationMap.values()) {
      if (seen.has(r.id)) continue;
      if (relationLineage.get(r.id)?.kind !== 'added') continue;
      if (vnEl.has(r.source) && vnEl.has(r.target)) {
        next.push({ relationId: r.id });
        seen.add(r.id);
      }
    }
    return { ...v, viewEdges: next };
  });
}

function applyElementDelta(
  elementMap: Map<string, ArchElement>,
  lineage: Map<string, TimeLayerLineageEntry>,
  delta: TimeLayerElementDelta,
  layerId: string,
): void {
  switch (delta.op) {
    case 'add': {
      const el = delta.element;
      elementMap.set(el.id, el);
      lineage.set(el.id, { kind: 'added', sourceLayerId: layerId });
      break;
    }
    case 'patch': {
      const cur = elementMap.get(delta.id);
      if (!cur) {
        throw new Error(`Time layer "${layerId}": patch references unknown element id: ${delta.id}`);
      }
      elementMap.set(delta.id, mergeElement(cur, delta.patch));
      lineage.set(delta.id, { kind: 'modified', sourceLayerId: layerId });
      break;
    }
    case 'remove': {
      elementMap.delete(delta.id);
      lineage.delete(delta.id);
      break;
    }
    case 'deprecate': {
      if (!elementMap.has(delta.id)) {
        throw new Error(`Time layer "${layerId}": deprecate references unknown element id: ${delta.id}`);
      }
      lineage.set(delta.id, { kind: 'deprecated', sourceLayerId: layerId });
      break;
    }
    default:
      break;
  }
}

function applyRelationDelta(
  relationMap: Map<string, ArchRelation>,
  lineage: Map<string, TimeLayerLineageEntry>,
  delta: TimeLayerRelationDelta,
  layerId: string,
): void {
  switch (delta.op) {
    case 'add': {
      const rel = delta.relation;
      relationMap.set(rel.id, rel);
      lineage.set(rel.id, { kind: 'added', sourceLayerId: layerId });
      break;
    }
    case 'patch': {
      const cur = relationMap.get(delta.id);
      if (!cur) {
        throw new Error(`Time layer "${layerId}": relation patch references unknown id: ${delta.id}`);
      }
      relationMap.set(delta.id, mergeRelation(cur, delta.patch));
      lineage.set(delta.id, { kind: 'modified', sourceLayerId: layerId });
      break;
    }
    case 'remove': {
      relationMap.delete(delta.id);
      lineage.delete(delta.id);
      break;
    }
    case 'deprecate': {
      if (!relationMap.has(delta.id)) {
        throw new Error(`Time layer "${layerId}": deprecate relation references unknown id: ${delta.id}`);
      }
      lineage.set(delta.id, { kind: 'deprecated', sourceLayerId: layerId });
      break;
    }
    default:
      break;
  }
}

/**
 * Composes base `ArchProject` with ordered time layers up to and including `activeLayerId`.
 * When `activeLayerId` is `'base'`, returns a clone of the project and full inherited lineage.
 */
export function composeTimeLayeredProject(
  project: ArchProject,
  activeLayerId: 'base' | string,
  options?: ComposeTimeLayersOptions,
): {
  merged: ArchProject;
  elementLineage: Map<string, TimeLayerLineageEntry>;
  relationLineage: Map<string, TimeLayerLineageEntry>;
} {
  const skip = options?.skipLayerIds ?? new Set<string>();

  if (activeLayerId !== 'base' && !(project.timeLayers ?? []).some((l) => l.id === activeLayerId)) {
    throw new Error(
      `Unknown time layer "${activeLayerId}". Known: base, ${(project.timeLayers ?? []).map((l) => l.id).join(', ')}`,
    );
  }

  const merged = cloneProject(project);
  const elementLineage = new Map<string, TimeLayerLineageEntry>();
  const relationLineage = new Map<string, TimeLayerLineageEntry>();

  const elementMap = new Map<string, ArchElement>(merged.elements.map((e) => [e.id, e]));
  const relationMap = new Map<string, ArchRelation>(merged.relations.map((r) => [r.id, r]));

  for (const id of elementMap.keys()) {
    elementLineage.set(id, { kind: 'inherited', sourceLayerId: null });
  }
  for (const id of relationMap.keys()) {
    relationLineage.set(id, { kind: 'inherited', sourceLayerId: null });
  }

  if (activeLayerId === 'base') {
    merged.elements = [...elementMap.values()];
    merged.relations = [...relationMap.values()];
    return { merged, elementLineage, relationLineage };
  }

  const sorted = sortTimeLayers(project.timeLayers ?? []);
  const activeIdx = sorted.findIndex((l) => l.id === activeLayerId);
  const stack = sorted
    .slice(0, activeIdx + 1)
    .filter((l) => !skip.has(l.id) && l.visible !== false);

  let views: ArchView[] = merged.views.map((v) => ({
    ...v,
    viewNodes: v.viewNodes.map((vn) => ({ ...vn })),
    viewEdges: v.viewEdges.map((ve) => ({ ...ve })),
  }));

  for (const layer of stack) {
    for (const d of layer.elementDeltas) {
      applyElementDelta(elementMap, elementLineage, d, layer.id);
    }
    const elementIds = new Set(elementMap.keys());
    pruneRelationsForElements(relationMap, relationLineage, elementIds);

    for (const d of layer.relationDeltas) {
      applyRelationDelta(relationMap, relationLineage, d, layer.id);
    }
    pruneRelationsForElements(relationMap, relationLineage, new Set(elementMap.keys()));

    if (layer.viewPatches && Object.keys(layer.viewPatches).length > 0) {
      views = applyViewPatchesToViews(views, layer.viewPatches);
      for (const p of Object.values(layer.viewPatches)) {
        for (const vn of p.viewNodePatches ?? []) {
          const prev = elementLineage.get(vn.elementId);
          if (!prev) continue;
          if (prev.kind === 'deprecated' || prev.kind === 'added') continue;
          elementLineage.set(vn.elementId, { kind: 'modified', sourceLayerId: layer.id });
        }
      }
    }
  }

  merged.elements = [...elementMap.values()];
  merged.relations = [...relationMap.values()];
  merged.views = syncViewEdgesForAddedRelations(views, relationMap, relationLineage);

  return { merged, elementLineage, relationLineage };
}

// SPDX-License-Identifier: AGPL-3.0-only
import type { ArchElement, ArchProject } from './schema/arch-project.js';
import { composeTimeLayeredProject } from './schema/compose-time-layers.js';

function elementSnapshot(el: ArchElement): string {
  return JSON.stringify({
    type: el.type,
    name: el.name,
    description: el.description,
    tags: el.tags,
    properties: el.properties,
  });
}

/**
 * Human-readable lines comparing composed semantic elements for the active
 * slice vs base or vs the previous ordered time layer.
 */
export function summarizeTimeLayerCompare(
  project: ArchProject,
  activeLayerId: string,
  mode: 'base' | 'previous',
): string[] {
  const sorted = [...(project.timeLayers ?? [])].sort(
    (a, b) => a.orderIndex - b.orderIndex || a.id.localeCompare(b.id),
  );
  const idx = sorted.findIndex((l) => l.id === activeLayerId);
  if (idx < 0) return [`Unknown time layer: ${activeLayerId}`];
  const refId =
    mode === 'base' ? 'base' : idx > 0 ? sorted[idx - 1]!.id : 'base';
  const a = composeTimeLayeredProject(project, activeLayerId);
  const b = composeTimeLayeredProject(project, refId);
  const mapA = new Map(a.merged.elements.map((e) => [e.id, e]));
  const mapB = new Map(b.merged.elements.map((e) => [e.id, e]));
  const lines: string[] = [];
  const label = refId === 'base' ? 'base' : refId;
  lines.push(`Compare: ${activeLayerId} vs ${label}`);
  for (const [id, ea] of mapA) {
    const eb = mapB.get(id);
    if (!eb) lines.push(`+ ${id} (${ea.name}) — added in ${activeLayerId}`);
    else if (elementSnapshot(ea) !== elementSnapshot(eb)) {
      lines.push(
        ea.name === eb.name
          ? `~ ${id} (${ea.name}) — metadata changed`
          : `~ ${id}: ${eb.name} → ${ea.name}`,
      );
    }
  }
  for (const id of mapB.keys()) {
    if (!mapA.has(id)) lines.push(`− ${id} — removed in ${activeLayerId}`);
  }
  return lines;
}

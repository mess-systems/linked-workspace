// SPDX-License-Identifier: AGPL-3.0-only
import { readFile, writeFile } from 'node:fs/promises';
import { parseArchProjectValue, type ArchElement, type ArchProject } from '../packages/arch-core/src/index.js';

// Offline conversion only. The application never imports the old vocabulary.
function convert(element: Partial<ArchElement>) {
  const type = element.type;
  if (!type) return;
  const generic = /^(?:BUSINESS|APPLICATION|TECHNOLOGY)_(ROLE|COLLABORATION|PROCESS|FUNCTION|INTERACTION|EVENT|SERVICE)$/.exec(type);
  if (generic) element.type = generic[1] === 'INTERACTION' ? 'PROCESS' : generic[1];
  if (type === 'IMPLEMENTATION_EVENT') element.type = 'EVENT';
  if (type === 'CONTRACT') element.type = 'BUSINESS_OBJECT';
  if (type === 'GAP') element.type = 'ASSESSMENT';
  if (type === 'CONSTRAINT') {
    element.type = 'REQUIREMENT';
    element.properties = { ...element.properties, requirementKind: 'constraint' };
  }
  if (type === 'REPRESENTATION') {
    const kind = element.properties?.representationType;
    element.type = kind === 'DATA_OBJECT' || kind === 'MATERIAL' ? kind : 'ARTIFACT';
  }
}

export function migrate(input: ArchProject): ArchProject {
  const model = structuredClone(input);
  model.elements.forEach(convert);
  for (const layer of model.timeLayers ?? []) {
    for (const delta of layer.elementDeltas ?? []) {
      if (delta.op === 'add') convert(delta.element);
      if (delta.op === 'patch') convert(delta.patch);
    }
  }
  const groups = new Map<string, ArchElement>();
  for (const view of model.views) {
    const frames = view.compositeSymbols?.filter(c => c.layoutMode === 'frame') ?? [];
    if (!frames.length) continue;
    for (const frame of frames) {
      const { id, domainLabel, documentation, memberElementIds, memberCompositeIds, x, y,
        width, height, stroke, fill, icon, kind } = frame;
      if (frame.timeLayerScopeId) throw new Error('Resolve time-scoped membership before migration: ' + id);
      let group = groups.get(id);
      if (!group) {
        group = { id, name: domainLabel, type: 'GROUPING', documentation };
        groups.set(id, group);
        model.elements.push(group);
      }
      group.memberIds = [...new Set([...(group.memberIds ?? []), ...memberElementIds, ...(memberCompositeIds ?? [])])];
      view.viewNodes.push({ elementId: id, x, y, width, height, stroke, fill, icon, kind });
    }
    view.compositeSymbols = view.compositeSymbols!.filter(c => c.layoutMode !== 'frame');
    if (!view.compositeSymbols.length) delete view.compositeSymbols;
  }
  parseArchProjectValue(model);
  return model;
}

if (import.meta.main) {
  for (const path of process.argv.slice(2)) {
    const original = JSON.parse(await readFile(path, 'utf8'));
    const result = migrate(original);
    if (JSON.stringify(original) !== JSON.stringify(result)) {
      await writeFile(path, JSON.stringify(result, null, 2) + '\n');
    }
  }
}

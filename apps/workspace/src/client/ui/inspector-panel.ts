// SPDX-License-Identifier: AGPL-3.0-only
/**
 * L-06: Inspector dock tab — shows the shared field set for the current
 * selection. All edits go through collab.applySelectionPatch (one Yjs
 * transaction for the whole selection). Mixed values are shown as "mixed"
 * and the field is left untouched until the user changes it.
 */
import type { ArchElementType, RenderNode } from '@linked-workspace/arch-core';
import { tr } from '../i18n.js';
import { aspectLabel, typeLabel } from '../type-labels.js';
import {
  ARCH_ELEMENT_SEMANTICS,
  NODE_KINDS,
  type NodeKind,
} from '@linked-workspace/arch-core';
import { ARCHIMATE_NEW_TYPES, ASPECT_LABELS, ASPECT_ORDER } from '../aspects.js';
import { parseSyntheticCompositeDiagramId } from '@linked-workspace/arch-render';
import type { CollabContext } from '../context.js';
import { mixedField } from './multi-edit.js';

export function installInspectorPanel(collab: CollabContext): void {
  const typeSel = document.getElementById('insp-type') as HTMLSelectElement | null;
  if (typeSel && typeSel.childElementCount === 0) {
    for (const aspect of ASPECT_ORDER) {
      const types = ARCHIMATE_NEW_TYPES.filter((t) => ARCH_ELEMENT_SEMANTICS[t].aspect === aspect);
      if (types.length === 0) continue;
      const grp = document.createElement('optgroup');
      grp.label = aspectLabel(aspect);
      for (const t of types) {
        const opt = document.createElement('option');
        opt.value = t;
        opt.textContent = typeLabel(t);
        grp.appendChild(opt);
      }
      typeSel.appendChild(grp);
    }
  }
  // lw-chg-001-inspector (AC-3, AC-5): the type select offers only catalog
  // types (options are built from ARCH_ELEMENT_SEMANTICS above); a value not
  // lw-chg-001-inspector (AC-1, AC-2): title edits the element name through
  // the semantic write path, or the relation label when an edge is selected.
  const titleEl = document.getElementById('insp-title') as HTMLInputElement | null;
  titleEl?.addEventListener('change', () => {
    const v = titleEl.value.trim();
    if (v.length === 0) return;
    const { ui } = collab;
    const edgeIds = [...ui.selected].filter((id) => ui.spec.edges.some((e) => e.id === id));
    if (edgeIds.length > 0 && edgeIds.length === ui.selected.size) {
      collab.applySelectionRelationPatch({ label: v });
    } else {
      collab.applySelectionElementPatch({ name: v });
    }
  });
  // lw-chg-001-inspector (AC-4): description edits the element description.
  const descEl = document.getElementById('insp-desc') as HTMLTextAreaElement | null;
  descEl?.addEventListener('change', () => {
    collab.applySelectionElementPatch({ description: descEl.value });
  });
  // lw-chg-001-inspector (AC-4): documentation, labels (tags) and properties.
  const docEl = document.getElementById('insp-doc') as HTMLTextAreaElement | null;
  docEl?.addEventListener('change', () => {
    collab.applySelectionElementPatch({ documentation: docEl.value });
  });
  const tagsEl = document.getElementById('insp-tags') as HTMLInputElement | null;
  tagsEl?.addEventListener('change', () => {
    const tags = tagsEl.value.split(',').map((t) => t.trim()).filter((t) => t.length > 0);
    collab.applySelectionElementPatch({ tags });
  });
  const propsEl = document.getElementById('insp-props') as HTMLTextAreaElement | null;
  propsEl?.addEventListener('change', () => {
    const props: Record<string, string> = {};
    for (const line of propsEl.value.split('\n')) {
      const eq = line.indexOf('=');
      if (eq > 0) props[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
    }
    collab.applySelectionElementPatch({ properties: props });
  });

  const kindSel = document.getElementById('insp-kind') as HTMLSelectElement | null;
  kindSel?.addEventListener('change', () => {
    const v = kindSel.value;
    if (v && (NODE_KINDS as readonly string[]).includes(v)) {
      collab.applySelectionPatch({ kind: v as NodeKind });
    }
  });
  document.getElementById('insp-font')?.addEventListener('change', (ev) => {
    const raw = (ev.target as HTMLSelectElement).value;
    const fontSize = raw === '' ? 13 : Number(raw);
    if (Number.isFinite(fontSize) && fontSize > 0) collab.applySelectionPatch({ fontSize });
  });
  typeSel?.addEventListener('change', () => {
    const v = typeSel.value as ArchElementType | '';
    if (v) collab.applySelectionTypeForSelection?.(v);
  });
  document.getElementById('insp-fill')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    collab.openColorPalette('fill', ev.currentTarget as HTMLElement);
  });
  document.getElementById('insp-stroke')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    collab.openColorPalette('stroke', ev.currentTarget as HTMLElement);
  });
}

/** Re-render the inspector fields from the current selection (call each frame is fine; guarded). */
let lastKey = '';
export function renderInspectorPanel(collab: CollabContext): void {
  const { ui } = collab;
  const empty = document.getElementById('inspector-empty');
  const fields = document.getElementById('inspector-fields');
  const mixedEl = document.getElementById('inspector-mixed');
  if (!empty || !fields) return;
  const nodes: RenderNode[] = [...ui.selected]
    .map((id) => ui.spec.nodes.find((n) => n.id === id))
    .filter((n): n is RenderNode => !!n);
  const edges = [...ui.selected]
    .map((id) => ui.spec.edges.find((e) => e.id === id))
    .filter((e): e is NonNullable<typeof e> => !!e);
  // lw-chg-001 AC-2: when an edge is selected, show the inspector fields too.
  if (nodes.length === 0 && edges.length === 0) {
    empty.hidden = false;
    fields.hidden = true;
    lastKey = '';
    return;
  }
  empty.hidden = true;
  fields.hidden = false;

  const semantic = nodes.filter((n) => !parseSyntheticCompositeDiagramId(n.id));
  const typeSel = document.getElementById('insp-type') as HTMLSelectElement | null;
  const kindSel = document.getElementById('insp-kind') as HTMLSelectElement | null;
  const fontSel = document.getElementById('insp-font') as HTMLSelectElement | null;
  const fillBtn = document.getElementById('insp-fill') as HTMLButtonElement | null;
  const strokeBtn = document.getElementById('insp-stroke') as HTMLButtonElement | null;
  const singleBox = document.getElementById('inspector-single');
  const titleEl = document.getElementById('insp-title') as HTMLInputElement | null;
  const descEl = document.getElementById('insp-desc') as HTMLTextAreaElement | null;
  const docEl2 = document.getElementById('insp-doc') as HTMLTextAreaElement | null;
  const tagsEl2 = document.getElementById('insp-tags') as HTMLInputElement | null;
  const propsEl2 = document.getElementById('insp-props') as HTMLTextAreaElement | null;

  const types = mixedField(semantic.map((n) => n.type));
  const kinds = mixedField(semantic.map((n) => n.kind));
  const fills = mixedField(semantic.map((n) => n.bodyFill));
  const strokes = mixedField(semantic.map((n) => n.strokeColor));
  const fonts = mixedField(semantic.map((n) => (n.fontSize ? String(n.fontSize) : '')));
  const anyMixed =
    (semantic.length > 0 && types === undefined && semantic.some((n) => n.type)) ||
    kinds === undefined && semantic.some((n) => n.kind) ||
    fills === undefined && semantic.some((n) => n.bodyFill) ||
    strokes === undefined && semantic.some((n) => n.strokeColor) ||
    fonts === undefined && semantic.some((n) => n.fontSize);
  if (mixedEl) mixedEl.hidden = !anyMixed;

  const key = `${nodes.length}:${types ?? 'mix'}:${kinds ?? 'mix'}:${fills ?? 'mix'}:${strokes ?? 'mix'}:${fonts ?? 'mix'}:${nodes[0]?.id ?? ''}`;
  if (key === lastKey) return;
  lastKey = key;

  if (typeSel) {
    typeSel.disabled = semantic.length === 0;
    if (types !== undefined && semantic.length > 0) typeSel.value = types;
    else typeSel.value = '';
  }
  if (kindSel) {
    kindSel.disabled = semantic.length === 0;
    kindSel.value = kinds && (NODE_KINDS as readonly string[]).includes(kinds) ? kinds : '';
  }
  if (fontSel) {
    fontSel.disabled = semantic.length === 0;
    fontSel.value = fonts ?? '';
  }
  if (fillBtn) fillBtn.textContent = fills ? `● ${fills}` : '●';
  if (strokeBtn) strokeBtn.textContent = strokes ? `○ ${strokes}` : '○';

  if (singleBox && titleEl && descEl) {
    const single = nodes.length === 1 ? nodes[0]! : null;
    const singleEdge = nodes.length === 0 && edges.length === 1 ? edges[0]! : null;
    singleBox.hidden = !single && !singleEdge;
    if (single) {
      titleEl.value = single.title;
      descEl.value = single.subtitle;
      // lw-chg-001 AC-4: documentation, tags and properties from the render node.
      const el = (single as unknown as { description?: string; documentation?: string; tags?: string[]; properties?: Record<string, string> });
      if (docEl2) docEl2.value = el.documentation ?? '';
      if (tagsEl2) tagsEl2.value = (el.tags ?? []).join(', ');
      if (propsEl2) propsEl2.value = Object.entries(el.properties ?? {}).map(([k, v]) => `${k}=${v}`).join('\n');
    } else if (singleEdge) {
      // lw-chg-001 AC-2: relation label shown in the title field.
      titleEl.value = singleEdge.label ?? '';
      descEl.value = '';
      if (docEl2) docEl2.value = '';
      if (tagsEl2) tagsEl2.value = '';
      if (propsEl2) propsEl2.value = Object.entries(singleEdge.properties ?? {}).map(([k, v]) => `${k}=${v}`).join('\n');
    }
  }
  // lw-chg-001 AC-6: show how many objects are selected when more than one.
  const totalSelected = nodes.length + edges.length;
  const emptyEl = document.getElementById('inspector-empty');
  const fieldsEl = document.getElementById('inspector-fields');
  if (emptyEl && fieldsEl) {
    if (totalSelected === 0) {
      emptyEl.hidden = false;
      emptyEl.textContent = tr('inspector.empty');
      fieldsEl.hidden = true;
    } else if (totalSelected > 1) {
      emptyEl.hidden = false;
      emptyEl.textContent = tr('inspector.selectedCount', { count: totalSelected });
      fieldsEl.hidden = false;
    } else {
      emptyEl.hidden = true;
      fieldsEl.hidden = false;
    }
  }
}

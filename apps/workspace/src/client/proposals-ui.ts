// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Proposal review panel (LW-UI-022, lw-chg-004-mcp-canvas-snapshot-act,
 * LW-FR-REV-005/006): lists MCP proposals for the open model and lets a human
 * accept all or reject. Author, client, reason, evidence and confidence are
 * rendered as plain text only. lw-chg-009-proposal-partial-accept
 * (LW-FR-REV-007, AC-1) adds per-operation checkboxes in the left inset of the
 * operation list and an Accept selected action: an operation that refers to
 * the tempId of an unselected operation cannot be selected, and accepting
 * applies only the selected operations. Backend: GET /api/models/:id/proposals,
 * POST /api/models/:id/proposals/:pid/accept|reject (accept may carry
 * { operations: number[] } for a partial accept).
 */
import { tr } from './i18n.js';
import { toastApi } from './ui/toast.js';
import type { ArchProject } from '@linked-workspace/arch-core';

/** lw-chg-033 P1/B4: structured diff item from the preview endpoint. */
type StructuredDiffItem = { id: string; name: string; type: string };
type StructuredDiff = {
  added: { elements: StructuredDiffItem[]; relations: StructuredDiffItem[]; views: StructuredDiffItem[] };
  changed: { elements: StructuredDiffItem[]; relations: StructuredDiffItem[]; views: StructuredDiffItem[] };
  removed: { elements: StructuredDiffItem[]; relations: StructuredDiffItem[]; views: StructuredDiffItem[] };
};

export type ProposalView = {
  id: string;
  modelId: string;
  baseRevision?: string;
  /** lw-chg-014: 'operations' (absent), 'model_create' or 'import'. */
  kind?: 'operations' | 'model_create' | 'import';
  operations: {
    op: string;
    tempId?: string;
    type?: string;
    name?: string;
    ref?: string;
    source?: string;
    target?: string;
    anchor?: string;
    container?: string;
    refs?: string[];
    x?: number;
    y?: number;
    confidence?: number;
    evidence?: { kind: string; ref: string; observedAt?: string; note?: string }[];
  }[];
  /** lw-chg-014: whole-document proposals carry a diff summary and model_create a name. */
  diffSummary?: {
    added: { elements: number; relations: number; views: number };
    changed: { elements: number; relations: number; views: number };
    removed: { elements: number; relations: number; views: number };
  };
  name?: string;
  templateId?: string;
  provenance: {
    principal: { kind: string; id: string };
    client: { name: string; version: string } | null;
    transport: string;
    createdAt: string;
    source: { kind: string };
    reason: string;
  };
  status: string;
  stale?: boolean;
  results?: { ok: boolean; id?: string; error?: string }[];
};

/** lw-chg-014 LW-UI-024: list title for a whole-document proposal. */
function proposalTitle(p: ProposalView): string {
  if (p.kind === 'model_create') return tr('proposals.kind.modelCreate').replace('{name}', p.name ?? '');
  if (p.kind === 'import') return tr('proposals.kind.import');
  return p.provenance.reason || p.id;
}

/** lw-chg-014 LW-UI-024: meta line under the list title ("agent · pending · import · base r42"). */
function proposalSub(p: ProposalView): string {
  const staleMark = p.stale ? ` · ${tr('proposals.staleMark')}` : '';
  if (p.kind === 'model_create') {
    return `${p.provenance.principal.kind} · ${p.status} · ${tr('proposals.kindTag.newModel')}${staleMark}`;
  }
  if (p.kind === 'import') {
    const base = p.baseRevision ? ` · base ${p.baseRevision.replace(/^sha256:/, '').slice(0, 4)}` : '';
    return `${p.provenance.principal.kind} · ${p.status} · ${tr('proposals.kindTag.import')}${base}${staleMark}`;
  }
  return `${p.provenance.principal.kind} · ${p.status} · ${p.operations.length} ${tr('proposals.operationsCount')}${staleMark}`;
}

function $(id: string): HTMLElement | null {
  return document.getElementById(id);
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { message?: string };
      if (body.message) message = body.message;
    } catch {
      /* keep status message */
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, testid?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (testid) e.dataset.testid = testid;
  return e;
}

/** Plain-text row: label + value (never innerHTML for caller-supplied text). */
function metaRow(labelKey: string, value: string, testid?: string): HTMLElement {
  const row = el('div', 'proposal-meta-row', testid);
  const label = el('p', 'proposal-meta-label');
  label.textContent = tr(labelKey);
  const val = el('p', 'proposal-meta-value');
  val.textContent = value;
  row.append(label, val);
  return row;
}

/** Fields of an operation that may point at the tempId of another operation. */
function referencedTempIds(op: ProposalView['operations'][number]): string[] {
  const out: string[] = [];
  for (const v of [op.ref, op.source, op.target, op.anchor, op.container]) {
    if (typeof v === 'string') out.push(v);
  }
  if (Array.isArray(op.refs)) out.push(...op.refs.filter((r): r is string => typeof r === 'string'));
  return out;
}

/**
 * AC-1 (lw-chg-009): deps[i] is the set of operation indexes whose tempId
 * operation i refers to. An operation whose dependency is unselected cannot
 * be selected.
 */
function operationDependencies(p: ProposalView): Set<number>[] {
  const creatorOfTempId = new Map<string, number>();
  p.operations.forEach((op, i) => {
    if (op.tempId) creatorOfTempId.set(op.tempId, i);
  });
  return p.operations.map((op) => {
    const deps = new Set<number>();
    for (const ref of referencedTempIds(op)) {
      const creator = creatorOfTempId.get(ref);
      if (creator !== undefined) deps.add(creator);
    }
    return deps;
  });
}

/** Unselect `removed` and every operation that transitively depends on it. */
function cascadeUnselect(deps: Set<number>[], selected: Set<number>, removed: number): void {
  const toRemove = new Set([removed]);
  let changed = true;
  while (changed) {
    changed = false;
    deps.forEach((d, i) => {
      if (toRemove.has(i)) return;
      for (const j of d) {
        if (toRemove.has(j)) {
          toRemove.add(i);
          changed = true;
          break;
        }
      }
    });
  }
  for (const i of toRemove) selected.delete(i);
}

/** One operation row: selection checkbox in the left inset, badge, text. */
function operationRow(
  op: ProposalView['operations'][number],
  index: number,
  selected: Set<number>,
  deps: Set<number>[],
  onChange: () => void,
): HTMLElement {
  const row = el('div', 'proposal-op-row', `proposal-op-${index}`);
  const blocked = [...deps[index]!].some((j) => !selected.has(j));
  const check = el('input', 'proposal-op-check', `proposal-op-check-${index}`) as HTMLInputElement;
  check.type = 'checkbox';
  check.checked = selected.has(index);
  check.disabled = blocked;
  if (blocked) check.title = tr('proposals.dependentReason');
  check.setAttribute('aria-label', `${tr('proposals.operations')} ${index + 1}`);
  check.addEventListener('change', () => {
    if (check.checked) {
      selected.add(index);
    } else {
      cascadeUnselect(deps, selected, index);
    }
    onChange();
  });
  const badge = el('span', `proposal-op-badge proposal-op-${op.op}`);
  badge.textContent = tr(`proposals.op.${op.op}`);
  const text = el('p', 'proposal-op-text');
  text.textContent = describeOperation(op);
  row.append(check, badge, text);
  return row;
}

function describeOperation(op: ProposalView['operations'][number]): string {
  switch (op.op) {
    case 'add_element':
      return `${op.name ?? ''} (${op.type ?? ''})`;
    case 'add_relation':
      return `${op.source ?? ''} to ${op.target ?? ''} (${op.type ?? ''})`;
    case 'update_element':
      return `${op.ref ?? ''}: ${tr('proposals.op.update_element')}`;
    case 'remove':
      return op.ref ?? '';
    case 'place':
      return `${op.ref ?? ''} @ ${op.x ?? 0},${op.y ?? 0}`;
    default:
      return op.op;
  }
}

/** Background refresh period for the open-proposal count. */
const POLL_MS = 15_000;

export function installProposalsPanel(getModelId: () => string): void {
  const listEl = $('proposals-list');
  const emptyEl = $('proposals-empty');
  const detailEl = $('proposal-detail');
  if (!listEl || !emptyEl || !detailEl) return;
  const list = listEl as HTMLElement;
  const empty = emptyEl as HTMLElement;
  const detail = detailEl as HTMLElement;

  let selectedId: string | null = null;
  let proposals: ProposalView[] = [];
  let canEdit = true;
  // lw-chg-009 AC-1: per-proposal operation selection for partial accept.
  let selectedForId: string | null = null;
  let selectedOps = new Set<number>();
  // lw-chg-033 P1/B1: proposal preview state.
  let previewProject: ArchProject | null = null;
  let previewViewIds: string[] = [];
  let previewActiveViewId: string | null = null;
  // lw-chg-033 P1/B4: structured diff from the preview endpoint.
  let previewDiff: StructuredDiff | null = null;

  let signature = '';

  /** lw-chg-033 P1/B1: fetch the resolved proposal project and activate the preview override. */
  async function activatePreview(p: ProposalView): Promise<void> {
    const modelId = p.modelId ?? getModelId();
    if (!modelId) return;
    try {
      const data = await fetchJson<{ project: ArchProject; viewIds: string[]; diff: StructuredDiff }>(
        `/api/models/${encodeURIComponent(modelId)}/proposals/${encodeURIComponent(p.id)}/preview`,
      );
      previewProject = data.project;
      previewViewIds = data.viewIds;
      previewActiveViewId = data.viewIds[0] ?? null;
      previewDiff = data.diff ?? null;
      window.dispatchEvent(
        new CustomEvent('lw:proposal-preview-enter', {
          detail: { proposalId: p.id, project: data.project, viewIds: data.viewIds },
        }),
      );
      // lw-chg-033 P1/B1: update the preview UI in place instead of calling
      // renderDetail() — a full re-render replaces DOM elements mid-interaction
      // (e2e tests hold element references across the async fetch).
      updatePreviewUI();
    } catch {
      toastApi.error(tr('proposals.previewError'));
    }
  }

  /** lw-chg-033 P1/B1: insert or update the preview bar + diff section without a full re-render. */
  function updatePreviewUI(): void {
    const detailEl = $('proposal-detail');
    if (!detailEl) return;
    // Remove any existing preview UI.
    detailEl.querySelector('.proposal-preview-bar')?.remove();
    detailEl.querySelector('.proposal-diff-section')?.remove();
    if (!previewProject || previewViewIds.length === 0) return;

    const banner = detailEl.querySelector('.proposal-banner');
    const prov = detailEl.querySelector('.proposal-provenance');
    const anchor = prov ?? banner;
    if (!anchor) return;

    // Preview bar.
    const previewBar = el('div', 'proposal-preview-bar', 'proposal-preview-bar');
    const badge = el('span', 'proposal-preview-badge', 'proposal-preview-badge');
    badge.textContent = tr('proposals.previewBadge');
    previewBar.appendChild(badge);
    if (previewViewIds.length > 1) {
      const switcher = el('select', 'proposal-preview-view-switcher', 'proposal-preview-view-switcher') as HTMLSelectElement;
      switcher.setAttribute('aria-label', tr('proposals.previewViewSwitcher'));
      for (const vid of previewViewIds) {
        const opt = document.createElement('option');
        opt.value = vid;
        opt.textContent = vid;
        if (vid === previewActiveViewId) opt.selected = true;
        switcher.appendChild(opt);
      }
      switcher.addEventListener('change', () => {
        previewActiveViewId = switcher.value;
        window.dispatchEvent(new CustomEvent('lw:proposal-preview-set-view', { detail: { viewId: switcher.value } }));
      });
      previewBar.appendChild(switcher);
    }
    anchor.before(previewBar);

    // Structured diff section.
    if (previewDiff) {
      const diffSection = el('div', 'proposal-diff-section', 'proposal-diff-section');
      const diffLabel = el('p', 'proposal-ops-label');
      diffLabel.textContent = tr('proposals.diffTitle');
      diffSection.appendChild(diffLabel);
      const buckets: [string, string, StructuredDiff[keyof StructuredDiff]][] = [
        ['added', 'proposals.diff.added', previewDiff.added],
        ['changed', 'proposals.diff.changed', previewDiff.changed],
        ['removed', 'proposals.diff.removed', previewDiff.removed],
      ];
      for (const [bucket, labelKey, items] of buckets) {
        const allItems = [...items.elements, ...items.relations, ...items.views];
        if (allItems.length === 0) continue;
        for (const item of allItems) {
          const row = el('div', 'proposal-op-row', `proposal-diff-${bucket}-${item.id}`);
          const badgeEl = el('span', `proposal-op-badge proposal-op-${bucket === 'added' ? 'add_element' : bucket === 'changed' ? 'update_element' : 'remove'}`);
          badgeEl.textContent = tr(labelKey);
          const text = el('p', 'proposal-op-text');
          text.textContent = `${item.name} (${item.type})`;
          row.append(badgeEl, text);
          diffSection.appendChild(row);
        }
      }
      previewBar.after(diffSection);
    }
  }

  /** lw-chg-033 P1/B1: clear the preview override; the live canvas is restored untouched. */
  function deactivatePreview(): void {
    previewProject = null;
    previewViewIds = [];
    previewActiveViewId = null;
    previewDiff = null;
    window.dispatchEvent(new CustomEvent('lw:proposal-preview-exit'));
    // Remove the preview UI in place (no full re-render).
    const detailEl = $('proposal-detail');
    detailEl?.querySelector('.proposal-preview-bar')?.remove();
    detailEl?.querySelector('.proposal-diff-section')?.remove();
  }

  /** Top-bar icon: count of open proposals in the badge, aria-label and tooltip. */
  function renderCount(): void {
    const btn = $('btn-proposals');
    const badge = $('proposals-count');
    if (!btn || !badge) return;
    const n = proposals.length;
    badge.textContent = n > 99 ? '99+' : String(n);
    badge.hidden = n === 0;
    const label = n > 0 ? tr('proposals.buttonCount').replace('{count}', String(n)) : tr('proposals.button');
    btn.setAttribute('aria-label', label);
    btn.title = label;
  }

  async function refresh(force = true): Promise<void> {
    const modelId = getModelId();
    if (!modelId) return;
    try {
      const who = await fetchJson<{ session?: { canWrite?: boolean } }>(`/whoami/${encodeURIComponent(modelId)}`);
      const data = await fetchJson<{ proposals: ProposalView[] }>(`/api/models/${encodeURIComponent(modelId)}/proposals`);
      const nextCanEdit = who.session?.canWrite !== false;
      const next = data.proposals.filter((p) => p.status === 'pending');
      const nextSignature = `${modelId}|${nextCanEdit}|${next.map((p) => `${p.id}:${p.stale ? 1 : 0}`).join(',')}`;
      // A background poll re-renders only when something changed, so a click
      // in the panel never lands on a node that is being replaced.
      if (!force && nextSignature === signature) return;
      signature = nextSignature;
      canEdit = nextCanEdit;
      proposals = next;
      renderCount();
      renderList();
      if (selectedId && !proposals.some((p) => p.id === selectedId)) {
        selectedId = null;
        deactivatePreview();
      }
      renderDetail();
    } catch {
      /* the panel keeps its last state; the next refresh retries */
    }
  }

  function renderList(): void {
    list.innerHTML = '';
    if (proposals.length === 0) {
      empty.hidden = false;
      list.hidden = true;
      return;
    }
    empty.hidden = true;
    list.hidden = false;
    for (const p of proposals) {
      const item = el('button', 'proposal-list-item', `proposal-item-${p.id}`);
      item.type = 'button';
      if (p.id === selectedId) item.classList.add('selected');
      const title = el('p', 'proposal-item-title');
      title.textContent = proposalTitle(p);
      const sub = el('p', 'proposal-item-sub');
      sub.textContent = proposalSub(p);
      item.append(title, sub);
      item.addEventListener('click', () => {
        if (selectedId === p.id) {
          // Deselect: clear the preview override, restore the live canvas.
          selectedId = null;
          deactivatePreview();
        } else {
          selectedId = p.id;
          void activatePreview(p);
        }
        renderList();
        renderDetail();
      });
      list.appendChild(item);
    }
  }

  function renderDetail(): void {
    detail.innerHTML = '';
    const p = proposals.find((x) => x.id === selectedId);
    if (!p) {
      detail.hidden = true;
      return;
    }
    detail.hidden = false;

    const banner = el('p', 'proposal-banner', 'proposal-banner');
    if (p.stale) {
      banner.textContent = tr('proposals.staleBanner');
    } else if (!canEdit) {
      banner.textContent = tr('proposals.rightsBanner');
    }
    banner.hidden = !p.stale && canEdit;
    detail.appendChild(banner);

    // lw-chg-033 P1/B1: preview bar + structured diff are managed in place by
    // updatePreviewUI() (called from activatePreview/deactivatePreview), not
    // here — a full re-render would replace DOM elements mid-interaction.

    const prov = el('div', 'proposal-provenance');
    prov.append(
      metaRow('proposals.author', `${p.provenance.principal.kind} ${p.provenance.principal.id}`, 'proposal-author'),
      metaRow('proposals.client', p.provenance.client ? `${p.provenance.client.name} ${p.provenance.client.version}` : tr('proposals.none'), 'proposal-client'),
      metaRow('proposals.sourceKind', p.provenance.source.kind, 'proposal-source-kind'),
      metaRow('proposals.reason', p.provenance.reason, 'proposal-reason'),
    );
    const isDocument = p.kind === 'model_create' || p.kind === 'import';
    const evidence = isDocument
      ? p.templateId
        ? `Template ${p.templateId}`
        : tr('proposals.evidenceDocument')
      : p.operations
          .flatMap((op) => op.evidence ?? [])
          .map((e) => `${e.kind}: ${e.ref}${e.note ? `: ${e.note}` : ''}`)
          .join('\n');
    prov.appendChild(metaRow('proposals.evidence', evidence || tr('proposals.none'), 'proposal-evidence'));
    const confidence = p.operations.map((op) => op.confidence).find((c) => typeof c === 'number');
    prov.appendChild(metaRow('proposals.confidence', typeof confidence === 'number' ? String(confidence) : tr('proposals.none'), 'proposal-confidence'));
    detail.appendChild(prov);

    // Selection starts with every operation checked (AC-1).
    if (selectedForId !== p.id) {
      selectedForId = p.id;
      selectedOps = new Set(p.operations.map((_, i) => i));
    }
    const deps = operationDependencies(p);
    if (isDocument) {
      // lw-chg-014 LW-UI-024: summary of added/changed/removed counts instead of an operation list.
      const summary = el('div', 'proposal-operations', 'proposal-summary');
      const label = el('p', 'proposal-ops-label');
      label.textContent = p.kind === 'import' ? tr('proposals.summaryImport') : tr('proposals.summary');
      summary.appendChild(label);
      const diff = p.diffSummary;
      if (diff) {
        const buckets: [string, string, typeof diff.added][] = [
          ['added', 'proposals.diff.added', diff.added],
          ['changed', 'proposals.diff.changed', diff.changed],
          ['removed', 'proposals.diff.removed', diff.removed],
        ];
        for (const [bucket, labelKey, counts] of buckets) {
          const rows: [string, number][] = [
            ['elements', counts.elements],
            ['relations', counts.relations],
            ['views', counts.views],
          ];
          for (const [unit, n] of rows) {
            if (n === 0) continue;
            const row = el('div', 'proposal-op-row', `proposal-summary-${bucket}-${unit}`);
            const badge = el('span', `proposal-op-badge proposal-op-${bucket === 'added' ? 'add_element' : bucket === 'changed' ? 'update_element' : 'remove'}`);
            badge.textContent = tr(labelKey);
            const text = el('p', 'proposal-op-text');
            text.textContent = tr(`proposals.diff.${unit}`).replace('{count}', String(n));
            row.append(badge, text);
            summary.appendChild(row);
          }
        }
      }
      detail.appendChild(summary);
    } else {
      const ops = el('div', 'proposal-operations');
      const opsLabel = el('p', 'proposal-ops-label');
      opsLabel.textContent = tr('proposals.operations');
      ops.appendChild(opsLabel);
      p.operations.forEach((op, i) => ops.appendChild(operationRow(op, i, selectedOps, deps, renderDetail)));
      detail.appendChild(ops);
    }

    const actions = el('div', 'proposal-actions');
    const acceptSelected = el('button', 'btn btn-sm', 'proposal-accept-selected') as HTMLButtonElement;
    acceptSelected.type = 'button';
    acceptSelected.textContent = tr('proposals.acceptSelected');
    const accept = el('button', 'btn btn-primary btn-sm', 'proposal-accept') as HTMLButtonElement;
    accept.type = 'button';
    accept.textContent = tr('proposals.acceptAll');
    const reject = el('button', 'btn btn-sm', 'proposal-reject') as HTMLButtonElement;
    reject.type = 'button';
    reject.textContent = tr('proposals.reject');
    const dis = p.stale || !canEdit;
    accept.disabled = dis;
    reject.disabled = dis;
    // Partial accept needs a strict subset: empty or all selected is not partial.
    acceptSelected.disabled = dis || selectedOps.size === 0 || selectedOps.size === p.operations.length;
    acceptSelected.addEventListener('click', () =>
      void decide(
        p.id,
        'accept',
        [...selectedOps].sort((a, b) => a - b),
      ),
    );
    accept.addEventListener('click', () => void decide(p.id, 'accept'));
    reject.addEventListener('click', () => void decide(p.id, 'reject'));
    const row = el('div', 'proposal-actions-row');
    row.append(acceptSelected, accept, reject);
    actions.appendChild(row);
    const hint = el('p', 'proposal-hint', 'proposal-hint');
    if (p.stale) hint.textContent = tr('proposals.staleHint');
    else if (!canEdit) hint.textContent = tr('proposals.rightsHint');
    else if (p.kind === 'model_create') hint.textContent = tr('proposals.hintModelCreate');
    else if (p.kind === 'import') hint.textContent = tr('proposals.hintImport');
    else hint.textContent = tr('proposals.hint');
    actions.appendChild(hint);
    detail.appendChild(actions);
  }

  async function decide(id: string, action: 'accept' | 'reject', operations?: number[]): Promise<void> {
    const p = proposals.find((x) => x.id === id);
    // lw-chg-014: a model_create proposal lives under its target model id, not the open one.
    const modelId = p?.modelId ?? getModelId();
    if (!modelId) return;
    try {
      const res = await fetchJson<{ ok: boolean; modelId?: string }>(
        `/api/models/${encodeURIComponent(modelId)}/proposals/${encodeURIComponent(id)}/${action}`,
        {
          method: 'POST',
          headers: operations ? { 'content-type': 'application/json' } : undefined,
          body: operations ? JSON.stringify({ operations }) : undefined,
        },
      );
      selectedId = null;
      selectedForId = null;
      deactivatePreview();
      await refresh();
      toastApi.success(
        tr(action === 'accept' ? (operations ? 'proposals.acceptedPartial' : 'proposals.accepted') : 'proposals.rejected'),
      );
      window.dispatchEvent(new Event('lw:proposals-changed'));
      // lw-chg-014 LW-UI-024 footnote / AC-1: accepting a new-model proposal opens the model.
      if (action === 'accept' && p?.kind === 'model_create' && res.modelId) {
        window.location.hash = `#model/${res.modelId}`;
      }
    } catch (err) {
      toastApi.error(err instanceof Error ? err.message : String(err));
    }
  }

  // Refresh when the tab opens and when the room changes.
  window.addEventListener('lw:open-dock', (e) => {
    if ((e as CustomEvent<string>).detail === 'proposals') void refresh();
  });
  window.addEventListener('lw:room-changed', () => void refresh());
  window.addEventListener('lw:proposals-changed', () => void refresh(false));
  document.addEventListener('linked-workspace:lang-changed', () => renderCount());
  // New proposals arrive from MCP clients without a UI event: poll while visible.
  window.setInterval(() => {
    if (document.visibilityState === 'visible') void refresh(false);
  }, POLL_MS);
  void refresh();
}

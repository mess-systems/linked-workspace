// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Proposal review panel (LW-UI-022, lw-chg-004-mcp-canvas-snapshot-act,
 * LW-FR-REV-005/006): lists MCP proposals for the open model and lets a human
 * accept all or reject. Author, client, reason, evidence and confidence are
 * rendered as plain text only. Backend: GET /api/models/:id/proposals,
 * POST /api/models/:id/proposals/:pid/accept|reject.
 */
import { tr } from './i18n.js';
import { toastApi } from './ui/toast.js';

export type ProposalView = {
  id: string;
  modelId: string;
  baseRevision: string;
  operations: {
    op: string;
    tempId?: string;
    type?: string;
    name?: string;
    ref?: string;
    source?: string;
    target?: string;
    x?: number;
    y?: number;
    confidence?: number;
    evidence?: { kind: string; ref: string; observedAt?: string; note?: string }[];
  }[];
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

/** One operation row with a badge (Added / Changed / Removed). */
function operationRow(op: ProposalView['operations'][number], index: number): HTMLElement {
  const row = el('div', 'proposal-op-row', `proposal-op-${index}`);
  const badge = el('span', `proposal-op-badge proposal-op-${op.op}`);
  badge.textContent = tr(`proposals.op.${op.op}`);
  const text = el('p', 'proposal-op-text');
  text.textContent = describeOperation(op);
  row.append(badge, text);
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

  let signature = '';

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
      if (selectedId && !proposals.some((p) => p.id === selectedId)) selectedId = null;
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
      title.textContent = p.provenance.reason || p.id;
      const sub = el('p', 'proposal-item-sub');
      const staleMark = p.stale ? ` · ${tr('proposals.staleMark')}` : '';
      sub.textContent = `${p.provenance.principal.kind} · ${p.status} · ${p.operations.length} ${tr('proposals.operationsCount')}${staleMark}`;
      item.append(title, sub);
      item.addEventListener('click', () => {
        selectedId = p.id;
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

    const prov = el('div', 'proposal-provenance');
    prov.append(
      metaRow('proposals.author', `${p.provenance.principal.kind} ${p.provenance.principal.id}`, 'proposal-author'),
      metaRow('proposals.client', p.provenance.client ? `${p.provenance.client.name} ${p.provenance.client.version}` : tr('proposals.none'), 'proposal-client'),
      metaRow('proposals.sourceKind', p.provenance.source.kind, 'proposal-source-kind'),
      metaRow('proposals.reason', p.provenance.reason, 'proposal-reason'),
    );
    const evidence = p.operations
      .flatMap((op) => op.evidence ?? [])
      .map((e) => `${e.kind}: ${e.ref}${e.note ? `: ${e.note}` : ''}`)
      .join('\n');
    prov.appendChild(metaRow('proposals.evidence', evidence || tr('proposals.none'), 'proposal-evidence'));
    const confidence = p.operations.map((op) => op.confidence).find((c) => typeof c === 'number');
    prov.appendChild(metaRow('proposals.confidence', typeof confidence === 'number' ? String(confidence) : tr('proposals.none'), 'proposal-confidence'));
    detail.appendChild(prov);

    const ops = el('div', 'proposal-operations');
    const opsLabel = el('p', 'proposal-ops-label');
    opsLabel.textContent = tr('proposals.operations');
    ops.appendChild(opsLabel);
    p.operations.forEach((op, i) => ops.appendChild(operationRow(op, i)));
    detail.appendChild(ops);

    const actions = el('div', 'proposal-actions');
    const accept = el('button', 'btn btn-primary btn-sm', 'proposal-accept') as HTMLButtonElement;
    accept.type = 'button';
    accept.textContent = tr('proposals.acceptAll');
    const reject = el('button', 'btn btn-sm', 'proposal-reject') as HTMLButtonElement;
    reject.type = 'button';
    reject.textContent = tr('proposals.reject');
    const dis = p.stale || !canEdit;
    accept.disabled = dis;
    reject.disabled = dis;
    accept.addEventListener('click', () => void decide(p.id, 'accept'));
    reject.addEventListener('click', () => void decide(p.id, 'reject'));
    const row = el('div', 'proposal-actions-row');
    row.append(accept, reject);
    actions.appendChild(row);
    const hint = el('p', 'proposal-hint', 'proposal-hint');
    hint.textContent = p.stale ? tr('proposals.staleHint') : !canEdit ? tr('proposals.rightsHint') : tr('proposals.hint');
    actions.appendChild(hint);
    detail.appendChild(actions);
  }

  async function decide(id: string, action: 'accept' | 'reject'): Promise<void> {
    const modelId = getModelId();
    if (!modelId) return;
    try {
      await fetchJson(`/api/models/${encodeURIComponent(modelId)}/proposals/${encodeURIComponent(id)}/${action}`, { method: 'POST' });
      selectedId = null;
      await refresh();
      toastApi.success(tr(action === 'accept' ? 'proposals.accepted' : 'proposals.rejected'));
      window.dispatchEvent(new Event('lw:proposals-changed'));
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

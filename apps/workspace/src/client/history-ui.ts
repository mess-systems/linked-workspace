// SPDX-License-Identifier: AGPL-3.0-only
import { toastApi } from './ui/toast.js';
import { confirmDialog, humanizeError } from './ui/dialogs.js';
import { diffArchProjects } from './ui/change-diff.js';
import { tr } from './i18n.js';
import type { ArchProject } from '@linked-workspace/arch-core';
/**
 * Save-history panel (LW-FR-DAT-002 / LW-FR-REV-004, L-07): localized list of
 * saves with relative dates, per-entry change summaries (Intl.PluralRules),
 * expandable diffs vs the previous snapshot, rollback via confirmDialog.
 * Backend: GET /api/models/:id/history, GET /api/models/:id/history/:seq,
 * POST /api/models/:id/rollback.
 */

type HistoryEntry = {
  seq: number;
  time: string;
  principal: string;
  elementIds: string[];
  relationIds: string[];
  diff?: {
    addedElements: number;
    changedElements: number;
    removedElements: number;
    addedRelations: number;
    changedRelations: number;
    removedRelations: number;
  };
};

function $(id: string): HTMLElement | null {
  return document.getElementById(id);
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return (await res.json()) as T;
}

function currentLang(): string {
  try {
    return localStorage.getItem('linked-workspace.lang') ?? 'en';
  } catch {
    return 'en';
  }
}

/** Plural-aware noun form from the catalog: history.plural.<kind>.<form>. */
function plural(kind: 'element' | 'relation' | 'changed' | 'removed', n: number): string {
  const rules = new Intl.PluralRules(currentLang());
  const form = rules.select(n);
  const key = `history.plural.${kind}.${form}`;
  const v = tr(key);
  return v !== key ? v : tr(`history.plural.${kind}.other`);
}

/** "+2 elements · 1 changed · 1 removed" style summary for an entry diff. */
function summaryLine(d: NonNullable<HistoryEntry['diff']>): string {
  const parts: string[] = [];
  const elTotal = d.addedElements + d.changedElements + d.removedElements;
  const relTotal = d.addedRelations + d.changedRelations + d.removedRelations;
  if (d.addedElements > 0) parts.push(`+${d.addedElements} ${plural('element', d.addedElements)}`);
  if (d.changedElements > 0) parts.push(`${d.changedElements} ${plural('changed', d.changedElements)}`);
  if (d.removedElements > 0) parts.push(`${d.removedElements} ${plural('removed', d.removedElements)}`);
  if (d.addedRelations > 0) parts.push(`+${d.addedRelations} ${plural('relation', d.addedRelations)}`);
  if (d.changedRelations > 0) parts.push(`${d.changedRelations} ${plural('changed', d.changedRelations)}`);
  if (d.removedRelations > 0) parts.push(`${d.removedRelations} ${plural('removed', d.removedRelations)}`);
  if (parts.length === 0 && elTotal === 0 && relTotal === 0) return tr('history.noChanges');
  return parts.join(' · ');
}

function relativeTime(iso: string): string {
  const lang = currentLang();
  const then = new Date(iso).getTime();
  const diffSec = Math.round((then - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const abs = Math.abs(diffSec);
  if (abs < 60) return rtf.format(diffSec, 'second');
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
  return rtf.format(Math.round(diffSec / 86400), 'day');
}

function nameOf(p: ArchProject, kind: 'element' | 'relation', id: string): string {
  if (kind === 'element') {
    return p.elements.find((e) => e.id === id)?.name ?? id;
  }
  const r = p.relations.find((x) => x.id === id);
  return r ? `${r.source} → ${r.target}${r.label ? ` (${r.label})` : ''}` : id;
}

async function renderDiffInto(container: HTMLElement, modelId: string, seq: number): Promise<void> {
  container.textContent = '';
  const cur = await fetchJson<{ project: ArchProject }>(
    `/api/models/${encodeURIComponent(modelId)}/history/${seq}`,
  );
  let prev: ArchProject | null = null;
  if (seq > 1) {
    try {
      prev = (await fetchJson<{ project: ArchProject }>(
        `/api/models/${encodeURIComponent(modelId)}/history/${seq - 1}`,
      )).project;
    } catch {
      prev = null; // first snapshot or missing previous — diff against empty
    }
  }
  const empty: ArchProject = { name: cur.project.name, elements: [], relations: [], views: [] };
  const d = diffArchProjects(prev ?? empty, cur.project);
  const groups: [string, string[]][] = [
    [tr('history.diff.added'), [
      ...d.elements.added.map((e) => nameOf(cur.project, 'element', e.id)),
      ...d.relations.added.map((r) => nameOf(cur.project, 'relation', r.id)),
    ]],
    [tr('history.diff.changed'), [
      ...d.elements.changed.map((e) => nameOf(cur.project, 'element', e.id)),
      ...d.relations.changed.map((r) => nameOf(cur.project, 'relation', r.id)),
    ]],
    [tr('history.diff.removed'), [
      ...d.elements.removed.map((e) => nameOf(prev ?? cur.project, 'element', e.id)),
      ...d.relations.removed.map((r) => nameOf(prev ?? cur.project, 'relation', r.id)),
    ]],
  ];
  for (const [label, items] of groups) {
    if (items.length === 0) continue;
    const h = document.createElement('div');
    h.className = 'history-diff-group';
    const strong = document.createElement('strong');
    strong.textContent = `${label} (${items.length})`;
    h.appendChild(strong);
    const ul = document.createElement('ul');
    for (const it of items) {
      const li = document.createElement('li');
      li.textContent = it;
      ul.appendChild(li);
    }
    h.appendChild(ul);
    container.appendChild(h);
  }
  if (groups.every(([, items]) => items.length === 0)) {
    const p = document.createElement('p');
    p.textContent = tr('history.noChanges');
    container.appendChild(p);
  }
}

export function installHistoryPanel(getModelId: () => string): void {
  const btn = $('btn-history');
  const list = $('history-list');
  if (!btn || !list) return;

  btn.addEventListener('click', () => {
    // B-09 (Figma frame 11): history lives in the right dock tab now.
    window.dispatchEvent(new CustomEvent('lw:open-dock', { detail: 'history' }));
    void (async () => {
      const modelId = getModelId();
      if (!modelId) return;
      try {
        const { history } = await fetchJson<{ history: HistoryEntry[] }>(
          `/api/models/${encodeURIComponent(modelId)}/history`,
        );
        list.innerHTML = '';
        if (history.length === 0) {
          const p = document.createElement('p');
          p.className = 'history-empty';
          p.textContent = tr('history.empty');
          list.appendChild(p);
        }
        for (const h of [...history].reverse()) {
          const row = document.createElement('div');
          row.className = 'history-row';
          const head = document.createElement('button');
          head.type = 'button';
          head.className = 'history-row-head';
          const when = new Date(h.time);
          const info = document.createElement('span');
          info.className = 'history-when';
          info.textContent = `#${h.seq} · ${relativeTime(h.time)} · ${h.principal}`;
          info.title = when.toLocaleString();
          const sum = document.createElement('span');
          sum.className = 'history-summary';
          sum.textContent = h.diff ? summaryLine(h.diff) : '';
          head.append(info, sum);
          head.addEventListener('click', () => {
            const det = row.querySelector('.history-detail') as HTMLElement | null;
            if (det && !det.hidden) {
              det.hidden = true;
              return;
            }
            if (!det) {
              const d = document.createElement('div');
              d.className = 'history-detail';
              row.appendChild(d);
              void renderDiffInto(d, modelId, h.seq).catch((e) => {
                d.textContent = humanizeError(e);
              });
            } else {
              det.hidden = false;
            }
          });
          const rb = document.createElement('button');
          rb.type = 'button';
          rb.className = 'btn btn-sm';
          rb.textContent = tr('history.rollback');
          rb.addEventListener('click', () => {
            void (async () => {
              const ok = await confirmDialog({
                titleKey: 'dialog.restore.title',
                bodyKey: 'dialog.restore.body',
                vars: { seq: h.seq },
                danger: true,
              });
              if (!ok) return;
              await fetchJson(`/api/models/${encodeURIComponent(modelId)}/rollback`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ seq: h.seq }),
              });
              window.dispatchEvent(new Event('lw:model-restored'));
              window.dispatchEvent(new CustomEvent('lw:open-dock', { detail: 'history' }));
              toastApi.success(tr('history.rolledBack', { seq: h.seq }));
            })().catch((e) => toastApi.error(humanizeError(e)));
          });
          row.append(head, rb);
          list.appendChild(row);
        }
      } catch (e) {
        toastApi.error(humanizeError(e));
      }
    })();
  });
}

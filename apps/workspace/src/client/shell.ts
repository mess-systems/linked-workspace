// SPDX-License-Identifier: AGPL-3.0-only
/** Workspace shell: nav + wiki pages; coordinates with the collab canvas. */

type ModelItem = { id: string; name: string; views: { id: string; name: string }[] };
type PageItem = { slug: string; title: string };

const HOME_PAGE_SLUG = 'index';
let currentPageSlug = HOME_PAGE_SLUG;

function $(id: string): HTMLElement | null {
  return document.getElementById(id);
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data;
}

function setActiveNav(kind: 'page' | 'model', id: string): void {
  document.querySelectorAll('.nav-item').forEach((el) => el.classList.remove('active'));
  const sel = kind === 'page' ? `[data-page="${CSS.escape(id)}"]` : `[data-model="${CSS.escape(id)}"]`;
  document.querySelector(sel)?.classList.add('active');
}

function showPagePane(show: boolean): void {
  const page = $('page-pane');
  const diagram = $('diagram-pane');
  if (page) page.classList.toggle('visible', show);
  if (diagram) diagram.classList.toggle('hidden', show);
  if (!show) {
    // Canvas may need a resize after becoming visible.
    window.dispatchEvent(new Event('resize'));
  }
}

function openModel(modelId: string, viewId?: string): void {
  showPagePane(false);
  setActiveNav('model', modelId);
  const input = $('room-input') as HTMLInputElement | null;
  if (input) input.value = modelId;
  const hash = viewId ? `#model/${modelId}/${viewId}` : `#model/${modelId}`;
  if (location.hash !== hash) history.replaceState(null, '', hash);
  $('btn-join')?.click();
  if (viewId) {
    // Best-effort: select view after sync settles.
    setTimeout(() => {
      const sel = $('view-select') as HTMLSelectElement | null;
      if (!sel) return;
      const opt = Array.from(sel.options).find((o) => o.value === viewId);
      if (opt) {
        sel.value = viewId;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }, 800);
  }
}

async function openPage(slug: string): Promise<void> {
  showPagePane(true);
  history.replaceState(null, '', `#page/${slug}`);
  let data: { slug: string; title: string; markdown: string; html: string };
  try {
    data = await fetchJson<{
      slug: string;
      title: string;
      markdown: string;
      html: string;
    }>(`/api/pages/${encodeURIComponent(slug)}`);
  } catch (e) {
    window.alert(e instanceof Error ? e.message : String(e));
    return;
  }
  currentPageSlug = slug;
  setActiveNav('page', slug);
  syncPageDeleteButton();
  const title = $('page-title');
  const ta = $('page-markdown') as HTMLTextAreaElement | null;
  const preview = $('page-preview');
  if (title) title.textContent = data.title || slug;
  if (ta) ta.value = data.markdown;
  if (preview) {
    preview.innerHTML = data.html;
    wirePreviewLinks(preview);
  }
}

function wirePreviewLinks(root: HTMLElement): void {
  root.querySelectorAll('[data-wiki-link]').forEach((a) => {
    a.addEventListener('click', (ev) => {
      ev.preventDefault();
      const href = (a as HTMLElement).getAttribute('data-wiki-link') ?? '';
      if (href.startsWith('#page/')) void openPage(href.slice('#page/'.length));
      else if (href.startsWith('#el/')) {
        /* element deep-link: show page note for now */
        const id = decodeURIComponent(href.slice('#el/'.length));
        window.alert(`Element: ${id}\nOpen a model and select it in the library.`);
      }
    });
  });
  root.querySelectorAll('.wiki-embed-open').forEach((btn) => {
    btn.addEventListener('click', () => {
      const model = (btn as HTMLElement).getAttribute('data-model') ?? '';
      const view = (btn as HTMLElement).getAttribute('data-view') ?? 'default';
      if (model) openModel(model, view);
    });
  });
}

async function refreshNav(): Promise<void> {
  const [ws, models, pages] = await Promise.all([
    fetchJson<{ name: string }>('/api/workspace'),
    fetchJson<{ models: ModelItem[] }>('/api/models'),
    fetchJson<{ pages: PageItem[] }>('/api/pages'),
  ]);
  const nameEl = $('workspace-name');
  if (nameEl) nameEl.textContent = ws.name;

  const pagesEl = $('nav-pages');
  if (pagesEl) {
    pagesEl.innerHTML = '';
    for (const p of pages.pages) {
      const row = document.createElement('div');
      row.className = 'nav-item-row';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'nav-item';
      btn.dataset.page = p.slug;
      btn.textContent = p.title;
      btn.addEventListener('click', () => void openPage(p.slug));
      row.appendChild(btn);

      if (p.slug !== HOME_PAGE_SLUG) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'nav-item-delete';
        del.title = `Delete page "${p.title}"`;
        del.setAttribute('aria-label', `Delete page ${p.title}`);
        del.textContent = '×';
        del.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          deleteWikiPage(p.slug, p.title);
        });
        row.appendChild(del);
      }

      pagesEl.appendChild(row);
    }
  }

  const modelsEl = $('nav-models');
  if (modelsEl) {
    modelsEl.innerHTML = '';
    for (const m of models.models) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'nav-item';
      btn.dataset.model = m.id;
      btn.innerHTML = `${escapeHtml(m.name)}<span class="muted">${escapeHtml(m.id)}</span>`;
      btn.addEventListener('click', () => openModel(m.id));
      modelsEl.appendChild(btn);
      for (const v of m.views) {
        const sub = document.createElement('button');
        sub.type = 'button';
        sub.className = 'nav-item nav-sub';
        sub.dataset.model = m.id;
        sub.textContent = v.name;
        sub.addEventListener('click', () => openModel(m.id, v.id));
        modelsEl.appendChild(sub);
      }
    }
  }

  if ($('page-pane')?.classList.contains('visible')) {
    setActiveNav('page', currentPageSlug);
  }
}

function syncPageDeleteButton(): void {
  const btn = $('btn-page-delete') as HTMLButtonElement | null;
  if (!btn) return;
  const isHome = currentPageSlug === HOME_PAGE_SLUG;
  btn.disabled = isHome;
  btn.title = isHome ? 'The home page cannot be deleted' : 'Delete this wiki page';
}

function openConfirmModal(opts: { title: string; body: string; onConfirm: () => void }): void {
  const overlay = $('confirm-modal');
  if (!overlay) return;
  const titleEl = $('confirm-modal-title');
  const bodyEl = $('confirm-modal-body');
  const confirmBtn = $('confirm-modal-confirm');
  const cancelBtn = $('confirm-modal-cancel');
  if (titleEl) titleEl.textContent = opts.title;
  if (bodyEl) bodyEl.textContent = opts.body;
  const modal = overlay;
  modal.style.display = 'flex';
  function close(): void {
    modal.style.display = 'none';
    confirmBtn?.removeEventListener('click', onOk);
    cancelBtn?.removeEventListener('click', onCancel);
  }
  function onOk(): void {
    close();
    opts.onConfirm();
  }
  function onCancel(): void {
    close();
  }
  confirmBtn?.addEventListener('click', onOk);
  cancelBtn?.addEventListener('click', onCancel);
}

async function actuallyDeleteWikiPage(slug: string): Promise<void> {
  try {
    await fetchJson(`/api/pages/${encodeURIComponent(slug)}`, { method: 'DELETE' });
  } catch (e) {
    window.alert(e instanceof Error ? e.message : String(e));
    return;
  }
  await refreshNav();
  if (currentPageSlug === slug) await openPage(HOME_PAGE_SLUG);
}

function deleteWikiPage(slug: string, title: string): void {
  if (slug === HOME_PAGE_SLUG) {
    window.alert('The home page cannot be deleted.');
    return;
  }
  const label = title.trim() || slug;
  openConfirmModal({
    title: 'Delete page?',
    body: `Delete wiki page "${label}"? This cannot be undone.`,
    onConfirm: () => {
      void actuallyDeleteWikiPage(slug);
    },
  });
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function routeFromHash(): void {
  const hash = location.hash.replace(/^#/, '');
  if (hash.startsWith('page/')) {
    void openPage(hash.slice('page/'.length));
    return;
  }
  if (hash.startsWith('model/')) {
    const rest = hash.slice('model/'.length);
    const [modelId, viewId] = rest.split('/');
    if (modelId) openModel(modelId, viewId);
    return;
  }
  // Default: wiki home
  void openPage('index');
}

export function mountWorkspaceShell(): void {
  void refreshNav().then(() => routeFromHash());

  $('btn-refresh-nav')?.addEventListener('click', () => void refreshNav());
  $('btn-page-delete')?.addEventListener('click', () => {
    const title = $('page-title')?.textContent ?? currentPageSlug;
    deleteWikiPage(currentPageSlug, title);
  });
  $('btn-new-page')?.addEventListener('click', () => {
    const name = window.prompt('New page slug (e.g. guides/overview)', 'new-page');
    if (!name) return;
    const slug = name
      .trim()
      .replace(/\.md$/i, '')
      .replace(/\s+/g, '-')
      .toLowerCase();
    void (async () => {
      await fetchJson(`/api/pages/${encodeURIComponent(slug)}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ markdown: `# ${slug}\n\n` }),
      });
      await refreshNav();
      await openPage(slug);
    })();
  });

  let previewTimer: ReturnType<typeof setTimeout> | null = null;
  $('page-markdown')?.addEventListener('input', () => {
    if (previewTimer) clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      const ta = $('page-markdown') as HTMLTextAreaElement | null;
      const preview = $('page-preview');
      if (!ta || !preview) return;
      // Local preview via server would be better; for typing, show escaped text until save.
      preview.innerHTML = `<pre style="white-space:pre-wrap;color:var(--text-secondary)">${escapeHtml(ta.value)}</pre>`;
    }, 200);
  });

  $('btn-page-save')?.addEventListener('click', () => {
    void (async () => {
      const ta = $('page-markdown') as HTMLTextAreaElement | null;
      const title = $('page-title');
      const status = $('page-save-status');
      const slug =
        (location.hash.startsWith('#page/') ? location.hash.slice('#page/'.length) : '') ||
        title?.textContent ||
        'index';
      if (!ta) return;
      const data = await fetchJson<{ html: string; title: string }>(
        `/api/pages/${encodeURIComponent(slug)}`,
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ markdown: ta.value }),
        },
      );
      const preview = $('page-preview');
      if (preview) {
        preview.innerHTML = data.html;
        wirePreviewLinks(preview);
      }
      if (title) title.textContent = data.title;
      if (status) {
        status.style.display = '';
        status.textContent = 'saved';
        setTimeout(() => {
          status.style.display = 'none';
        }, 1500);
      }
      await refreshNav();
    })();
  });

  $('btn-save')?.addEventListener('click', () => {
    void (async () => {
      const room = ($('room-input') as HTMLInputElement | null)?.value?.trim() || 'sample';
      try {
        await fetchJson(`/api/models/${encodeURIComponent(room)}/save`, { method: 'POST' });
        const badge = $('badge');
        if (badge) {
          const prev = badge.textContent;
          badge.textContent = 'saved to disk';
          setTimeout(() => {
            if (badge.textContent === 'saved to disk') badge.textContent = prev;
          }, 1200);
        }
        await refreshNav();
      } catch (e) {
        window.alert(e instanceof Error ? e.message : String(e));
      }
    })();
  });

  window.addEventListener('hashchange', () => routeFromHash());
}

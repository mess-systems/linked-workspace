// SPDX-License-Identifier: AGPL-3.0-only
/** Workspace shell: nav + wiki pages; coordinates with the collab canvas. */
import { installHistoryPanel } from './history-ui.js';
import { installProposalsPanel } from './proposals-ui.js';
import { toastApi } from './ui/toast.js';
import { setIcon } from './ui/icons.js';
import { humanizeError, promptDialog } from './ui/dialogs.js';
import { currentLang, tr } from './i18n.js';

type ModelItem = { id: string; name: string; views: { id: string; name: string }[] };
type PageItem = { slug: string; title: string };

const HOME_PAGE_SLUG = 'index';
let currentPageSlug = HOME_PAGE_SLUG;

function $(id: string): HTMLElement | null {
  return document.getElementById(id);
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = (await res.json()) as T & { message?: string; code?: string };
  if (!res.ok) {
    // B-05: keep the server's stable error code so toasts can localize.
    const e = new Error(data.message ?? res.statusText) as Error & { code?: string; status?: number };
    if (typeof data.code === 'string') e.code = data.code;
    e.status = res.status;
    throw e;
  }
  return data;
}

const NAV_COLLAPSED_KEY = 'linked-workspace.nav-collapsed';

/** L-05: initial sidebar state — stored choice wins; below 1100px default collapsed. */
export function initialNavCollapsed(stored: string | null, width: number): boolean {
  if (stored === '1') return true;
  if (stored === '0') return false;
  return width < 1100;
}

export function applyNavCollapsed(collapsed: boolean): void {
  const nav = $('workspace-nav');
  if (!nav) return;
  nav.classList.toggle('collapsed', collapsed);
  document.documentElement.style.setProperty('--nav-width', collapsed ? '48px' : ''); // B-07: Figma frame 18 rail
  const btn = $('btn-toggle-nav');
  if (btn) {
    btn.setAttribute('aria-expanded', String(!collapsed));
    btn.textContent = collapsed ? '»' : '«';
    btn.title = tr(collapsed ? 'nav.expand' : 'nav.toggle');
  }
  try {
    localStorage.setItem(NAV_COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    /* private mode */
  }
  // Let the canvas recompute its size for the new width.
  window.dispatchEvent(new Event('resize'));
}

export function toggleNavCollapsed(): void {
  const nav = $('workspace-nav');
  applyNavCollapsed(!(nav?.classList.contains('collapsed') ?? false));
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
  window.dispatchEvent(new CustomEvent('lw:room-changed'));
  if (viewId) {
    // Local-only view selection: wait for the canvas sync event (not a fixed
    // timeout) and ask the canvas to switch view locally — no shared-doc write.
    const select = (): void => {
      window.dispatchEvent(
        new CustomEvent('lw:select-view', { detail: { viewId, modelId } }),
      );
    };
    const onSynced = (): void => {
      window.removeEventListener('lw:canvas-synced', onSynced);
      select();
    };
    window.addEventListener('lw:canvas-synced', onSynced);
    // Fallback if the canvas was already synced before we subscribed.
    if ((window as unknown as { __lwCanvasSynced?: boolean }).__lwCanvasSynced) select();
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
    toastApi.error(humanizeError(e));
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

/**
 * LW-FR-WIK-002: `[[el:id]]` deep-link — find the model that contains the
 * element, open it, and ask the canvas to select the element.
 */
async function openElementDeepLink(elementId: string): Promise<void> {
  try {
    const { models } = await fetchJson<{ models: { id: string }[] }>('/api/models');
    for (const m of models) {
      const project = await fetchJson<{ elements: { id: string }[] }>(
        `/api/models/${encodeURIComponent(m.id)}`,
      );
      if (project.elements?.some((e) => e.id === elementId)) {
        openModel(m.id);
        // LW-FR-WIK-002: wait for the canvas sync event, not a fixed timeout.
        const select = (): void => {
          window.dispatchEvent(
            new CustomEvent('lw:select-element', { detail: { elementId, modelId: m.id } }),
          );
        };
        const onSynced = (): void => {
          window.removeEventListener('lw:canvas-synced', onSynced);
          select();
        };
        window.addEventListener('lw:canvas-synced', onSynced);
        // Fallback if the canvas was already synced before we subscribed.
        if ((window as unknown as { __lwCanvasSynced?: boolean }).__lwCanvasSynced) select();
        return;
      }
    }
    toastApi.info(tr('toast.info.elementNotFound', { id: elementId }));
  } catch (e) {
    toastApi.error(humanizeError(e));
  }
}

function wirePreviewLinks(root: HTMLElement): void {
  root.querySelectorAll('[data-wiki-link]').forEach((a) => {
    a.addEventListener('click', (ev) => {
      ev.preventDefault();
      const href = (a as HTMLElement).getAttribute('data-wiki-link') ?? '';
      if (href.startsWith('#page/')) void openPage(href.slice('#page/'.length));
      else if (href.startsWith('#el/')) {
        const id = decodeURIComponent(href.slice('#el/'.length));
        void openElementDeepLink(id);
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
    fetchJson<{ name: string; opaStatus?: string }>('/api/workspace'),
    fetchJson<{ models: ModelItem[] }>('/api/models'),
    fetchJson<{ pages: PageItem[] }>('/api/pages'),
  ]);
  const nameEl = $('workspace-name');
  if (nameEl) nameEl.textContent = ws.name;
  // lw-chg-025 AC-6: a misconfigured OPA decision URL shows a config banner.
  const opaBanner = $('opa-banner');
  if (opaBanner) opaBanner.hidden = ws.opaStatus !== 'misconfigured';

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
        setIcon(del, 'x', 14);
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
    toastApi.error(humanizeError(e));
    return;
  }
  await refreshNav();
  if (currentPageSlug === slug) await openPage(HOME_PAGE_SLUG);
}

function deleteWikiPage(slug: string, title: string): void {
  if (slug === HOME_PAGE_SLUG) {
    toastApi.info(tr('toast.info.homeCannotDelete'));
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
  // L-05: collapsible sidebar — chevron button, Ctrl+B, persisted state.
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(NAV_COLLAPSED_KEY);
  } catch {
    /* ignore */
  }
  applyNavCollapsed(initialNavCollapsed(stored, window.innerWidth));
  $('btn-toggle-nav')?.addEventListener('click', () => toggleNavCollapsed());
  window.addEventListener('lw:toggle-sidebar', () => toggleNavCollapsed());
  void refreshNav().then(() => routeFromHash());
  installHistoryPanel(() => {
    const input = $('room-input') as HTMLInputElement | null;
    return input?.value ?? '';
  });
  installProposalsPanel(() => {
    const input = $('room-input') as HTMLInputElement | null;
    return input?.value ?? '';
  });
  $('btn-proposals')?.addEventListener('click', () => {
    window.dispatchEvent(new CustomEvent('lw:open-dock', { detail: 'proposals' }));
  });

  $('btn-refresh-nav')?.addEventListener('click', () => void refreshNav());

  /* L-10: "Models" menu lists server templates; clicking instantiates one. */
  async function refreshTemplatesMenu(): Promise<void> {
    const menu = $('models-menu');
    if (!menu) return;
    menu.innerHTML = '';
    let templates: { id: string; name: string }[] = [];
    try {
      const lang = currentLang();
      const data = await fetchJson<{ templates: { id: string; name: string }[] }>(
        `/api/templates?lang=${encodeURIComponent(lang)}`,
      );
      templates = data.templates;
    } catch {
      const empty = document.createElement('div');
      empty.className = 'dropdown-item';
      empty.textContent = tr('menu.templatesUnavailable');
      menu.appendChild(empty);
      return;
    }
    for (const t of templates) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'dropdown-item';
      item.setAttribute('data-template-id', t.id);
      item.setAttribute('data-testid', `tpl-item-${t.id}`);
      item.textContent = `${tr('menu.newFromTemplate')}: ${t.name}`;
      item.addEventListener('click', () => void createFromTemplate(t.id));
      menu.appendChild(item);
    }
  }

  async function createFromTemplate(templateId: string): Promise<void> {
    try {
      const res = await fetchJson<{ ok: boolean; id: string }>(
        `/api/templates/${encodeURIComponent(templateId)}/instantiate`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ lang: currentLang() }),
        },
      );
      await refreshNav();
      location.hash = `#model/${res.id}`;
      toastApi.success(tr('toast.templateCreated'));
    } catch (e) {
      toastApi.error(humanizeError(e));
    }
  }

  // L-10: palette command "New from template" opens the first template.
  window.addEventListener('lw:new-from-template', () => {
    void (async () => {
      try {
        const lang = currentLang();
        const data = await fetchJson<{ templates: { id: string; name: string }[] }>(
          `/api/templates?lang=${encodeURIComponent(lang)}`,
        );
        if (data.templates.length === 0) {
          toastApi.error(tr('menu.templatesUnavailable'));
          return;
        }
        await createFromTemplate(data.templates[0]!.id);
      } catch (e) {
        toastApi.error(humanizeError(e));
      }
    })();
  });
  document.addEventListener('linked-workspace:lang-changed', () => {
    const nav = $('workspace-nav');
    if (nav) applyNavCollapsed(nav.classList.contains('collapsed'));
    void refreshTemplatesMenu();
  });
  void refreshTemplatesMenu();
  $('btn-page-delete')?.addEventListener('click', () => {
    const title = $('page-title')?.textContent ?? currentPageSlug;
    deleteWikiPage(currentPageSlug, title);
  });
  $('btn-new-page')?.addEventListener('click', () => {
    void promptDialog({
      titleKey: 'dialog.newPage.title',
      hintKey: 'dialog.newPage.hint',
      initial: 'new-page',
    }).then((name) => {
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
        status.hidden = false;
        status.textContent = 'saved';
        setTimeout(() => {
          status.hidden = true;
        }, 1500);
      }
      await refreshNav();
    })();
  });

  $('btn-save')?.addEventListener('click', () => {
    void (async () => {
      const room = ($('room-input') as HTMLInputElement | null)?.value?.trim() || 'sample';
      window.dispatchEvent(new CustomEvent('lw:model-save-start'));
      try {
        await fetchJson(`/api/models/${encodeURIComponent(room)}/save`, { method: 'POST' });
        // Tell the collab canvas the model is persisted, so the shared
        // saved/dirty flag (A4) flips to Saved for every client in the room.
        window.dispatchEvent(new CustomEvent('lw:model-saved'));
        const badge = $('badge');
        if (badge) {
          const prev = badge.textContent;
          badge.textContent = tr('badge.savedToDisk');
          setTimeout(() => {
            if (badge.textContent === tr('badge.savedToDisk')) badge.textContent = prev;
          }, 1200);
        }
        await refreshNav();
      } catch (e) {
        window.dispatchEvent(new CustomEvent('lw:model-save-failed'));
        toastApi.error(humanizeError(e));
      }
    })();
  });

  window.addEventListener('hashchange', () => routeFromHash());
}

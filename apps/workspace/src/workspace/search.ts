// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Workspace search (LW-FR-WIK-004): find pages by title and elements by name.
 * Empty workspace returns an empty result, not an error.
 */
import { loadArchProject } from '@linked-workspace/arch-core';
import { listModels, readModel } from './models.js';
import { listPages, readPage } from './pages.js';

export type SearchResult = {
  pages: { slug: string; title: string }[];
  elements: { modelId: string; elementId: string; name: string; type: string }[];
};

export async function searchWorkspace(
  archjsonDir: string,
  pagesDir: string,
  query: string,
): Promise<SearchResult> {
  const q = query.trim().toLowerCase();
  const result: SearchResult = { pages: [], elements: [] };
  if (!q) return result;

  // Search pages by title.
  const pages = await listPages(pagesDir);
  for (const p of pages) {
    if (p.title.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q)) {
      result.pages.push({ slug: p.slug, title: p.title });
    }
  }

  // Search elements by name across all models.
  const models = await listModels(archjsonDir);
  for (const m of models) {
    const project = await readModel(archjsonDir, m.id);
    if (!project) continue;
    for (const el of project.elements) {
      if (el.name.toLowerCase().includes(q)) {
        result.elements.push({
          modelId: m.id,
          elementId: el.id,
          name: el.name,
          type: el.type,
        });
      }
    }
  }

  return result;
}

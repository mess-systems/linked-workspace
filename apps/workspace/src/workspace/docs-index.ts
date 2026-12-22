// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-034 Pillar 2 (AC-5, AC-6): docs/ architecture knowledge layer.
 *
 * Parses docs/adr/*.md (MADR v4.0.0 + refs frontmatter) and docs/notes/*.md
 * (OKF v0.3 + x-lw-refs frontmatter), plus inline [[el:id]] wikilinks, into a
 * deterministic reverse index: nodeId -> docs[], viewId -> docs[],
 * docPath -> { nodes, views, status, stale }.
 *
 * Git files are the sole canonical store; the index rebuilds from disk.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

export type DocKind = 'adr' | 'note';

export type DocEntry = {
  path: string;
  kind: DocKind;
  title: string;
  status?: string;
  stale?: boolean;
  nodes: string[];
  views: string[];
};

export type DocsIndex = {
  docs: DocEntry[];
  byNode: Map<string, DocEntry[]>;
  byView: Map<string, DocEntry[]>;
};

/** Parse simple YAML frontmatter (key: value and nested key: { subkey: [...] }). */
function parseFrontmatter(raw: string): { data: Record<string, unknown>; body: string } {
  const match = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return { data: {}, body: raw };
  const [, fm, body] = match;
  const data: Record<string, unknown> = {};
  const lines = fm.split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const kvMatch = line.match(/^(\S+):\s*(.*)$/);
    if (!kvMatch) {
      i++;
      continue;
    }
    const [, key, val] = kvMatch;
    if (val === '' || val === '{') {
      // Nested object: collect indented subkeys until next top-level key.
      const obj: Record<string, string[]> = {};
      i++;
      while (i < lines.length) {
        const sub = lines[i];
        const subMatch = sub.match(/^\s+(\S+):\s*\[(.*)\]/);
        if (subMatch) {
          obj[subMatch[1]] = subMatch[2]
            .split(',')
            .map((s) => s.trim().replace(/^["']|["']$/g, ''))
            .filter(Boolean);
          i++;
          continue;
        }
        // End of nested block.
        if (/^\S/.test(sub) && sub.trim() !== '}') break;
        i++;
      }
      data[key] = obj;
      continue;
    }
    // Scalar value.
    data[key] = val.replace(/^["']|["']$/g, '');
    i++;
  }
  return { data, body };
}

/** Extract inline [[el:id]] and [[view:id]] wikilink tokens from markdown body. */
function extractWikiRefs(body: string): { nodes: string[]; views: string[] } {
  const nodes: string[] = [];
  const views: string[] = [];
  const re = /\[\[(el|view):([^\]]+)\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) {
    if (m[1] === 'el') nodes.push(m[2]);
    else views.push(m[2]);
  }
  return { nodes, views };
}

/** Extract string array from a frontmatter value (handles both inline and nested forms). */
function asStringArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.filter((v): v is string => typeof v === 'string');
  if (typeof val === 'object' && val !== null) return [];
  return [];
}

/** Extract refs from parsed frontmatter data (refs or x-lw-refs). */
function extractFrontmatterRefs(data: Record<string, unknown>): { nodes: string[]; views: string[] } {
  const refs = (data.refs ?? data['x-lw-refs']) as Record<string, unknown> | undefined;
  if (!refs || typeof refs !== 'object') return { nodes: [], views: [] };
  return {
    nodes: asStringArray(refs.nodes),
    views: asStringArray(refs.views),
  };
}

/** Extract the title from markdown (first # heading or frontmatter title). */
function extractTitle(body: string, data: Record<string, unknown>, fallback: string): string {
  if (typeof data.title === 'string' && data.title) return data.title;
  const heading = body.match(/^#\s+(.+)$/m);
  if (heading) return heading[1].trim();
  return fallback;
}

/** Check if a note is stale based on stale_after frontmatter. */
function isStale(data: Record<string, unknown>): boolean {
  const staleAfter = data.stale_after;
  if (typeof staleAfter !== 'string' || !staleAfter) return false;
  const date = new Date(staleAfter);
  if (Number.isNaN(date.getTime())) return false;
  return date.getTime() < Date.now();
}

async function listMarkdownFiles(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries.filter((e) => e.isFile() && e.name.endsWith('.md')).map((e) => join(dir, e.name)).sort();
  } catch {
    return [];
  }
}

/**
 * Build the docs reverse index from docs/adr/ and docs/notes/ under docsRoot.
 * Deterministic: same files produce the same index.
 */
export async function buildDocsIndex(docsRoot: string): Promise<DocsIndex> {
  const docs: DocEntry[] = [];

  for (const [subdir, kind] of [['adr', 'adr'], ['notes', 'note']] as const) {
    const dir = join(docsRoot, subdir);
    for (const filePath of await listMarkdownFiles(dir)) {
      try {
        const raw = await readFile(filePath, 'utf8');
        const { data, body } = parseFrontmatter(raw);
        const fmRefs = extractFrontmatterRefs(data);
        const wikiRefs = extractWikiRefs(body);
        const nodes = [...new Set([...fmRefs.nodes, ...wikiRefs.nodes])];
        const views = [...new Set([...fmRefs.views, ...wikiRefs.views])];
        const relPath = relative(docsRoot, filePath);
        docs.push({
          path: relPath,
          kind,
          title: extractTitle(body, data, relPath),
          ...(typeof data.status === 'string' ? { status: data.status } : {}),
          ...(kind === 'note' ? { stale: isStale(data) } : {}),
          nodes,
          views,
        });
      } catch {
        // Skip unreadable files.
      }
    }
  }

  const byNode = new Map<string, DocEntry[]>();
  const byView = new Map<string, DocEntry[]>();
  for (const doc of docs) {
    for (const nodeId of doc.nodes) {
      const list = byNode.get(nodeId) ?? [];
      list.push(doc);
      byNode.set(nodeId, list);
    }
    for (const viewId of doc.views) {
      const list = byView.get(viewId) ?? [];
      list.push(doc);
      byView.set(viewId, list);
    }
  }

  return { docs, byNode, byView };
}

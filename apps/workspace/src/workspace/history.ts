// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Save history (LW-FR-DAT-002 / LW-FR-REV-004): every successful save records who,
 * when and which identifiers it touched, plus a snapshot. Rolling back to a chosen
 * save restores a document that passes the current schema. The journal lives beside
 * the models in the workspace directory, so files alone are sufficient (DAT-008).
 */
import { appendFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadArchProject, stringifyArchProject, type ArchProject } from '@linked-workspace/arch-core';
import { modelFilePath } from './paths.js';

export type HistoryEntry = {
  seq: number;
  time: string;
  principal: string;
  elementIds: string[];
  relationIds: string[];
  /** L-07: change counts vs the previous snapshot (summary line in the UI). */
  diff?: {
    addedElements: number;
    changedElements: number;
    removedElements: number;
    addedRelations: number;
    changedRelations: number;
    removedRelations: number;
  };
};

function historyDir(archjsonDir: string, modelId: string): string | null {
  const path = modelFilePath(archjsonDir, modelId);
  if (!path) return null;
  return join(archjsonDir, '.history', modelId);
}

async function readJournal(dir: string): Promise<HistoryEntry[]> {
  try {
    const raw = await readFile(join(dir, 'journal.jsonl'), 'utf8');
    return raw
      .split('\n')
      .filter((l) => l.trim())
      .map((l) => JSON.parse(l) as HistoryEntry);
  } catch {
    return [];
  }
}

/** Append a history record and snapshot for a successful save. */
export async function appendHistory(
  archjsonDir: string,
  modelId: string,
  project: ArchProject,
  principal: string,
): Promise<HistoryEntry> {
  const dir = historyDir(archjsonDir, modelId);
  if (!dir) throw new Error(`Invalid model id: ${modelId}`);
  await mkdir(dir, { recursive: true });
  const prev = await readJournal(dir);
  const seq = prev.length > 0 ? prev[prev.length - 1]!.seq + 1 : 1;
  const entry: HistoryEntry = {
    seq,
    time: new Date().toISOString(),
    principal,
    elementIds: project.elements.map((e) => e.id),
    relationIds: project.relations.map((r) => r.id),
  };
  await mkdir(join(dir, 'snapshots'), { recursive: true });
  await writeFile(join(dir, 'snapshots', `${seq}.archjson`), stringifyArchProject(project), 'utf8');
  await appendFile(join(dir, 'journal.jsonl'), JSON.stringify(entry) + '\n', 'utf8');
  return entry;
}

function sigOf(v: Record<string, unknown>): string {
  const { id: _id, ...rest } = v;
  return JSON.stringify(rest);
}

function countDiff<T extends { id: string }>(
  prev: Map<string, T>,
  next: Map<string, T>,
): { added: number; changed: number; removed: number } {
  let added = 0;
  let changed = 0;
  let removed = 0;
  for (const [id, nv] of next) {
    const pv = prev.get(id);
    if (!pv) added++;
    else if (sigOf(pv as unknown as Record<string, unknown>) !== sigOf(nv as unknown as Record<string, unknown>)) changed++;
  }
  for (const id of prev.keys()) if (!next.has(id)) removed++;
  return { added, changed, removed };
}

/** Plain journal listing (kept for existing callers/tests). */
export async function listHistory(archjsonDir: string, modelId: string): Promise<HistoryEntry[]> {
  const dir = historyDir(archjsonDir, modelId);
  if (!dir) return [];
  return readJournal(dir);
}

/** L-07: journal entries enriched with per-entry diff counts vs the previous snapshot. */
export async function listHistoryWithDiffs(
  archjsonDir: string,
  modelId: string,
): Promise<HistoryEntry[]> {
  const dir = historyDir(archjsonDir, modelId);
  if (!dir) return [];
  const entries = await readJournal(dir);
  const out: HistoryEntry[] = [];
  let prevProject: ArchProject | null = null;
  for (const e of entries.sort((a, b) => a.seq - b.seq)) {
    try {
      const project = await readSnapshot(archjsonDir, modelId, e.seq);
      if (prevProject) {
        const de = countDiff(
          new Map(prevProject.elements.map((x) => [x.id, x])),
          new Map(project.elements.map((x) => [x.id, x])),
        );
        const dr = countDiff(
          new Map(prevProject.relations.map((x) => [x.id, x])),
          new Map(project.relations.map((x) => [x.id, x])),
        );
        out.push({
          ...e,
          diff: {
            addedElements: de.added,
            changedElements: de.changed,
            removedElements: de.removed,
            addedRelations: dr.added,
            changedRelations: dr.changed,
            removedRelations: dr.removed,
          },
        });
      } else {
        out.push({
          ...e,
          diff: {
            addedElements: project.elements.length,
            changedElements: 0,
            removedElements: 0,
            addedRelations: project.relations.length,
            changedRelations: 0,
            removedRelations: 0,
          },
        });
      }
      prevProject = project;
    } catch {
      out.push(e); // snapshot unreadable — entry without diff
    }
  }
  return out;
}

/** Read one snapshot by seq. Throws ENOENT-style error when missing (→ 404). */
export async function readSnapshot(
  archjsonDir: string,
  modelId: string,
  seq: number,
): Promise<ArchProject> {
  const dir = historyDir(archjsonDir, modelId);
  if (!dir) throw new Error(`Invalid model id: ${modelId}`);
  if (!Number.isInteger(seq) || seq < 1) throw new Error(`Invalid seq: ${seq}`);
  const raw = await readFile(join(dir, 'snapshots', `${seq}.archjson`), 'utf8');
  return loadArchProject(raw);
}

/** Restore a saved snapshot; the restored document passes the current schema. */
export async function rollbackTo(
  archjsonDir: string,
  modelId: string,
  seq: number,
): Promise<ArchProject> {
  const dir = historyDir(archjsonDir, modelId);
  if (!dir) throw new Error(`Invalid model id: ${modelId}`);
  const raw = await readFile(join(dir, 'snapshots', `${seq}.archjson`), 'utf8');
  const project = loadArchProject(raw);
  const path = modelFilePath(archjsonDir, modelId);
  if (!path) throw new Error(`Invalid model id: ${modelId}`);
  await writeFile(path, stringifyArchProject(project), 'utf8');
  return project;
}

/** List snapshot seqs available for a model (used by tests / UI). */
export async function listSnapshots(archjsonDir: string, modelId: string): Promise<number[]> {
  const dir = historyDir(archjsonDir, modelId);
  if (!dir) return [];
  try {
    const entries = await readdir(join(dir, 'snapshots'));
    return entries
      .filter((n) => n.endsWith('.archjson'))
      .map((n) => Number.parseInt(n, 10))
      .filter((n) => Number.isFinite(n))
      .sort((a, b) => a - b);
  } catch {
    return [];
  }
}

// SPDX-License-Identifier: AGPL-3.0-only
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import {
  loadArchProject,
  stringifyArchProject,
  type ArchProject,
} from '@linked-workspace/arch-core';
import { modelFilePath } from './paths.js';
import { appendHistory } from './history.js';

export type ModelListItem = {
  id: string;
  name: string;
  views: { id: string; name: string }[];
};

export async function listModels(archjsonDir: string): Promise<ModelListItem[]> {
  let entries: string[];
  try {
    entries = await readdir(archjsonDir);
  } catch {
    return [];
  }
  const out: ModelListItem[] = [];
  for (const name of entries.sort()) {
    if (!name.endsWith('.archjson')) continue;
    const id = basename(name, '.archjson');
    const path = modelFilePath(archjsonDir, id);
    if (!path) continue;
    try {
      const project = loadArchProject(await readFile(path, 'utf8'));
      out.push({
        id,
        name: project.name,
        views: project.views.map((v) => ({ id: v.id, name: v.name })),
      });
    } catch {
      out.push({ id, name: id, views: [] });
    }
  }
  return out;
}

export async function readModel(archjsonDir: string, modelId: string): Promise<ArchProject | null> {
  const path = modelFilePath(archjsonDir, modelId);
  if (!path) return null;
  try {
    return loadArchProject(await readFile(path, 'utf8'));
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code === 'ENOENT') return null;
    throw e;
  }
}

export async function writeModel(
  archjsonDir: string,
  modelId: string,
  project: ArchProject,
  principalId = 'local',
): Promise<void> {
  const path = modelFilePath(archjsonDir, modelId);
  if (!path) throw new Error(`Invalid model id: ${modelId}`);
  await writeFile(path, stringifyArchProject(project), 'utf8');
  await appendHistory(archjsonDir, modelId, project, principalId);
}

// SPDX-License-Identifier: AGPL-3.0-only
import type { Doc as YDoc } from 'yjs';
import {
  archProjectFromYDoc,
  ensureDocShape,
  mergeCompositesFromArchProject,
  replaceProjectInYDoc,
} from '@linked-workspace/arch-collab';
import { readModel, writeModel } from './models.js';

/** True when the Y.Doc has no semantic elements (empty / fresh room). */
export function yDocLooksEmpty(ydoc: YDoc): boolean {
  ensureDocShape(ydoc);
  try {
    const project = archProjectFromYDoc(ydoc);
    return project.elements.length === 0 && project.relations.length === 0;
  } catch {
    return true;
  }
}

/**
 * If the room Y.Doc is empty and `archjsonDir/<room>.archjson` exists, load it.
 * Returns true when hydration wrote into the doc.
 */
export async function hydrateRoomFromDisk(
  ydoc: YDoc,
  archjsonDir: string,
  room: string,
): Promise<boolean> {
  const project = await readModel(archjsonDir, room);
  if (!project) return false;
  if (yDocLooksEmpty(ydoc)) {
    replaceProjectInYDoc(ydoc, project);
    return true;
  }
  mergeCompositesFromArchProject(ydoc, project);
  return false;
}

/** Persist the current Y.Doc ArchProject to `archjsonDir/<room>.archjson`. */
export async function saveRoomToDisk(
  ydoc: YDoc,
  archjsonDir: string,
  room: string,
  principalId = 'local',
): Promise<void> {
  ensureDocShape(ydoc);
  const project = archProjectFromYDoc(ydoc);
  await writeModel(archjsonDir, room, project, principalId);
}

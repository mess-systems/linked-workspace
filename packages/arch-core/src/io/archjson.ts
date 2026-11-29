// SPDX-License-Identifier: AGPL-3.0-only
import { readFile, writeFile } from 'node:fs/promises';
import { loadArchProject } from '../schema/load.js';
import { stringifyArchProject, type ArchProject } from '../schema/arch-project.js';

/** Loads canonical v2 `.archjson` as `ArchProject`. */
export async function readArchProjectFile(path: string): Promise<ArchProject> {
  const raw = await readFile(path, 'utf8');
  return loadArchProject(raw);
}

/** Writes canonical v2 `.archjson` from `ArchProject`. */
export async function writeArchProjectFile(path: string, project: ArchProject): Promise<void> {
  await writeFile(path, stringifyArchProject(project), 'utf8');
}

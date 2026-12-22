// SPDX-License-Identifier: AGPL-3.0-only
import type { ArchProject } from '../arch-project.js';
import { parseArchProjectValue } from '../arch-project.js';

/** Load an `.archjson` document (the single `ArchProject` format). */
export function loadArchProject(raw: string, _projectName?: string): ArchProject {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new Error('Invalid JSON in .archjson');
  }
  return loadArchProjectValue(parsed);
}

export function loadArchProjectValue(value: unknown, _projectName?: string): ArchProject {
  if (typeof value !== 'object' || value === null) {
    throw new Error('Invalid .archjson: expected an object');
  }
  return parseArchProjectValue(value);
}

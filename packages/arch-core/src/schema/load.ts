// SPDX-License-Identifier: AGPL-3.0-only
import type { ArchProject } from './arch-project.js';
import { ARCH_PROJECT_VERSION, parseArchProjectValue } from './arch-project.js';

/**
 * Loads `.archjson` **v2 only** (`ArchProject`). Version 1 documents are no longer supported.
 */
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
  if (typeof value !== 'object' || value === null || !('version' in value)) {
    throw new Error('Invalid .archjson: missing version');
  }
  const version = (value as { version?: unknown }).version;
  if (version === ARCH_PROJECT_VERSION) {
    return parseArchProjectValue(value);
  }
  if (version === 1) {
    throw new Error(
      'Unsupported .archjson version: 1 (legacy DiagramSpec). Convert to v2 ArchProject or remove version key from file.',
    );
  }
  throw new Error(`Unsupported .archjson version: ${String(version)}`);
}

/** Wire format is v2 only. */
export function detectArchJsonVersion(value: unknown): 2 {
  if (typeof value !== 'object' || value === null || !('version' in value)) {
    throw new Error('Invalid .archjson: missing version');
  }
  const version = (value as { version?: unknown }).version;
  if (version === 2) return 2;
  throw new Error(`Expected .archjson version 2, got: ${String(version)}`);
}

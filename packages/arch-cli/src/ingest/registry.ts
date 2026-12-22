// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-034 Pillar 3 (AC-9): adapter registry.
 * Maps adapter names to implementations so new adapters plug in with zero
 * core changes.
 */
import type { IngestAdapter } from './adapter.js';
import { composeAdapter } from './adapters/compose.js';
import { k8sAdapter } from './adapters/k8s.js';
import { lineageAdapter } from './adapters/lineage.js';

const registry = new Map<string, IngestAdapter>();

export function registerAdapter(adapter: IngestAdapter): void {
  registry.set(adapter.name, adapter);
}

export function getAdapter(name: string): IngestAdapter | undefined {
  return registry.get(name);
}

export function listAdapters(): string[] {
  return [...registry.keys()].sort();
}

// Register built-in adapters.
registerAdapter(composeAdapter);
registerAdapter(k8sAdapter);
registerAdapter(lineageAdapter);

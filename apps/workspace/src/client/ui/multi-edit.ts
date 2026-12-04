// SPDX-License-Identifier: AGPL-3.0-only
/**
 * L-06 multi-edit core: apply one view-node patch to many selected targets in
 * a SINGLE Yjs transaction (one undo step). Pure Yjs — no DOM — so it is
 * unit-testable in node.
 */
import * as Y from 'yjs';
import type { ViewNode } from '@linked-workspace/arch-core';
import {
  patchViewCompositeSymbol,
  upsertViewNodePatchInTimeLayer,
} from '@linked-workspace/arch-collab';

export type SelectionPatchTarget = {
  /** Semantic element id for regular nodes. */
  elementId?: string;
  /** View composite id for grouping frames (patchViewCompositeSymbol). */
  compositeId?: string;
};

/**
 * Apply `patch` to every target inside one `ydoc.transact` — one undo step.
 * Unknown targets are skipped silently (they may belong to another view).
 */
export function applyPatchToSelection(
  ydoc: Y.Doc,
  viewId: string,
  layerId: string,
  targets: SelectionPatchTarget[],
  patch: Partial<ViewNode>,
): void {
  if (targets.length === 0) return;
  ydoc.transact(() => {
    for (const t of targets) {
      if (t.compositeId) {
        patchViewCompositeSymbol(ydoc, viewId, t.compositeId, {
          ...(patch.kind !== undefined ? { kind: patch.kind as never } : {}),
          ...(patch.fill !== undefined ? { fill: patch.fill } : {}),
          ...(patch.stroke !== undefined ? { stroke: patch.stroke } : {}),
        });
      } else if (t.elementId) {
        upsertViewNodePatchInTimeLayer(ydoc, layerId, viewId, t.elementId, patch);
      }
    }
  });
}

/** Distinct values of a field across selected nodes; length > 1 means "mixed". */
export function mixedField<T>(values: (T | undefined)[]): T | undefined {
  const uniq = new Set(values.map((v) => v ?? null));
  if (uniq.size !== 1) return undefined; // mixed (or all undefined)
  return values[0];
}

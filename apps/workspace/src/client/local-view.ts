// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Local (per-client) active-view state. The active view is NOT written to the
 * shared Y.Doc `meta` — every client keeps its own activeViewId, so switching
 * views on one client never changes the view (or viewport) of another client.
 */
export interface LocalViewState {
  activeViewId: string;
}

export function createLocalViewState(initial = 'default'): LocalViewState {
  return { activeViewId: initial };
}

/**
 * Switch the local active view. Unknown ids and no-op switches are rejected
 * (returns false, state unchanged). Purely local: touches no Y.Doc.
 */
export function selectViewLocal(
  state: LocalViewState,
  viewId: string,
  knownViewIds: readonly string[],
): boolean {
  if (viewId === state.activeViewId || !knownViewIds.includes(viewId)) return false;
  state.activeViewId = viewId;
  return true;
}

/** Keep the local active view valid when the shared view list changes (e.g. a view was deleted). */
export function reconcileLocalView(state: LocalViewState, knownViewIds: readonly string[]): void {
  if (!knownViewIds.includes(state.activeViewId)) {
    state.activeViewId = knownViewIds[0] ?? 'default';
  }
}

// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-033 P1/B1+B4: proposal preview override (issue #125, AC-4, AC-5).
 *
 * When a person selects a pending proposal in the review panel, the resolved
 * ArchProject (from GET /api/models/:id/proposals/:pid/preview) is rendered
 * on the main canvas as a read-only preview override. The live Yjs document
 * is never mutated: deselecting simply clears the override and the next
 * render pass restores the live canvas from the shared payload.
 *
 * Follows the same specOverride pattern as the timeline lens (lw-chg-031):
 * the render path in collab-app.ts checks proposalPreview.specOverride()
 * before falling through to the shared payload.
 */
import type { ArchProject, RenderView } from '@linked-workspace/arch-core';
import { resolveRenderModel } from '@linked-workspace/arch-render';
import { diagramRenderPayloadFromYDoc } from '@linked-workspace/arch-collab';
import type { CollabContext } from './context.js';
import { applyRenderView } from './editor-state.js';

export type ProposalPreviewPayload = {
  spec: RenderView;
  ghostUnderlay: null;
  positionGhosts: [];
};

/** Proposal preview API shared through CollabContext (read by the render path). */
export interface ProposalPreviewApi {
  /** True while a proposal preview override is active. */
  readonly active: boolean;
  /** The proposal id being previewed, or null. */
  readonly proposalId: string | null;
  /** The resolved view ids of the previewed proposal. */
  readonly viewIds: string[];
  /** The currently displayed view id within the preview. */
  readonly activeViewId: string | null;
  /** Local preview payload while active; null when the shared state shows. */
  specOverride: () => ProposalPreviewPayload | null;
  /** Activate the preview for a resolved proposal project. */
  enter: (proposalId: string, project: ArchProject, viewIds: string[]) => void;
  /** Switch the displayed view within the preview. */
  setView: (viewId: string) => void;
  /** Leave the preview and return the canvas to the live shared state. */
  exit: () => boolean;
}

export function installProposalPreview(collab: CollabContext): ProposalPreviewApi {
  const { ui } = collab;

  let activeProposalId: string | null = null;
  let previewProject: ArchProject | null = null;
  let previewViewIds: string[] = [];
  let previewActiveViewId: string | null = null;

  function specOverride(): ProposalPreviewPayload | null {
    if (!activeProposalId || !previewProject) return null;
    const viewId = previewActiveViewId ?? previewViewIds[0];
    if (!viewId) return null;
    try {
      const spec = resolveRenderModel(previewProject, viewId);
      return { spec, ghostUnderlay: null, positionGhosts: [] };
    } catch {
      return null;
    }
  }

  /**
   * Push the current override (or the live Yjs state when no override) into
   * ui.spec via the render boundary, then mark dirty. Without this the render
   * loop keeps drawing the previous ui.spec even though ui.dirty is set.
   */
  function applyCurrentSpec(): void {
    const override = specOverride();
    if (override) {
      applyRenderView(ui, {
        nodes: Array.isArray(override.spec.nodes) ? override.spec.nodes : [],
        edges: Array.isArray(override.spec.edges) ? override.spec.edges : [],
      });
      ui.ghostUnderlay = null;
      ui.positionGhosts = [];
    } else {
      // No override: restore the live canvas from the shared Yjs document.
      try {
        const payload = diagramRenderPayloadFromYDoc(collab.ydoc, ui.activeViewId);
        applyRenderView(ui, payload.spec);
        ui.ghostUnderlay = payload.ghostUnderlay;
        ui.positionGhosts = payload.positionGhosts;
      } catch {
        /* transient invalid state: the next doc update re-renders */
      }
    }
    ui.dirty = true;
  }

  function enter(proposalId: string, project: ArchProject, viewIds: string[]): void {
    activeProposalId = proposalId;
    previewProject = project;
    previewViewIds = viewIds;
    previewActiveViewId = viewIds[0] ?? null;
    applyCurrentSpec();
    collab.fitView();
    window.dispatchEvent(new CustomEvent('lw:proposal-preview-changed', { detail: { active: true, proposalId, viewIds, activeViewId: previewActiveViewId } }));
  }

  function setView(viewId: string): void {
    if (!previewViewIds.includes(viewId)) return;
    previewActiveViewId = viewId;
    applyCurrentSpec();
    collab.fitView();
    window.dispatchEvent(new CustomEvent('lw:proposal-preview-changed', { detail: { active: true, proposalId: activeProposalId, viewIds: previewViewIds, activeViewId: viewId } }));
  }

  function exit(): boolean {
    if (!activeProposalId) return false;
    activeProposalId = null;
    previewProject = null;
    previewViewIds = [];
    previewActiveViewId = null;
    applyCurrentSpec();
    collab.fitView();
    window.dispatchEvent(new CustomEvent('lw:proposal-preview-changed', { detail: { active: false } }));
    return true;
  }

  // Listen for preview requests from the proposals panel (installed from shell.ts,
  // separate from the collab app). The panel dispatches window events; this module
  // owns the preview state and the render-path override.
  window.addEventListener('lw:proposal-preview-enter', (e) => {
    const d = (e as CustomEvent<{ proposalId: string; project: ArchProject; viewIds: string[] }>).detail;
    if (d?.proposalId && d?.project && Array.isArray(d?.viewIds)) {
      enter(d.proposalId, d.project, d.viewIds);
    }
  });
  window.addEventListener('lw:proposal-preview-exit', () => {
    exit();
  });
  window.addEventListener('lw:proposal-preview-set-view', (e) => {
    const d = (e as CustomEvent<{ viewId: string }>).detail;
    if (d?.viewId) setView(d.viewId);
  });

  const api: ProposalPreviewApi = {
    get active() { return activeProposalId !== null; },
    get proposalId() { return activeProposalId; },
    get viewIds() { return [...previewViewIds]; },
    get activeViewId() { return previewActiveViewId; },
    specOverride,
    enter,
    setView,
    exit,
  };
  collab.proposalPreview = api;
  return api;
}

# lw-chg-026: consistent save/minimap state across room and view switches

## Why

Acceptance of lw-chg-025 on the review stand (2026-12-10, maintainer screenshots) exposed two
state-consistency bugs:

- Switching from a dirty room to another model leaves the top bar in an inconsistent state:
  the Save button shows the unsaved dot and plain label while the unsaved chip/chevron is gone
  (`modelSaved` false but divergence recomputed to 0 against the new room's baseline). The user
  cannot tell whether the new room has unsaved work.
- Switching to an empty view can leave the minimap painted with the previous view's nodes while
  the main canvas is empty (stale frame / spec not refreshed before the minimap render).

Both break the "never dead-end, always know what changed" promise of lw-chg-025.

## What

- On room open/switch: recompute baseline, divergence and `modelSaved` atomically for the new
  room; the chip/chevron/Save label always agree (Saved when clean; Unsaved: N when dirty;
  blocked reason when denied). No carry-over of the previous room's save state.
- On view switch: refresh `ui.spec` (and ghost underlay) before any repaint; the minimap hides
  for empty views and never shows a previous view's frame; main canvas and minimap always render
  the same spec revision.
- e2e: dirty room A -> room B chip agreement; empty view minimap hidden; back to non-empty view
  minimap matches; three viewports.

## Impact

- apps/workspace/src/client/collab-app.ts (room open path, selectView, renderMinimap triggers),
  e2e specs. No server or policy change.

## Traceability

- Requirements: LW-FR-EDT-009, LW-FR-REV-002.
- Issues: #88
- Design: none.
- Milestone: v0.3.0 (target).
- Status: approved
- Approval: approved by Pavel in chat on 2026-12-10 (acceptance bug report with screenshots);
  implementation Mistral Vibe, review Qwen.

## Out of scope

Base-layer write protection defaults (policy configuration, see lw-chg-022); divergence vs live
room doc (known limitation of 025, tracked separately).

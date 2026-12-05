# Design

## Context

The server already sends a read-only projection to clients without write access (LW-FR-COL-004, partial). The UI does not explain disabled actions. No Figma frame exists for this state.

## Goals / Non-Goals

**Goals:**

- Every write action is disabled in read-only mode and has an accessible name and a reason text.
- The status bar names the mode.

**Non-Goals:**

- Server-side policy changes.

## Decisions

- Design first: LW-UI-021 is drawn in Figma and reviewed before code starts. Until LW-UI-021 is ready-for-dev, this change stays blocked in docs/plan/NEXT.md.

## Risks / Trade-offs

- Many actions are spread across bars and menus; a single registry of write actions avoids missing one.

## Open Questions

These are not settled by LW-FR-EDT-009 or by a design. They must be answered before AC-1 to AC-3 can be verified end to end.

1. Which actions count as write actions? The requirement says "all". Candidates: toolbar and menu items, the context menu, keyboard shortcuts, dragging and resizing on the canvas, inline label editing, import, save. The maintainer decides the list; the registry of write actions then covers it.
2. How does a view enter read-only mode? Today the server sends a read-only projection to clients without write access (LW-FR-COL-004). Is there also a mode a user can switch on? Until this is answered the review stand cannot show the mode without a role simulation.
3. What does the reason text say, is it the same for every action, and how is it localised (en, ru, zh-CN)?
4. What does the status bar show (text only, or text and icon)? LW-UI-021 is expected to answer this.
5. Does a blocked shortcut give feedback (for example a toast)? The requirement says only that the action is unavailable and shows why.

## Figma

- LW-UI-021 Read-only mode: no frame yet (status in docs/design/index.yaml: exploring)

## Requirements

- LW-FR-EDT-009 (Must, v0.2)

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

## Figma

- LW-UI-021 Read-only mode: no frame yet (status in docs/design/index.yaml: exploring)

## Requirements

- LW-FR-EDT-009 (Must, v0.2)

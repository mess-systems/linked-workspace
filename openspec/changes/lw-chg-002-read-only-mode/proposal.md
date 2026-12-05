# Proposal

## Why

LW-FR-EDT-009 (Must, v0.2) requires a read-only mode in which every write action is unavailable and explains why. Today some buttons are disabled without write access, but there is no reason per action and no mode in the status bar. There is no design yet, so this change also pilots the path that starts in Figma.

## What Changes

- In read-only mode every write action is disabled and carries an accessible reason.
- The status bar names the mode.
- A new design LW-UI-021 is drawn in Figma before implementation.

## Capabilities

### New Capabilities

- `editor-read-only-mode`: how the editor presents and enforces read-only access in the UI.

### Modified Capabilities

## Impact

- Client UI of the workspace app (toolbar, menus, status bar). Server-side enforcement stays with LW-FR-COL-004.

## Traceability

- Status: proposed
- Requirements: LW-FR-EDT-009
- Design: LW-UI-021
- Milestone: v0.2.0
- Issues: none yet

# Proposal

## Why

The top bar shows Save, Import, Export and Agent as text only, while the Figma frames give them icons. Other text buttons in the frames carry icons that the app does not show. The icon set (Lucide, ISC) is approved in Figma node 46:1528, and the app already depends on `lucide`. `NOTICE` does not yet name Lucide.

## What Changes

- Icons from LW-UI-023 on the top bar: saved state with a check mark, Import with an upload arrow, Export with a download arrow and a menu chevron, Agent with a robot.
- Icons on the other text buttons that have an icon in a frame on the Figma page "UI states 2026-12-04".
- Icons are decorative; accessible names do not change.
- The top bar fits at 1024x640 in en, ru and zh-CN.
- `NOTICE` names Lucide with its ISC licence text.

Out of scope: Vendor cloud icons (issue #38); new buttons; layout changes beyond the icons.

Depends on (must be on `main` before this change starts): none.

## Capabilities

### New Capabilities

- `button-icons`: see `specs/button-icons/spec.md`.

### Modified Capabilities

## Impact

See `design.md` and `tasks.md`.

## Traceability

- Status: done
- Requirements: LW-FR-EDT-002
- Design: LW-UI-023
- Milestone: v0.2.0
- Issues: #37
- Approval: approved by the maintainer under his standing permission of 2026-12-06 (chat, for mess-systems/linked-workspace on that day). Merging this pull request records it. No Figma Dev Mode status was set for this change.
- Done: implemented in PR #46 (merged).

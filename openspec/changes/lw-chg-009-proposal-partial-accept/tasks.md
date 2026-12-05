# Tasks

No GitHub issue exists yet. Start only after `lw-chg-004-mcp-canvas-snapshot-act` has been accepted and LW-UI-022 includes the partial-accept controls, or after the maintainer agrees to extend the frame in this change.

## 1. Partial accept

- [ ] 1.1 Per-operation checkboxes and Accept selected in the review panel; dependents of an unselected `tempId` disabled with a reason (verified by AC-1)
- [ ] 1.2 Apply only the selected operations through the REV-002 path, re-validate, set state `partially-accepted`, audit both subjects (verified by AC-1)
- [ ] 1.3 Playwright e2e at three viewports, title carries `[lw-chg-009-proposal-partial-accept/AC-1]`

## 2. Close out

- [ ] 2.1 Fill the pull request template for AC-1
- [ ] 2.2 Update the coverage row of LW-FR-REV-007 in mess-systems/requirements

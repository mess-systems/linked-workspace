# Proposal

## Why

A person reviewing an MCP proposal may want to accept only some of the operations. That behavior was in the first draft of `lw-chg-004-mcp-canvas-snapshot-act` and of LW-FR-REV-005. The maintainer moved it out on 2026-12-05 so that change stays smaller. LW-FR-REV-007 is the requirement. It depends on the review panel and the proposal store of `lw-chg-004`.

## What Changes

- The review panel of LW-UI-022 gains per-operation checkboxes and an Accept selected action.
- An operation that refers to an element created by an unselected operation cannot be selected, with a reason shown.
- Accepting the selected operations applies only those operations, re-validates, and records both subjects in the audit log. The proposal state becomes `partially-accepted`.

Out of scope: changing `canvas_snapshot` or `canvas_act`; collectors; the MCP App.

Estimate: about one day, after `lw-chg-004` has shipped and LW-UI-022 includes the controls (or is extended).

## Capabilities

### New Capabilities

### Modified Capabilities

- `proposal-review`: add partial accept of a proposal that arrived over MCP.

## Impact

- Client: review panel (checkboxes, Accept selected, disabled dependents).
- Server: apply path accepts a list of operation indexes; proposal state `partially-accepted`.
- Tests: Playwright e2e for AC-1.

## Traceability

- Status: proposed
- Requirements: LW-FR-REV-007
- Design: LW-UI-022
- Milestone: v0.2.0
- Issues: none yet

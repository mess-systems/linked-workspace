# Design

## Context

The 2026-12-06 run needed source reading for things a page should state: the preview is throwaway, the built-in Agent is off, how to connect at revision 2026-07-28, and what a full workflow looks like. Nothing proves in CI that the agent-facing surface still renders a known model.

## Goals / Non-Goals

**Goals:**

- `docs/agents.md`: recipes for connect (HTTP and stdio), list and read, validate, act, review, create a model, verify with a rendered PNG, error codes.
- README MCP section: the preview data directory is throwaway, and how to keep a workspace.
- With `llm: off`, the Agent button opens the not-configured state (LW-UI-005) that says which settings to provide and links to the docs.
- `render_png` MCP tool for one view.
- Conformance fixture: a golden `.archjson` and a golden PNG rendered in CI with a diff threshold.
- `--json` output for `validate:archjson`, `render:fixture` and `export:*`.

**Non-Goals:**

- A new docs site; translations of `docs/agents.md` (the repository is English-only). The proposal count badge already shipped in lw-chg-004.

## Decisions

- A docs test lists the tools from `tools/list` and fails if a tool name is missing from `docs/agents.md`.
- Golden PNG diff threshold: start with the threshold the existing render tests use; do not raise it to pass.
- `--json` output is one JSON object per run with `ok`, `errors` (lw-chg-010 shape) and command-specific fields; document each command's fields in the README.
- The Agent button behaviour follows LW-UI-005; no new frame.

## Risks / Trade-offs

- Scope creep into neighbouring changes of the same epic. Keep to the scenarios; put anything else in the report as a follow-up.

## Figma

- LW-UI-005 Agent dock: not configured (https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=39-417), already implemented; reused for the `llm: off` case.

## Requirements

- LW-FR-AGT-005
- LW-FR-AGT-001
- LW-FR-AGT-017

## Open Questions

None. If implementation needs a decision that is not here, record it in `DECISIONS-NIGHT.md` and in the report.

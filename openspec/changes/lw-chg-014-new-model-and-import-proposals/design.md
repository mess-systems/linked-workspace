# Design

## Context

An agent asked to create a model has no compliant path: the 2026-12-06 run used a direct whole-document `PUT`. A whole model (98 operations for the WordPress fixture, more for a real landing zone) cannot be proposed atomically under the 200-operation cap and one base revision.

## Goals / Non-Goals

**Goals:**

- `model_create` MCP tool: input `{name, templateId? | archjson, reason, source, confidence?}`; output a proposal, never a model.
- Import proposal: a whole `.archjson` document as one proposal against one base revision, with a diff summary and a preview, not limited by the operation cap; bounded by a size limit.
- The review panel shows both kinds as in LW-UI-024: title "New model: <name>" or "Import: whole model" and a summary of added, changed and removed elements, relations and views.
- Template instantiate over HTTP by an `agent` principal becomes a `model_create` proposal.

**Non-Goals:**

- Partial accept (lw-chg-009); per-element diff view beyond counts; collectors.

## Decisions

- A proposal gets `kind`: `operations` (lw-chg-004), `model_create` or `import`. Storage stays `.proposals/<modelId>/`; for `model_create` the model id is the target id computed by the lw-chg-010 rule at proposal time, and the name is checked for duplicates then and again at accept.
- Import proposal tool: `canvas_import` with `{modelId, baseRevision, archjson, reason, source, confidence?}`. Size limit: deployment parameter `LW_IMPORT_MAX_BYTES`, default 5 MB; over the limit returns `TOO_LARGE` naming the limit.
- Diff summary: counts of added, changed and removed elements, relations and views, by id. Store it with the proposal.
- Accept of `model_create` writes the new model through the lw-chg-012 write path, adds it to navigation and opens nothing by itself; the panel offers "Open". Accept of `import` replaces the model through the same path. Reject changes nothing.
- Only a human principal accepts (lw-chg-004 AC-12 and lw-chg-012).
- UI strings in en, ru and zh-CN. Follow LW-UI-024 for layout; reuse the existing panel components.

## Risks / Trade-offs

- Scope creep into neighbouring changes of the same epic. Keep to the scenarios; put anything else in the report as a follow-up.

## Figma

- LW-UI-024 Proposal review: new model (https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=91-2642) and import (https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=91-2782). Built from LW-UI-022; the panel layout is unchanged, only the title, the meta line and the summary rows differ.

## Requirements

- LW-FR-AGT-018
- LW-FR-AGT-021

## Open Questions

None. If implementation needs a decision that is not here, record it in `DECISIONS-NIGHT.md` and in the report.

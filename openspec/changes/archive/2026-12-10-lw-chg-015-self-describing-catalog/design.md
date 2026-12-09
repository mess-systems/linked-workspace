# Design

## Context

The catalog is a list of type names. In the 2026-12-06 run the agent learned property keys such as `cloud.kind` by reading a template, guessed legal relations and computed node sizes by hand.

## Goals / Non-Goals

**Goals:**

- Catalog entries carry label, layer, allowed relations with direction, required and optional property keys with allowed values, default node size and one example.
- `describe_type` MCP tool; `canvas_snapshot` returns a compact catalog and points to `describe_type`.
- A property registry validates known vocabularies (`cloud.kind`, `cloud.tier`, `cloud.engine` and the others the templates use).
- Default sizes from the catalog are used by `place` and `auto_layout` (lw-chg-011).

**Non-Goals:**

- New element types; UI changes beyond using default sizes; translations of catalog labels (labels are English, UI translations stay where they are).

## Decisions

- The catalog stays in `metamodel/`. Add the metadata next to the type list there, in one file per concern if that keeps the files readable. Record the layout in `DECISIONS-NIGHT.md`.
- Default sizes are chosen so that a title of 24 characters and one property line fit at zoom 100 percent without `TITLE_CLIPPED` (lw-chg-011 measurement).
- Unknown values of a registered property are rejected with `VALIDATION_FAILED` and `details.allowed`. Unregistered property keys stay free.
- The docs say the registry is the single place to add a cloud kind.

## Risks / Trade-offs

- Scope creep into neighbouring changes of the same epic. Keep to the scenarios; put anything else in the report as a follow-up.

## Figma

- No new frame.

## Requirements

- LW-FR-AGT-020

## Open Questions

None. If implementation needs a decision that is not here, record it in `DECISIONS-NIGHT.md` and in the report.

# Design

## Context

Node and edge popovers (LW-UI-001, LW-UI-002) already edit some fields. The inspector dock tab is a placeholder. The type list comes from the catalog (LW-FR-META-002).

## Goals / Non-Goals

**Goals:**

- Cover every field named in LW-FR-EDT-006 for one selected element or relation.
- Implement the multi-selection panel shown in LW-UI-004.

**Non-Goals:**

- New model fields or schema changes.
- Read-only behaviour of the inspector (covered by `lw-chg-002-read-only-mode`).

## Decisions

- The inspector writes through the same write path as the popovers, so undo and collaboration behave the same (LW-FR-EDT-005, LW-FR-COL-003).
- The type field offers only catalog types; free text is not accepted.

## Risks / Trade-offs

- Two editing surfaces (popover and dock) for the same fields can conflict with "one action, one place" (LW-FR-EDT-002). The pull request must state which surface owns which action.

## Figma

- LW-UI-004 Multi-edit and single inspector: https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=37-436 (status in docs/design/index.yaml: in-review)

## Requirements

- LW-FR-EDT-006 (Should, v0.2)

## Open Questions

These are gaps in the approved text, not new decisions. Implementation must not invent answers; record the choice in the pull request.

1. Which editing surface owns which action when both the popover and the inspector can change the same field (see Risks / Trade-offs).
2. How the type field is presented: a list of catalog types only, or a field that rejects a value after the user enters it. The design says the field offers only catalog types and that free text is not accepted; the existing scenario still says the user "enters" a type.
3. How mixed values are labelled in the multi-selection panel (the wording and layout are in LW-UI-004).
4. What happens when the user edits a field that is mixed across the selection: whether the new value is written to every selected object is not stated.
5. How labels and properties are edited (add, remove, empty values). The requirement only says that those fields are edited and stored.

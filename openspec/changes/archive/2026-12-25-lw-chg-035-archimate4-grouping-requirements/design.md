# Model and review boundaries

Use a single build-time catalog import. Derive the validation enums and palette from
its keys. Keep domain colours and geometry in presentation. The offline conversion
rewrites baseline and time-layer types before validation. Preserve IDs and layouts.

Store memberIds on GROUPING as approved. A composition may have a different meaning
and should not change requirement inheritance. Check references and cycles before applying
a proposal. Walk parent groups once, accumulating sources per requirement ID. Resolve
containers from placements without storing inferred geometry in the model.

Resolve package files on the CLI side. MCP receives package data, never arbitrary server
paths. Match by requirementId and compute a proposal against the current model. Reject
unresolved references before submission. Use the existing scan and human review boundary.
Keep traversal read-only and share it between impact analysis and neighbourhood views.

## Figma

[inspector](https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=37-436),
  [type list](https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=40-932)
  and [review panel](https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=74-3317).

## Approved decisions

- Use `memberIds` on `GROUPING`. This keeps membership distinct from independent
  `COMPOSITION` relations and avoids adding synthetic edges to impact analysis.
- Keep `DOMAIN_AGGREGATE` as a product view symbol, as listed in phase 1.
- Resolve catalog and profiles from a local checkout or pinned release, with a separate
  input for project adoption. This lets the process catalog live in a separate repository.

## Traceability

- Status: approved
- Approval: Maintainer approved all four phases and the three decisions in chat on 2026-12-25.
- Requirements: LW-FR-META-001, LW-FR-META-002, LW-FR-META-003, LW-FR-MDL-002, LW-FR-MDL-003, LW-FR-MDL-006, LW-FR-MDL-007, LW-FR-MDL-008, LW-FR-EDT-001, LW-FR-EDT-006, LW-FR-RND-001, LW-FR-RND-011, LW-FR-DAT-004, LW-FR-DAT-009, LW-FR-AGT-005, LW-FR-AGT-006, LW-FR-AGT-012, LW-FR-AGT-015, LW-FR-AGT-020, LW-FR-AGT-022, LW-FR-REV-002, LW-FR-REV-005, LW-FR-I18N-001, LW-NFR-SEC-009
- Design: LW-UI-004, LW-UI-013, LW-UI-022
- Milestone: none
- Issues: #135

LW-UI-004, LW-UI-013 and LW-UI-022 are existing surfaces. No new frame specified.

## Requirements

LW-FR-META-001, LW-FR-META-002, LW-FR-META-003, LW-FR-MDL-002, LW-FR-MDL-003, LW-FR-MDL-006, LW-FR-MDL-007, LW-FR-MDL-008, LW-FR-EDT-001, LW-FR-EDT-006, LW-FR-RND-001, LW-FR-RND-011, LW-FR-DAT-004, LW-FR-DAT-009, LW-FR-AGT-005, LW-FR-AGT-006, LW-FR-AGT-012, LW-FR-AGT-015, LW-FR-AGT-020, LW-FR-AGT-022, LW-FR-REV-002, LW-FR-REV-005, LW-FR-I18N-001, LW-NFR-SEC-009

## Open Questions

None. The maintainer settled membership, the aggregate symbol and package locations.

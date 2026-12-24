# Proposal for modular requirements and cross-view navigation

## Why

Today the Secrets management pilot fails validation, and a group drawn on one view cannot
tell a reviewer which requirements apply to a system on another view. After [#135](https://github.com/mess-systems/linked-workspace/issues/135),
a reviewer can open the pilot, trace a requirement to its source module and grouping, and
follow dependencies across the model.

Size: L. One change in four phases, with the issue's acceptance ranges below.

## What Changes

1. **BREAKING** (AC-1.1 to AC-1.5). Replace the 3.2 catalog with the
   ArchiMate 4 Specification (C260) vocabulary selected
   in #135. Ship names, domains and labels only. Use one catalog setting and loader for
   validation, the palette, snapshots and `describe_type`. Support all eight domains,
   `SPECIALIZATION`, optional string multiplicities at both ends and distinct structure and
   behaviour shapes. Provide a one-time migration for stored models and fixtures. Report
   removed types by name on validation and ship no runtime aliases. Validate and render the
   pilot's motivation, solution, grouping and roadmap views.
2. **BREAKING** (AC-2.1 to AC-2.4). Migrate view-local grouping frames to model elements.
   Show containers wherever a grouping or its members appear. Reject cycles with a
   structured error. Attach requirements (including constraints) and principles by
   `AGGREGATION`. Compute the union across direct attachments and all ancestor groups
   without copying requirements. Show each source group and module in the inspector
   and return the same result through read-only MCP. Agent edits require human review.
3. **Requirement modules** (AC-3.1 to AC-3.4). Let CLI and MCP users propose a set or class
   from [mess-systems/requirements](https://github.com/mess-systems/requirements) for a
   grouping or individual elements. Resolve includes and project adoption. Retain IDs,
   links, titles, levels and statuses while leaving the text upstream. Show inherited,
   refined and waived entries with refinement references or waiver reason, owner and
   review date. Report missing IDs before import. Scan imported content for secrets and
   preview additions and updates on import and re-import before human acceptance.
4. **Navigation and follow-ups to #133** (AC-4.1 to AC-4.5). From the canvas or a focused
   Ctrl+F result, jump to any containing view, generate a neighbourhood by depth and
   relation type, and inspect model-wide impact using the existing traversal. Scan operation
   names, allowing ordinary names and returning `SECRET_DETECTED` without storing a proposal
   or echoing the value on a match. Add `mess-arch ingest --server` to submit a pending
   proposal through the same checks. Preserve file output when the option is absent.

## Capabilities

This proposal-only draft has no capability deltas. The lists below describe the scope after
approval. Remove `skip_specs: true` from `.openspec.yaml` when adding the delta specs.

### New Capabilities

- `semantic-grouping` covers model membership, nesting, attachments and effective requirements.
- `requirement-modules` covers package resolution, adoption, binding and update proposals.
- `cross-view-navigation` covers view discovery, focus and neighbourhood generation.

### Modified Capabilities

- `type-catalog` and `canvas-rendering` share the selected vocabulary, domain defaults and
  container rendering order (groups, edges, remaining nodes).
- `editor-inspector` and `mcp-canvas-server` expose effective requirements and their sources.
- `impact-analysis` supplies model-wide connections with view context.
- `proposal-review` displays module changes and pending ingest submissions.
- `secret-scan-gate` and `ingestion-pipeline` cover operation names, imports and submission.

## Impact

- Update `metamodel/`, `schemas/archjson/1.json`, the core, renderers, CLI, workspace,
  MCP operations, fixtures and tests together. Keep view geometry independent of membership.
  Use the live model for reads, diffs and previews. Localize new UI in en, ru and zh-CN.
- Update `metamodel/README.md`, `schemas/README.md`, `docs/ARCH-DIAGRAM-MODEL-FOR-AI.md`
  and `docs/agents.md`. Include migration instructions and MCP tool coverage.
- Existing UI references are the [inspector](https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=37-436),
  [type list](https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=40-932)
  and [review panel](https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=74-3317).

## Decisions requested

- Use `memberIds` on `GROUPING`? This keeps membership distinct from independent
  `COMPOSITION` relations and avoids adding synthetic edges to impact analysis.
- Keep `DOMAIN_AGGREGATE` as a product view symbol, as listed in phase 1?
- Resolve catalog and profiles from a local checkout or pinned release, with a separate
  input for project adoption? This lets the process catalog live in a separate repository.

## Traceability

- Status: proposed
- Requirements: LW-FR-META-001, LW-FR-META-002, LW-FR-META-003, LW-FR-MDL-002, LW-FR-MDL-003, LW-FR-MDL-006, LW-FR-MDL-007, LW-FR-MDL-008, LW-FR-EDT-001, LW-FR-EDT-006, LW-FR-RND-001, LW-FR-RND-011, LW-FR-DAT-004, LW-FR-DAT-009, LW-FR-AGT-005, LW-FR-AGT-006, LW-FR-AGT-012, LW-FR-AGT-015, LW-FR-AGT-020, LW-FR-AGT-022, LW-FR-REV-002, LW-FR-REV-005, LW-FR-I18N-001, LW-NFR-SEC-009
- Design: LW-UI-004, LW-UI-013, LW-UI-022
- Milestone: none
- Issues: #135

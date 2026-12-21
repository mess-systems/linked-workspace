---
status: "proposed"
date: 2026-12-21
decision-makers: maintainer
consulted: coding agents
informed: contributors and coding agents
---

# ADR-022. Presentation layer separation

## Context and Problem Statement

The way an architecture model looks must be changeable without changing the model. An Application Component stays an Application Component whether drawn red or blue, with or without an icon, as a rectangle or a card, in light or dark theme, with Elbow or Straight lines. Today the boundary between semantic model and presentation is half built: LW-FR-MDL-002 already says elements and relations carry no coordinates or sizes and that styling lives only in the view, and `archElementSchema` and `archRelationSchema` are clean. But presentation vocabulary (`NODE_KINDS`, `EDGE_FLOWS`, `EDGE_ROUTINGS`, `ArchIcon`, `DEFAULT_ASPECT_PRESENTATION`) sits in the semantic catalog module `arch-types.ts`; `viewNodeSchema` mixes layout (x, y, width, height) with style (kind, fill, stroke, icon); the renderer reads global theme singletons; and the editor works on a hybrid `RenderNode`/`RenderEdge` that combines semantic type, position, shape, and colours in one record. Presentation leaks into model and behaviour code. This ADR defines the target contract and the steps to reach it. Related: LW-FR-MDL-001, LW-FR-MDL-002, LW-FR-MDL-009, LW-FR-RND-001, ADR-006 (applied), ADR-016 (applied). OpenSpec change: `lw-chg-032-canvas-edges-palette-presentation`.

## Decision Drivers

* A person must be able to change how a model looks (theme, icon set, edge style, colour) without a single semantic byte (element type, relation type, name, id, properties) changing.
* An agent or MCP client must be able to choose a presentation profile without gaining the power to change the model.
* The renderer and router must be swappable: a new edge router or a new shape library must not require changes to the model or to behaviour code.
* The repository is public and open source; the boundary must be enforced by CI, not by convention alone.
* No legacy: no deprecated aliases, no compatibility shims (ADR-006).

## Considered Options

* Layered architecture with a named presentation profile (L0 model / L1 layout / L2 presentation / L3 renderer).
* Keep the current hybrid model and add a theme switcher on top.
* Move all styling into the semantic element record (styling as a first-class model property).

## Decision Outcome

Chosen option: "Layered architecture with a named presentation profile", because it is the only option that makes presentation independently swappable, testable, and enforceable by a boundary script.

### The target contract

- **L0 Model (semantic):** elements, relations, properties, time layers. Types come from the catalog. No import from presentation or layout.
- **L1 View layout:** which elements a view shows, positions, sizes, containers, ports and manual waypoints. Geometry only.
- **L2 Presentation profile:** a named, versioned-by-file set of rules mapping element type, aspect, tag or relation type to `NodeStyle` (shape, fill, stroke, icon, icon set, font) and `EdgeStyle` (colour, dash, width, arrowhead, routing style, corner radius, label style), plus the theme tokens. Rules are keyed by type first, aspect second, default last. A view selects a profile. The application ships at least two built-in profiles (the current brand look, and a plain look without icons) to prove swappability.
- **L3 Renderer and router:** receives a resolved presentation (`ResolvedNodeStyle`, `ResolvedEdgeStyle`) and an `EdgeRouter` strategy. No global theme, no reading of model fields for style.
- **Behaviour** (commands, write path, OPA policy, proposals, MCP and agent tools, model import and export) takes L0 and L1 types only and cannot import L2.

### Key decisions

1. **Profile location:** inside `.archjson`. Views reference a profile id; profiles are defined at project level under a `presentationProfiles` key. A separate sidecar file is rejected: it would create a second source of truth and complicate Yjs sync, import and export (ADR-006: one format).

2. **Existing overrides:** `presentationDefaults`, `aspectPresentation` and per-viewNode overrides are kept as per-view overrides on top of the profile. The resolution cascade becomes: per-viewNode override -> view `presentationDefaults` -> profile rule (type -> aspect -> default) -> built-in fallback. ADR-006 "no legacy" applies to format versions and deprecated aliases, not to a legitimate override mechanism.

3. **`flow` is semantic:** `flow` (read, write, control, data, async, feedback) is a semantic property of a relation type and stays in `ARCH_RELATION_TYPES`. The arrowhead style that renders a flow value moves to the presentation profile as an `EdgeStyle` property keyed by flow value.

4. **Per-element overrides:** allowed on top of a profile. Per-viewNode style overrides take precedence over profile rules. The override is stored in the view, not in the semantic element record.

5. **Agent/MCP profile selection:** through a dedicated tool `set_view_profile(viewId, profileId)` that writes only the view's profile reference. It cannot change element types, relation types, or any L0 data. The OPA policy allows this write for the agent role; `scripts/check-boundaries.ts` fails if the tool's code path imports model-write modules.

### Consequences

* Good, because a profile switch changes only the profile reference in the saved model; every element keeps its type, name, id and relations (enforced by the fingerprint test).
* Good, because the renderer receives resolved styles by argument; no global state, no hidden dependencies.
* Good, because `scripts/check-boundaries.ts` fails CI on any import of the presentation module from model or behaviour packages.
* Good, because a new element type is drawn through the profile default rule without any renderer change.
* Bad, because the refactoring touches many files across `arch-core`, `arch-render`, `arch-collab` and `apps/workspace`; it is split into steps (P0, P7, P8, P9) to keep every step reviewable.
* Bad, because the existing four-level presentation cascade is reinterpreted rather than removed; the override mechanism adds a concept that must be documented.

### Confirmation

* Fingerprint test: for a set of fixtures, the serialised elements, relations and time-layer deltas are byte-equal before and after switching profile, theme, icon set, edge style or any colour. Test title: `[lw-chg-032/PRESENTATION-1]`.
* Boundary script: `scripts/check-boundaries.ts` fails on any import of the presentation module from model or behaviour packages. Test title: `[lw-chg-032/PRESENTATION-5]`.
* Golden render parity: with the default profile, PNG output of the current fixtures is unchanged by every step that claims to be a pure move.
* Style-action test: a style action never changes an element type or relation type. Test title: `[lw-chg-032/PRESENTATION-2]`, `[lw-chg-032/PRESENTATION-3]`.

## Pros and Cons of the Options

### Layered architecture with a named presentation profile

* Good, because presentation is independently swappable, testable and enforceable.
* Good, because the model stays clean and the renderer stays dumb.
* Bad, because the refactoring is large and touches many files.

### Keep the current hybrid model and add a theme switcher on top

* Good, because it is a smaller change.
* Bad, because presentation vocabulary stays in the semantic module; the boundary remains unenforced; a theme switcher cannot change shape or icon set without touching model code.

### Move all styling into the semantic element record

* Good, because it is explicit.
* Bad, because it violates LW-FR-MDL-002 (elements carry no styling); every style change would write to the model; collaboration and diff would be dominated by style noise.

## More Information

* OpenSpec change: `openspec/changes/lw-chg-032-canvas-edges-palette-presentation/`
* GitHub issue: #120
* Related ADRs: ADR-006 (single model format), ADR-016 (requirements/design/spec workflow)
* Related requirements: LW-FR-MDL-001, LW-FR-MDL-002, LW-FR-MDL-009, LW-FR-RND-001
* Implementation steps mapped to phases: P0 (step 0: invariant tests), P7 (steps 1-4: vocabulary move, profile schema, resolver, built-in profiles, renderer args), P8 (step 5: EdgeRouter interface), P9 (step 6: editor state split).

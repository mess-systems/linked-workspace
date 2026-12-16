# Design: lw-chg-028 one blueprint, skills, decision memory and requirements in a linked-workspace

## Context

The maintainer approved this change on 2026-12-16 (chat: he approves everything and asked to make
it approved and ready to implement). The approved `proposal.md` describes a scoped experiment in
four steps, with data files only in a separate workspace folder and no product code. This design
records only what the proposal already decides and lists what it leaves open. It adds no decision
of its own.

## Goals / Non-Goals

**Goals:**

- Find out, step by step, whether one linked-workspace workspace can hold a blueprint as a model
  with views and wiki pages, skills linked by id and version, decisions next to the model, and
  links to requirements by ID.
- Record a verdict per section (step 1) and per step on a checklist wiki page, so the maintainer
  can decide per step whether to keep it.

**Non-Goals:**

- Product code, schema, fixture, documentation or dependency changes. Extending the wiki preview
  to render tables, and a generated read-only view of the requirement tables, would be separate
  product changes.
- A second registry: git and pull requests stay the source of truth; the workspace is a navigable
  view and index.
- Changes to the blueprints, skills-registry or requirements repositories.

## Decisions

Taken from the approved proposal:

- **Separate folder.** A dedicated workspace data directory with the standard layout
  `archjson/`, `pages/`, `views/`, opened with `DATA_DIR`. Not
  `tools/fixtures/workspace/` and not the shipped demo target. Its location was Open Question 1.
  Decided by the maintainer on 2026-12-16: the folder is `examples/blueprint-knowledge/` in this
  repository, and it does not ship with the product distribution.
- **Existing write paths only.** A new model arrives as an import proposal that a human accepts;
  pages are written in the wiki panel; comments go through the comment path.
- **Step 1 source.** `mess-systems/blueprints@bb63639`, `adlc-app-pipeline/README.md`: elements
  and relations for the change path of section 3 and the delivery layers of section 2, two views
  ("Change path", "Layers") with existing catalog types, one wiki page per section or section
  group with `[[el:id]]` links and a `![[model-id:view-id]]` embed of the flow view.
- **Mermaid.** Redraw the section 3 flowchart as a view and embed it; keep the original Mermaid
  source as a fenced code block on the wiki page for provenance.
- **Tables.** Keep tables verbatim in the page source and record per section whether it is
  readable in preview. Restructuring a table into lists is judged per section (Open Question 4).
- **Links out.** The four `examples/` files stay in the blueprints repository and are linked by
  URL; tech-radar and naming-standard links stay URLs.
- **Requirements.** Reference by ID (`LW-FR-*`, `LW-NFR-*`, `T-*`) with URLs; never copy
  requirement text.
- **Order.** Step 1 first; steps 2, 3 and 4 depend on its result.

Left open by the proposal, so not decided here: the mechanism for the skill link (wiki page per
skill, element `properties`, or element `documentation`) and the way requirements are linked
(wiki page per requirement or area, requirement ids in element `properties` or `tags`).

## Figma

None. The experiment uses existing surfaces and has no design frames.

## Requirements

Exercised, not modified: LW-FR-WIK-001, LW-FR-WIK-002, LW-FR-WIK-003, LW-FR-MDL-008,
LW-FR-RND-004, LW-FR-RND-005, LW-FR-RND-007, LW-FR-REV-001, LW-FR-AGT-002, LW-FR-AGT-015,
LW-FR-AGT-016, LW-FR-AGT-021, LW-FR-AUD-002, LW-FR-DAT-006, LW-FR-DAT-008.

## Open Questions

Carried over from `proposal.md`. None is decided by this design. Open Question 1 records the
maintainer's decision of 2026-12-16.

1. Where the separate folder lives: `examples/blueprint-knowledge/` in this repository, a new
   target under `targets/`, or a data directory outside the repository; and whether it ships
   with the distribution.
   Decided by the maintainer on 2026-12-16: the separate folder is `examples/blueprint-knowledge/`
   in this repository, and it does not ship with the product distribution. It is not a new target
   under `targets/`, and not a data directory outside the repository.
2. How a skill version is pinned: signed tag name or immutable commit; who updates the link when
   a new version ships (a manual proposal, no auto-sync).
3. How a link to a requirement follows a new requirement version: IDs are stable; when is a
   permalink to a commit or tag needed instead of a link to the moving branch?
4. The fidelity criterion for tables: verbatim source that is readable in edit mode and git, or
   restructuring into lists for preview; which sections may be restructured.
5. Whether a generated read-only view of the requirement tables is worth a later tooling change.
6. Profile-to-blueprint link integrity: `profiles/classes/adlc-agent-delivery.yaml` names
   blueprint `adlc-agent-delivery`, which is absent from `blueprints@bb63639` (it has
   `adlc-app-pipeline` and `adlc-agent-evals`); nothing checks this link today.
7. The attribution form for CC BY 4.0 sources when a page excerpts instead of only linking.

Also open, because the proposal lists options without choosing:

8. Which mechanism carries the skill link in step 2 (wiki page per skill, element
   `properties`, or element `documentation`).
9. Which option carries the requirement links in step 4 (wiki page per requirement or per area,
   requirement ids in element `properties` or `tags`).

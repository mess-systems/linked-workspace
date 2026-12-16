# lw-chg-028: one blueprint, skills, decision memory and requirements in a linked-workspace

## Why

Ground: maintainer feedback in issue #108. On 2026-12-01 linked-workspace was assessed as a live
architecture model and wiki, not as a store for agent memory; git and pull requests stayed the
source of truth. Since then the repository gained proposals as files (`.proposals/`), one write
path, an audit log (`.audit/`) and comments beside the model (`.comments/`). The maintainer wants
to find out, as a scoped experiment, whether one workspace can also hold project knowledge that
today lives in separate Markdown repositories: a blueprint, skills, decisions and requirement
links.

Before / after: today the maintainer reads the `adlc-app-pipeline` blueprint, its skills,
decisions and requirement links in four separate Markdown repositories; after this experiment
they can open one linked-workspace workspace where the blueprint is a model with views and wiki
pages, skills and requirements are linked by ID, and decisions sit next to the model - and judge
from a recorded checklist whether each step is worth keeping.

Size: M (content and judgment work across four steps, no product code).

This is a proposal only. It is not implemented by this change. Only the maintainer approves or
rejects it; each of the four steps is judged on its own after approval.

## What Changes

This change adds only this proposal. If approved, the experiment adds data files (models, pages,
comments) in a separate folder and changes no product code, schemas, fixtures or documentation.

**Separate folder.** A dedicated workspace data directory with the standard layout `archjson/`,
`pages/`, `views/`, opened with `DATA_DIR` (see `apps/workspace/src/workspace/config.ts`). It is
not `tools/fixtures/workspace/` and not the shipped demo target. Candidate location:
`examples/blueprint-knowledge/` in this repository (open question 1,
  decided by the maintainer on 2026-12-16; see Open Questions). Every write uses the
existing paths: a new model arrives as an import proposal that a human accepts
(LW-FR-AGT-015, LW-FR-AGT-021), pages are written in the wiki panel, comments through the comment
path. Git and pull requests remain the source of truth; the workspace is a navigable view and
index, never a second registry.

**Step 1 - one blueprint as a model and wiki (comes first).**
Source: `mess-systems/blueprints@bb63639`, `adlc-app-pipeline/README.md` (the English canonical
text): 14 numbered sections plus Sources, one Mermaid flowchart in section 3, four files in
`examples/`, links to tech-radar cards and the naming standard.

- Question: can one blueprint move into a model plus wiki without losing content?
- Model: elements and relations for the change path of section 3 (requirement, change, acceptance
  scenarios, approval, plan, prompt, work, scrub, pull request, acceptance, release,
  retrospective, lessons, safeguard) and the delivery layers of section 2; two views ("Change
  path", "Layers") using existing catalog types. No schema change.
- Wiki: one page per section or section group, `[[el:id]]` links to the steps, a
  `![[model-id:view-id]]` embed of the flow view (LW-FR-WIK-001, LW-FR-WIK-002, LW-FR-RND-007).
- Mermaid limitation: the product exports a view to Mermaid
  (`packages/arch-export/src/mermaid/render-mermaid.ts`, LW-FR-RND-004) and has no import from
  Mermaid. Decision: redraw the section 3 flowchart as a view and embed it, and keep the original
  Mermaid source as a fenced code block on the wiki page for provenance. Why: the experiment
  tests whether the model carries the diagram's meaning, while the fenced source preserves the
  original exactly; the preview shows a fence as text, not as a drawing.
- Table limitation (found while grounding): the wiki preview renders a small Markdown subset
  (`apps/workspace/src/workspace/wikilinks.ts`, `renderPagePreviewHtml`): headings h1-h3,
  paragraphs, `- ` lists, code fences, inline code, links, bold. It does not render tables, and
  the blueprint is table-heavy (sections 1, 2, 3.1, 6, 9, 10.2, 12, 13). Decision: keep tables
  verbatim in the page source (faithful in git and in edit mode) and record per section whether
  it is readable in preview; restructuring a table into lists is an option judged per section.
  Extending the renderer would be a separate product change and is out of scope here.
- `examples/`: the four files stay in the blueprints repository; wiki pages link to them by URL.
  Tech-radar and naming-standard links stay URLs. Copying would duplicate content that git
  already owns.
- "Works": a person opens the workspace, reads every section and Sources (in preview or edit
  mode), follows the flow in the embedded view, and reaches the radar and naming-standard links
  and all four example files. A fidelity checklist page records a verdict per section: lossless,
  restructured, or linked-out.

**Step 2 - a skill linked to a model element (depends on step 1).**
Source: `mess-systems/skills-registry@b5254f2`. A skill is a folder with `SKILL.md`; example
skills carry `metadata.version` (for example `review-requirements` 1.2.0). Skills live in git and
ship from signed tags; a released version never changes.

- Question: can an element name the skill that serves it, by skill id and version, so a person
  reaches exactly that version?
- Options and what each can check:
  - A wiki page per skill with `[[el:id]]` links to the elements it serves. Checks: link
    resolution, an unknown identifier shows a message (LW-FR-WIK-002). Cannot check: that the
    skill id or version exists in the registry.
  - Element `properties`: `skill.id`, `skill.version`, plus `skill.ref` (signed tag or commit).
    Checks: the schema accepts a string-to-string map with at most 100 keys (LW-FR-MDL-008);
    unknown property keys stay free while registered vocabularies are validated
    (`apps/workspace/src/workspace/canvas-ops.ts`, lw-chg-015 AC-2), so no catalog change is
    needed. Cannot check: that the id and version exist in skills-registry; there is no resolver.
  - Element `documentation`: prose plus a URL. Lossless in the MCP snapshot (LW-FR-AGT-016),
    but the weakest machine checkability.
- "Works": from the element a person reaches the exact skill version in git, and the link
  survives the `.archjson` round-trip (LW-FR-RND-005).

**Step 3 - decisions and facts next to the model (depends on step 1).**
Mechanisms already shipped: comments in `archjson/.comments/<modelId>.json`, versioned in git
(LW-FR-REV-001); proposals in `archjson/.proposals/<modelId>/<id>.json` (LW-FR-AGT-002);
the audit log `.audit/audit.jsonl` with proposer and human-acceptor references (LW-FR-AUD-002);
wiki pages for durable facts.

- Question: can decisions and facts live beside the model while git and pull requests stay the
  record of who decided what and when?
- Convention under test: a durable decision becomes a wiki page (a decision about the product
  itself still becomes an ADR in the product repository); per-element rationale becomes a
  comment; agent output stays a proposal until a human accepts it.
- "Works": a decision made during the experiment is findable next to the element it concerns,
  attributable (comment author, audit principal, git commit), and survives a restart
  (LW-FR-DAT-008).

**Step 4 - requirements shown or linked (depends on step 1).**
Kept separate from steps 2 and 3 because the source repository and the link semantics differ:
requirement text is owned elsewhere and must not be copied.
Source: `mess-systems/requirements@f605d1a` (CC BY 4.0): the linked-workspace set in
`requirements/linked-workspace/` (tables: ID, Requirement, Acceptance, MoSCoW, Phase), typical
requirements `catalog/<domain>/T-<DOM>-NNN.md` with YAML front matter and `checks` backlinks into
blueprint check matrices, class profiles `profiles/classes/*.yaml` (each names a blueprint in its
`blueprint` field), `templates/blueprint-check-matrix.md`, and `adoption.yaml` with inherit,
refine, waive.

- Question: can a person navigate from a model element to the requirements that govern it,
  without linked-workspace becoming a second requirement registry?
- Rule: the requirements repository stays the source of the requirement text; linked-workspace
  references requirements by ID (`LW-FR-*`, `LW-NFR-*`, `T-*`) with URLs, as `openspec/config.yaml`
  already states. Catalog texts are Russian and this repository is English-only: link, never copy.
- Options to weigh: a wiki page per requirement or per area with `[[el:id]]` links and requirement
  IDs; requirement ids in element `properties` or `tags` (the external-key precedent is
  LW-FR-DAT-006, the OpenMetadata adapter); a generated read-only view of the requirement tables
  (would need tooling, so a later change, not this experiment).
- "Works": from an element a person reaches the governing requirement IDs and their current text
  in the requirements repository; no requirement text is duplicated in the workspace.

**Order and verdicts.** Step 1 comes first; steps 2, 3 and 4 depend on its result: if the
blueprint cannot move without unacceptable loss, the rest are moot. Each step is judged on its
own, the verdicts are recorded on the checklist wiki page, and the maintainer decides per step
whether to keep it.

## Capabilities

### New Capabilities

None. The experiment exercises accepted behaviour; it introduces no new system behaviour.

### Modified Capabilities

None. No spec-level requirement changes. After approval, `specs/blueprint-knowledge/spec.md`
holds the acceptance scenarios of the experiment; `skip_specs` was removed from `.openspec.yaml`
because it conflicts with spec files.

## Impact

- This proposal: files under `openspec/changes/lw-chg-028-blueprints-skills-memory/` only, plus
  the regenerated `docs/plan/NEXT.md` that AGENTS.md requires after a Traceability edit.
- If approved: data files only in the separate folder of step 1; no product code, schema,
  fixture, documentation or dependency change; no new requirement and no requirement status
  change.
- Read-only sources, unchanged: `mess-systems/blueprints@bb63639`,
  `mess-systems/skills-registry@b5254f2`, `mess-systems/requirements@f605d1a`.
- Requirements exercised, not modified: see Traceability.

## Traceability

- Status: approved
- Approval: approved by the maintainer in chat on 2026-12-16 (he approves everything and asked to make the change approved and ready to implement).
- Requirements: LW-FR-WIK-001, LW-FR-WIK-002, LW-FR-WIK-003, LW-FR-MDL-008, LW-FR-RND-004, LW-FR-RND-005, LW-FR-RND-007, LW-FR-REV-001, LW-FR-AGT-002, LW-FR-AGT-015, LW-FR-AGT-016, LW-FR-AGT-021, LW-FR-AUD-002, LW-FR-DAT-006, LW-FR-DAT-008
- Design: none
- Milestone: none
- Issues: #108

## Open Questions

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

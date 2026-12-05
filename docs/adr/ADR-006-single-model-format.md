# ADR-006. One model format, no legacy

Status: Proposed · Scope: refactor `refactor/v1-clean`
Former ID: refactor series ADR-001 (`docs/refactor/adr/ADR-001-single-model-format.md`), renumbered on 2026-12-05.

## Context

The on-disk format is already v2-only, but the legacy flat `DiagramSpec` survives as
a second model: file parsers/serializers, a flat→v2 converter, a dual Yjs wire with
an in-place upgrade path, legacy alias element types, and v1/v2 vocabulary across
code, tests, fixtures and docs (assessment section 2.1). There are no external users; the
task explicitly allows breaking `.archjson` and package APIs.

## Decision

1. **One format**: the Zod `ArchProject` schema is the only `.archjson` contract.
   Delete `parseArchJson`, `parseArchJsonValue`, `stringifyArchJson`,
   `diagramSpecToArchProject`, `detectArchJsonVersion`, the v1 error branch, and all
   v1/v2/legacy wording in code, tests and docs.
2. **No `version` field** in `.archjson`. The schema is the contract; there is no
   version negotiation and no migration code. Fixtures are regenerated without it.
3. The flat shape survives only as the **internal** `RenderView` type in
   `arch-render` (output of the resolver, input of the draw pipeline) — no parsers,
   no serializers, no file presence.
4. **Canonical element types only**: remove `SERVICE`, `DATABASE`, `QUEUE`,
   `GATEWAY`, `CACHE`, `CLIENT`, `EXTERNAL` from the catalog and migrate fixtures
   (mapping in plan.md step 2). The metamodel sync test keeps TS and JSON equal.
5. **One Yjs wire shape** (elements/relations/views/timeLayers/meta). Delete flat
   maps, `upgradeWireToV2` and duplicate write paths. Existing LevelDB data is not
   migrated; dev persistence directories are disposable and documented as such.

## Risks

- Old saved rooms and any local `.archjson` with `version` or alias types stop
  loading. Accepted: no external users; demo fixtures are migrated in-repo.
- Golden PNGs change (fixture types/labels) — refreshed in the same step.
- A future format change has no version hook; if compatibility ever matters, a
  version field can be reintroduced then with a real migration story.

## Alternatives

- Keep `version: 2` literal: preserves a hook but keeps version vocabulary the task
  asks to remove; rejected.
- Keep alias types as canonical: they duplicate ArchiMate-style types and leak
  prototype history into the catalog; rejected.
- Write a one-shot migration tool: unnecessary without external users; rejected.

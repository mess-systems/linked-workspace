# Architecture diagram model (for AI agents and LLM applications)

The logic and terminology of the `.archjson` format used in this workspace: what a
*model* is, how it differs from the *metamodel*, and how **elements**, **relations**
and **views** compose a project. Update this file when the Zod schemas or the type
catalog change.

**Audience:** tools and agents that read, generate or validate diagram files.
**Related:** [ARCHJSON-LLM-PLAYBOOK.md](ARCHJSON-LLM-PLAYBOOK.md) for prompting workflow;
commands in [AGENTS.md](../AGENTS.md).

---

## Format

- Wire format is **JSON**, extension **`.archjson`**. There is **one format** and
  **no version field**. The Zod schema is the contract; unknown top-level keys are
  ignored, invalid shapes are rejected.
- Ground truth: [`packages/arch-core/src/schema/`](../packages/arch-core/src/schema/).
  `loadArchProject` ([`load.ts`](../packages/arch-core/src/schema/load.ts)) parses and
  validates; `archProjectSchema` ([`arch-project.ts`](../packages/arch-core/src/schema/arch-project.ts))
  defines the shape and referential-integrity rules.

## Project (`ArchProject`)

| Field | Role |
|---|---|
| `name` | Human-readable project title (required, non-empty) |
| `elements` | Semantic nodes - what exists in the architecture |
| `relations` | Semantic directed edges between elements |
| `views` | At least one view - each a layout/styling projection |
| `timeLayers` | Optional evolution slices (deltas over the base) |
| `presentationDefaults` / `aspectPresentation` | Optional diagram defaults |

Identifiers are unique within their collection. A relation's `source`/`target` are
**element ids**, never coordinates. In general modeling prose people say "entity";
the canonical term here is **element** (`ArchElement`).

## Metamodel (type catalog)

The [active catalog](../metamodel/archimate-4.json) supplies types and domains.
Only `DOMAIN_AGGREGATE` is a view symbol. A `GROUPING` stores member element IDs in
`memberIds`. Use outgoing `AGGREGATION` for requirements or principles. A constraint
is a requirement with `properties.requirementKind` set to `constraint`. Multiplicities
are optional strings in relation properties `sourceMultiplicity` and `targetMultiplicity`.

| Domain | Types |
|---|---|
| Common | ROLE COLLABORATION PROCESS FUNCTION EVENT SERVICE PATH |
| Business | BUSINESS_ACTOR BUSINESS_INTERFACE BUSINESS_OBJECT PRODUCT |
| Application | APPLICATION_COMPONENT APPLICATION_INTERFACE DATA_OBJECT |
| Technology | NODE DEVICE SYSTEM_SOFTWARE TECHNOLOGY_INTERFACE ARTIFACT COMMUNICATION_NETWORK EQUIPMENT FACILITY DISTRIBUTION_NETWORK MATERIAL |
| Motivation | STAKEHOLDER DRIVER ASSESSMENT GOAL OUTCOME PRINCIPLE REQUIREMENT MEANING VALUE |
| Strategy | RESOURCE CAPABILITY VALUE_STREAM COURSE_OF_ACTION |
| Implementation | WORK_PACKAGE DELIVERABLE PLATEAU |
| Composite | GROUPING LOCATION DOMAIN_AGGREGATE |

### Relation types

`SERVING`, `FLOW`, `TRIGGERING`, `COMPOSITION`, `AGGREGATION`, `ASSIGNMENT`,
`REALIZATION`, `ACCESS`, `INFLUENCE`, `ASSOCIATION`, `SPECIALIZATION`.

## Element

`id`, `type` (a catalog key), `name` (required). Optional `description`,
`documentation` (long-form), `tags`, `properties`. **No layout** (`x`/`y`) on elements.

## Relation

`id`, `type`, `source`, `target` (element ids). Optional `label`, `properties`.

## Properties

`properties` is a **string → string** map (max 100 keys, non-empty keys). Use `"25"`,
not `25`. Non-string values fail validation.

## View

`id`, `name`, `viewNodes[]`, `viewEdges[]`. Optional `description`, `style` (1-7),
`edgeRouting` (`orthogonal` elbows by default, `straight` = one segment; the former
`curved` value is no longer valid and fails validation), `containers`, `presentationDefaults`,
`compositeSymbols`.

- `viewNodes`: `{ elementId, x, y }` (top-left, world units; default box 180×80) plus
  optional presentation overrides (`width`, `height`, `kind`, `fill`, `stroke`,
  `icon`, `sublabel`, `fontSize`) and a local `id` when one element appears multiple
  times in a view.
- `viewEdges`: `{ relationId }` plus optional `source`/`target` (view-node ids),
  `label`, `flow`, `dashed`, `routing`, `routingMode` (`auto`/`manual`), `waypoints`,
  `routeAnchors`, `sourceHandle`, `targetHandle` (`n`/`e`/`s`/`w` plus type-specific
  ids such as `data`/`control`). A viewEdge selects which relations appear in the view.
- `compositeSymbols`: domain aggregates / frames bundling member elements
  (`memberElementIds`, optional nested `memberCompositeIds`, `layoutMode`
  `bundle`/`frame`, `collapsed`). Members of a bundle must not also appear as
  `viewNodes` in that view.

One element may appear in multiple views with different positions; a relation is
omitted from a view by not listing a `viewEdge` for it.

## Time layers (evolution)

`timeLayers[]` are ordered slices over the base project. Each has `id`, `label`,
`orderIndex`, optional `visible`, and deltas:

- `elementDeltas`: `{ op: 'add', element }`, `{ op: 'patch', id, patch }`,
  `{ op: 'remove', id }`, `{ op: 'deprecate', id }`.
- `relationDeltas`: same ops over relations.
- `viewPatches[viewId].viewNodePatches[]`: `{ elementId, patch }` placing/overriding
  slice-only elements in a view.

Slice-only elements added by a layer get positions via `viewPatches`, not baseline
`viewNodes`. Slice-only relations may own `viewEdges` for route/flow layout. The base
project is the present architecture; layers express as-is → to-be evolution.

`composeTimeLayeredProject` ([`compose-time-layers.ts`](../packages/arch-core/src/schema/compose-time-layers.ts))
walks ordered layers up to an active layer; `resolveRenderModelWithTimeLayers`
([`time-layer-resolve.ts`](../packages/arch-render/src/editor/time-layer-resolve.ts))
flattens to the render model with `timeLayerVisual` (inherited = muted, adds/patches =
emphasis, deprecated = distinct style). `skipLayerIds` omits a slice from the stack.

## Internal render model

The view resolver (`resolveRenderModel` in
[`arch-render`](../packages/arch-render/src/editor/render-view.ts)) produces an
internal `RenderView` (drawable nodes/edges) consumed by the canvas/PNG/SVG draw
pipeline. It is **not** a file format - `.archjson` is always an `ArchProject`.
`findView` picks the view: defaults to `default`, or the project's first view when
`viewId` is omitted and `default` is missing. Headless PNG and Markdown CLIs accept
`--view <id>` for multi-view files.

```mermaid
flowchart LR
  subgraph archProject [ArchProject]
    E[elements]
    R[relations]
    V[views]
  end
  resolveRenderModel["resolveRenderModel(project, viewId?)"]
  RV[RenderView nodes and edges]
  Canvas[Canvas / headless PNG]
  archProject --> resolveRenderModel --> RV --> Canvas
```

## Validation rules (summary)

`archProjectSchema.superRefine` enforces: unique element/relation/view ids; relations
reference existing elements; viewNodes reference existing elements; viewEdges
reference existing relations (including time-layer `add` relations); viewEdge
anchors map to the relation's source/target elements; composite membership is
exclusive and acyclic; properties are string maps. `edgeRouting` and per-edge
`routing` accept only `orthogonal` and `straight`; `curved` is rejected with an
error naming the allowed values. Agents should satisfy these
before saving; parsers reject invalid projects.

## Ground truth reference

| Concept | Source |
|---|---|
| Shape and validation | [`arch-project.ts`](../packages/arch-core/src/schema/arch-project.ts) |
| Type catalogs and defaults | [`arch-types.ts`](../packages/arch-core/src/schema/arch-types.ts) |
| Load `.archjson` | [`load.ts`](../packages/arch-core/src/schema/load.ts) |
| Internal render model | [`render-model.ts`](../packages/arch-core/src/schema/render-model.ts) |
| View → render model | [`render-view.ts`](../packages/arch-render/src/editor/render-view.ts) |
| Time-layer compose + lineage | [`compose-time-layers.ts`](../packages/arch-core/src/schema/compose-time-layers.ts), [`time-layer-resolve.ts`](../packages/arch-render/src/editor/time-layer-resolve.ts) |

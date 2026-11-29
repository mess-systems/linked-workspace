# Architecture diagram model (for AI agents and LLM applications)

This document captures the **logic and terminology** of the `.archjson` format used in this workspace: what a *model* is, how it differs from the *metamodel*, and how **elements**, **relations**, and **views** compose a project. It is a living artifact—update it when the Zod schemas or default type tables change.

**Audience:** tools and agents (e.g. Cursor) that must read, generate, or validate diagram files without searching the whole codebase.

**Related:** LLM prompting and manual inventory workflow: [ARCHJSON-LLM-PLAYBOOK.md](ARCHJSON-LLM-PLAYBOOK.md). Commands: [AGENTS.md](../AGENTS.md).

---

## Purpose and scope

- The wire format is **JSON** with extension **`.archjson`**. **Canonical on-disk** projects are **v2 `ArchProject`** JSON; **`loadArchProject`** ([`packages/arch-core/src/schema/load.ts`](../packages/arch-core/src/schema/load.ts)) still **accepts legacy v1** flat `DiagramSpec` inputs and **migrates them in memory** to v2 before Zod validation.
- Ground truth for the v2 shape is **Zod** in [`packages/arch-core/src/schema/`](../packages/arch-core/src/schema/).

---

## Terminology

### Model (semantic / project model)

The **project model** is **`ArchProject`** ([`arch-project.ts`](../packages/arch-core/src/schema/arch-project.ts)):

| Field | Role |
|--------|------|
| `version` | Literal `2` for native v2 documents |
| `name` | Human-readable project title |
| `elements` | Semantic nodes (what exists in the architecture) |
| `relations` | Semantic edges between elements |
| `views` | At least one **view**—each is a layout/styling projection |

**Identifiers:** element ids, relation ids, and view ids must be **unique** within their collections. A relation’s `source` and `target` are **element ids**, not coordinates.

### Metamodel

The **metamodel** is **not** a separate JSON schema file. It is the **allowed types and default rendering behavior**, defined in code:

- **[`ARCH_ELEMENT_SEMANTICS`](../packages/arch-core/src/schema/arch-types.ts)** (export alias **`ARCH_ELEMENT_TYPES`**) — element `type` strings are **ArchiMate 3.2 Core Framework** elements for the **Business**, **Application**, and **Technology** layers (each maps to an **`aspect`**: `business` | `application` | `technology`). The same file adds **`DOMAIN_AGGREGATE`** (view-only aggregate symbol, not an ArchiMate Core class) and **legacy alias** types (`SERVICE`, `DATABASE`, `QUEUE`, `GATEWAY`, `CACHE`, `CLIENT`, `EXTERNAL`) for older diagrams. **Canvas presentation** (shape, stroke, fill, icon) is **not** stored on the semantic type; it is resolved per view via **`viewNodes`**, optional **`presentationDefaults`** / **`aspectPresentation`**, and **`DEFAULT_ASPECT_PRESENTATION`** (still includes a **`motivation`** entry for defaults even though Core element types here use the three main layers).
- **[`ARCH_RELATION_TYPES`](../packages/arch-core/src/schema/arch-types.ts)** — each relation `type` maps to a human **`label`** and default arrow **`flow`** (`read`, `write`, `control`, `data`, `async`, `feedback`), which drives dash/color styling on edges when a **`viewEdge`** omits **`flow`**.

**Precedence:** overrides on **`viewNode`** / **`viewEdge`** win over these defaults.

### ArchiMate 3.2 Core element types (catalog)

Authoritative enum and labels: **[`ARCH_ELEMENT_SEMANTICS`](../packages/arch-core/src/schema/arch-types.ts)**.

| Layer | `type` values (string keys in JSON) |
|--------|-------------------------------------|
| Business | `BUSINESS_ACTOR`, `BUSINESS_ROLE`, `BUSINESS_COLLABORATION`, `BUSINESS_INTERFACE`, `BUSINESS_PROCESS`, `BUSINESS_FUNCTION`, `BUSINESS_INTERACTION`, `BUSINESS_EVENT`, `BUSINESS_SERVICE`, `BUSINESS_OBJECT`, `CONTRACT`, `REPRESENTATION`, `PRODUCT` |
| Application | `APPLICATION_COMPONENT`, `APPLICATION_COLLABORATION`, `APPLICATION_INTERFACE`, `APPLICATION_FUNCTION`, `APPLICATION_INTERACTION`, `APPLICATION_PROCESS`, `APPLICATION_EVENT`, `APPLICATION_SERVICE`, `DATA_OBJECT` |
| Technology | `NODE`, `DEVICE`, `SYSTEM_SOFTWARE`, `TECHNOLOGY_COLLABORATION`, `TECHNOLOGY_INTERFACE`, `PATH`, `COMMUNICATION_NETWORK`, `TECHNOLOGY_FUNCTION`, `TECHNOLOGY_PROCESS`, `TECHNOLOGY_INTERACTION`, `TECHNOLOGY_EVENT`, `TECHNOLOGY_SERVICE`, `ARTIFACT`, `EQUIPMENT`, `FACILITY`, `DISTRIBUTION_NETWORK`, `MATERIAL` |

Also: **`DOMAIN_AGGREGATE`** (diagram-only); legacy **`SERVICE`**, **`DATABASE`**, **`QUEUE`**, **`GATEWAY`**, **`CACHE`**, **`CLIENT`**, **`EXTERNAL`**.

### Element

An **`ArchElement`** is a **semantic** thing in the architecture:

- **`id`**, **`type`** (must be a key of **`ARCH_ELEMENT_SEMANTICS`**), **`name`** (required).
- Optional: **`description`**, **`documentation`** (long-form), **`tags`**, **`properties`** (string map; see [Properties](#properties)).

**Important:** elements carry **no** `x` / `y` or layout. Layout belongs to **views**.

### Relation

An **`ArchRelation`** is a **typed directed link** between two elements:

- **`id`**, **`type`** (from `ARCH_RELATION_TYPES`), **`source`** and **`target`** (both **element ids**).
- Optional: **`label`**, **`properties`**.

### Entity (informal)

In general modeling language, people say “entity” for a modeled object. In this codebase the **canonical term is element** (`ArchElement`). If an agent sees “entity” in user prose, interpret it as **element** unless the user explicitly means something else.

### View

An **`ArchView`** is a **named projection** of the same semantic graph:

- **`id`**, **`name`**; optional **`description`**, **`style`** (integer 1–7).
- **`viewNodes`** — for each appearance of an element on the canvas: **`elementId`** plus **`x`**, **`y`** (top-left in world space; node size defaults match the editor PoC, typically 180×80). Optional: **`width`**, **`height`**, **`kind`**, **`fill`**, **`stroke`**, **`sublabel`**, local **`id`** when one element appears multiple times in the same view.
- **`viewEdges`** — which **relations** are drawn in this view: **`relationId`**. Optional per-view **`source`** / **`target`** as **view-node ids** (when omitted, relation’s element ids are used as view-node ids). Optional **`label`**, **`flow`**, **`dashed`**, **`sourceHandle`** / **`targetHandle`** (named connection ports: `n`/`e`/`s`/`w` plus type-specific ids such as `data`/`control`), **`routing`** (`curved` | `orthogonal`, overrides the view’s `edgeRouting`), **`routingMode`** (`auto` | `manual`), **`waypoints`** (interior world-space vertices for a manual route; endpoints stay on the live handles), **`routeAnchors`** (handle positions when the route was last edited, used to flag stale manual routes after a large node move).
- **`containers`** — optional grouping rectangles (`id`, `label`, position, size).

One physical element may appear in **multiple views** with different positions; relations can be omitted from a view by not listing a `viewEdge` for them.

---

## Flat render model vs `ArchProject`

| | **Flat `DiagramSpec` (canvas / PNG / resolved view)** | **v2 `ArchProject` (`.archjson` on disk)** |
|---|----------------------|----------------------|
| Schema | [`diagram-spec.ts`](../packages/arch-core/src/schema/diagram-spec.ts) — **`nodes`** + **`edges`** only (no top-level `version`) | [`arch-project.ts`](../packages/arch-core/src/schema/arch-project.ts) |
| Structure | Flat **`nodes`** and **`edges`** | **`elements`** + **`relations`** + **`views`** |
| Layout | On each node (`x`, `y`) | On **`viewNodes`** inside each view |

**Wire format:** `loadArchProject` accepts **v2 only**. To turn an in-memory flat spec into a project, use **`diagramSpecToArchProject`** ([`diagram-spec.ts`](../packages/arch-core/src/schema/diagram-spec.ts)). Semantic element kinds live in **`ARCH_ELEMENT_SEMANTICS`** (alias `ARCH_ELEMENT_TYPES`); **canvas look** (shape, stroke, fill, icon) is merged from **view nodes**, optional **view/project `presentationDefaults`**, **`aspectPresentation`**, and finally **`DEFAULT_ASPECT_PRESENTATION`** per aspect — not from the element type alone.

Optional **`compositeSymbols`** on a view group domain-facing **`memberElementIds`** into one **`DOMAIN_AGGREGATE`** diagram node; members must not also appear as **`viewNodes`** in that view.

---

## Render path: what the canvas actually draws

Tools do not render `ArchProject` directly. They resolve a **single view** to a flat **`DiagramSpec`** — only **`nodes`** and **`edges`** — for drawing:

```mermaid
flowchart LR
  subgraph archProject [ArchProject]
    E[elements]
    R[relations]
    V[views]
  end
  resolveRenderModel["resolveRenderModel(project, viewId?)"]
  DS[DiagramSpec nodes and edges]
  Canvas[Canvas / headless PNG]
  archProject --> resolveRenderModel --> DS --> Canvas
```

Implementation: [`resolveRenderModel`](../packages/arch-render/src/editor/render-view.ts) merges each **view node** with its **element** (titles, types, properties) and each **view edge** with its **relation** (labels, relation type, flow). **`findView`** ([`arch-project.ts`](../packages/arch-core/src/schema/arch-project.ts)) picks the view: defaults to **`default`**, or the project’s **first view** when `viewId` is omitted and **`default`** is missing.

Headless PNG and Markdown CLIs accept **`--view <id>`** for v2 multi-view files.

### Time layers (architecture evolution)

Optional **`timeLayers`** on **`ArchProject`** ([`arch-project.ts`](../packages/arch-core/src/schema/arch-project.ts)) store **deltas** against the base project (present **`elements`**, **`relations`**, **`views`**). Each layer has a stable **`id`**, **`label`**, **`orderIndex`** (sort key), and:

- **`elementDeltas`**: `add` | `patch` | `remove` | `deprecate` (semantic ids match base or prior adds).
- **`relationDeltas`**: same ops for relations.
- **`viewPatches`**: per **view id**, **`viewNodePatches`** merge into **`viewNodes`** by **`elementId`** (layout / presentation overrides without forking the whole view).

**Compose** ([`compose-time-layers.ts`](../packages/arch-core/src/schema/compose-time-layers.ts)) walks ordered layers up to an **active layer id**; **`resolveRenderModelWithTimeLayers`** ([`time-layer-resolve.ts`](../packages/arch-render/src/editor/time-layer-resolve.ts)) then flattens to **`DiagramSpec`** with **`timeLayerVisual`**: inherited content is **muted**, adds/patches (including view-only moves) are **emphasis**, **deprecated** is a distinct style. **`skipLayerIds`** omits a slice from the stack (e.g. hidden layers). **Collab (Yjs)** persists `timeLayers` under the shared `timeLayers` map ([`y-arch-sync.ts`](../packages/arch-collab/src/y-arch-sync.ts)); **`meta.activeTimeLayerId`** and **`meta.compareMode`** select the composed canvas and compare UI. File load/save via **`loadArchProject`** / **`stringifyArchProject`** carries the same model.

---

## Properties

Optional **`properties`** on elements and relations (and historically on v1 nodes/edges) are **string keys → string values**, **at most 100 keys** per object ([`archPropertiesSchema`](../packages/arch-core/src/schema/arch-types.ts)). Keys must be non-empty strings. Use this for tool-specific or domain annotations without extending the schema.

---

## Structural invariants (validation summary)

[`archProjectSchema`](../packages/arch-core/src/schema/arch-project.ts) enforces roughly:

1. **Unique** ids among elements, relations, and views.
2. Every relation **`source`** / **`target`** references an existing **element** `id`.
3. Every **`viewNode.elementId`** references an existing element.
4. Every **`viewEdge.relationId`** references an existing relation.
5. **View-node** ids inside a view are unique (defaulting `viewNode.id` to `elementId` when absent).
6. **`viewEdge`** optional **`source`** / **`target`** must refer to **view-node ids** present in that view, and those view-nodes must map to the relation’s source/target **elements** when anchors are specified.

Agents generating JSON should satisfy these rules before saving; parsers will reject invalid projects.

---

## Ground truth reference table

| Concept | Primary source file |
|--------|----------------------|
| v2 shapes and validation | [`packages/arch-core/src/schema/arch-project.ts`](../packages/arch-core/src/schema/arch-project.ts) |
| Element/relation type catalogs and defaults | [`packages/arch-core/src/schema/arch-types.ts`](../packages/arch-core/src/schema/arch-types.ts) |
| v2 load (`.archjson`) | [`packages/arch-core/src/schema/load.ts`](../packages/arch-core/src/schema/load.ts) |
| Flat spec → ArchProject helper | [`diagramSpecToArchProject`](../packages/arch-core/src/schema/diagram-spec.ts) |
| View → flat diagram for rendering | [`packages/arch-render/src/editor/render-view.ts`](../packages/arch-render/src/editor/render-view.ts) |
| Time-layer compose + lineage | [`compose-time-layers.ts`](../packages/arch-core/src/schema/compose-time-layers.ts), [`time-layer-resolve.ts`](../packages/arch-render/src/editor/time-layer-resolve.ts) |

---

## Evolving this document

Update this file when:

- **`arch-project.ts`** gains fields or validation rules (including **`timeLayers`**).
- **`ARCH_ELEMENT_SEMANTICS`**, **`DEFAULT_ASPECT_PRESENTATION`**, or **`ARCH_RELATION_TYPES`** change.
- The **render merge rules** in **`resolveRenderModel`** change.

Link relevant PRs or issues in commit messages so agents can trace history.

# ArchJSON LLM generation playbook

How to capture infrastructure facts manually, prompt **LM Studio**, **ChatGPT**, or similar models to emit valid **`.archjson`**, and verify output. For the full schema and terminology, use **[ARCH-DIAGRAM-MODEL-FOR-AI.md](ARCH-DIAGRAM-MODEL-FOR-AI.md)** (canonical contract). For a **base + time layer** example, see [`tools/fixtures/arch-diagram/time-layers.archjson`](../tools/fixtures/arch-diagram/time-layers.archjson).

---

## A. Information to gather manually (MVP inventory)

Fill this in **before** you prompt an LLM. Plain prose is fine; the model maps it to elements and relations.

| Area | What to write down |
|------|---------------------|
| **Actors** | Hosts, routers, gateways, VPN/mesh, SaaS, users - **name + one-line role** each. |
| **Connections** | Who interacts with whom; intent or protocol (HTTP, SQL, “default route”, “lab-only segment”, “tunnel”). |
| **Addressing / routing** | Subnets, gateway IPs, interface metrics, split tunnel vs full tunnel - often as **`properties`** strings if you do not model IP as its own element. |
| **Evolution** | Optional **as-is** vs **to-be**: what exists today vs what you plan; map to **base** vs **`timeLayers`** (see section B). |
| **Views** | For MVP use a **single** view with id **`default`**. Add more views later (e.g. logical vs physical). |

**Layout rules (easy to get wrong):**

- **`elements`** have **no** `x` / `y`. Coordinates live only in **`views[].viewNodes`** (`elementId`, `x`, `y` top-left; default box **180×80** world units).
- **`timeLayers`** express deltas: new elements use **`elementDeltas`** with **`op: "add"`**; **relation** changes use **`relationDeltas`**. A **patch to an existing relation** belongs in **`relationDeltas`**, not `elementDeltas` (see the `time-layers` fixture).
- New elements added in a time layer still need **positions** via that layer’s **`viewPatches[viewId].viewNodePatches`** (and the engine wires **viewEdges** for added relations when both endpoints appear in the view).

---

## B. Contract snippet for the LLM (system / developer prompt)

Paste or adapt the block below. Keep it alongside a **short example** `.archjson` (e.g. `demo.archjson` or `sample.archjson`) so the model sees valid JSON shape.

```
You output exactly one valid JSON object: an ArchProject saved as .archjson.

Top-level fields:
- name: non-empty string (project title)
- elements: array of semantic nodes
- relations: array of directed edges between elements
- views: array with at least one view (for MVP use id "default")
- timeLayers: optional array of evolution slices (omit if only as-is)

ArchElement (elements[]):
- id: unique string (stable slug, e.g. pc, router_home)
- type: must be a key from ARCH_ELEMENT_SEMANTICS (see packages/arch-core/src/schema/arch-types.ts). Examples: NODE, DEVICE, APPLICATION_SERVICE, COMMUNICATION_NETWORK, APPLICATION_COMPONENT, SYSTEM_SOFTWARE, … When unsure, NODE or DEVICE is acceptable if it matches infrastructure.
- name: required human label
- Optional: description, documentation, tags, properties

properties (optional on elements and relations): object of string -> string, max 100 keys per object, non-empty keys only.

ArchRelation (relations[]):
- id: unique string
- type: one of SERVING, FLOW, TRIGGERING, COMPOSITION, AGGREGATION, ASSIGNMENT, REALIZATION, ACCESS, INFLUENCE, ASSOCIATION
- source, target: element ids that exist in elements[] (after composing any time layer you apply)
- Optional: label, properties

ArchView (views[]):
- id, name required; optional description
- viewNodes: { elementId, x, y } for each element shown (integers/floats in world space)
- viewEdges: { relationId } for each relation drawn in this view

Time layer (timeLayers[]), each item:
- id, label, orderIndex (integer; lower = earlier in evolution stack)
- elementDeltas: operations add | patch | remove | deprecate on elements (patch targets element id only)
- relationDeltas: operations add | patch | remove | deprecate on relations (patch targets relation id only)
- viewPatches: optional { "default": { viewNodePatches: [ { elementId, patch: { x?, y?, ... } } ] } } }

Rules:
- No duplicate ids within elements, relations, or views.
- Every relation source/target must reference an element id that exists for the composed state (base plus layers up to the active slice).
- Every viewNode.elementId and viewEdge.relationId must reference existing elements/relations for that composed state.
- Edge style: `edgeRouting` (view) and `routing` (viewEdge) accept only `orthogonal` (elbows, the default) and `straight` (one segment). `curved` is not valid and fails validation.
- Output JSON only. No markdown fences, no commentary outside the JSON.
```

For **complete** type catalogs and edge cases, the model (or you) should read **[ARCH-DIAGRAM-MODEL-FOR-AI.md](ARCH-DIAGRAM-MODEL-FOR-AI.md)**.

---

## C. User message template

Copy and fill in the brackets:

```
Here is my infrastructure inventory:

[Paste section A notes: actors, connections, subnets/routes, as-is vs to-be]

Requirements:
- Produce one ArchProject JSON (extension .archjson).
- Use view id "default" only unless I asked for multiple views.
- Use stable snake_case or kebab-case ids for elements and relations (prefix relations with r_ if helpful).
- [If as-is / to-be:] Put current state in base elements/relations/views; put future state in timeLayers with id "to-be", label "To-be", orderIndex 1. Patch or add elements/relations as needed; use viewPatches to position any new or moved nodes.
- Follow the same structural patterns as this reference file: [paste or attach sample.archjson or a smaller fixture].

Output: raw JSON only.
```

---

## D. Proof loop (always)

After the model responds, save the body to a file and validate.

**1. Parse with `loadArchProject`** (fails fast with Zod errors):

```bash
cd /path/to/linked-workspace
bun run mess-arch -- validate:archjson path/to/your.archjson
```

Or, from a script in this repository:

```bash
bun -e '
import { readFileSync } from "node:fs";
import { loadArchProject } from "@linked-workspace/arch-core";
const path = Bun.argv[1];
if (!path) throw new Error("usage: bun -e … <file.archjson>");
loadArchProject(readFileSync(path, "utf8"));
console.log("OK:", path);
' path/to/your.archjson
```

**2. Headless PNG** (checks render path + optional time layer):

```bash
bun run mess-arch -- render:fixture --input path/to/your.archjson --out /tmp/out.png
bun run mess-arch -- render:fixture --input path/to/your.archjson --time-layer to-be --out /tmp/out-tobe.png
```

Use **`--view <id>`** when the project has multiple views.

If validation fails, paste the **full error** and the **invalid JSON** back into the LLM and ask for a corrected file only.

```mermaid
flowchart LR
  notes[Manual inventory]
  prompt[LLM with contract plus example]
  jsonFile[".archjson file"]
  validate[bun load or headless PNG]
  notes --> prompt --> jsonFile --> validate
  validate -->|errors| prompt
```

---

## Plan 1 - Fast PoC (manual)

1. Complete section **A** for one real system.
2. Paste sections **B-C** into the model’s system + user slots; attach **`sample.archjson`** or **`demo.archjson`** as a shape reference.
3. Save output as `*.archjson`, run section **D**.
4. Iterate 2-3 times on parse errors until `OK` and PNG looks right.

Optional: run **`bun run test`** before committing anything that changes fixtures or schema-related code.

---

## Plan 2 - Long term (ordered by ROI)

| Step | What | Why |
|------|------|-----|
| 1 | **`scripts/validate-archjson.ts`** wrapping `loadArchProject` | Repeatable CI/local check; clearer than ad hoc `bun -e`. |
| 2 | **JSON Schema** export from Zod (e.g. `zod-to-json-schema` on `archProjectSchema`) | IDE autocomplete and validators without running Bun. |
| 3 | The workspace MCP server (`canvas_snapshot`, `canvas_act`, and the lifecycle tools in [ADR-019](adr/ADR-019-mcp-canvas-server-and-mcp-app.md) and `schemas/mcp/`) | Agents already share this contract; do not revive the removed `read_model` / `validate_archjson` / `write_model` names. |
| 4 | **RAG bundle** over `ARCH-DIAGRAM-MODEL-FOR-AI.md` + curated fixtures | Local LLMs stay aligned when the schema evolves. |
| 5 | **LoRA / fine-tune** | **Last resort**: expensive to label and maintain; schema changes break stale weights - prefer validation loop + few-shot + RAG. |

For a solo workflow, step **1** is enough; step **3** pays off when several tools must enforce the same contract.

---

## Paste-friendly prompt file (optional)

You can duplicate section **B** into a separate file for LM Studio “Load preset”, e.g. a local file such as `archjson-system.md`, and keep this playbook as the human-facing guide - single source of truth remains **ARCH-DIAGRAM-MODEL-FOR-AI.md** for schema details.

# ADR-007. Keep the stack: Bun, TypeScript, Zod, Yjs

Status: Proposed · Scope: refactor `refactor/v1-clean`
Former ID: refactor series ADR-002 (`docs/refactor/adr/ADR-002-keep-stack.md`), renumbered on 2026-12-05.

## Context

The task allows changing the stack with justification. The current stack is Bun 1.4,
TypeScript (strict, NodeNext), Zod 3, Yjs 13 (+ y-websocket, y-leveldb, y-protocols),
esbuild for two IIFE bundles, vitest, `@napi-rs/canvas` for headless PNG, `svgcanvas`
for SVG, Vercel AI SDK + `@ai-sdk/openai` for the agent, elkjs for auto-layout.

## Decision

Keep all of the above. The prototype's problems are structural (god objects, fake
boundaries, dual format), not caused by the stack. Each piece earns its place:

- **Bun**: one runtime for server, scripts, tests and bundling; fast install/run;
  workspaces already wired.
- **Zod**: schema-as-contract with referential-integrity refinements; the model's
  validation is a product feature.
- **Yjs**: CRDT collab with awareness, undo manager and a read-only projection
  pattern already built; replacing it would rewrite the product's hardest part.
- **esbuild + vanilla TS client**: the canvas editor is imperative by nature; the
  bundle stays small and the Yjs single-copy constraint (yjs#438) is already solved.
- **vitest**: snapshots, fast node-environment runs; standardize on it everywhere.
- **@napi-rs/canvas**: deterministic headless PNG without a browser in CI.

## Risks

- Bun-only runtime limits hosting options; mitigated by the Docker image.
- y-websocket utils are consumed via `require` interop; keep the documented
  single-yjs-copy discipline (esbuild alias + CJS require on the server).
- Zod 3 → 4 exists upstream; not adopted now (no need, avoid churn mid-refactor).

## Alternatives considered

- **Node + Fastify/Hono**: more conventional, but loses the one-runtime simplicity
  and gains nothing the seam refactor needs. Rejected.
- **React/Svelte client**: component model helps, but a full rewrite of 5k lines of
  canvas logic adds risk and bundle weight; modular vanilla TS achieves the same
  separation (ADR-012). Rejected.
- **Automerge / Liveblocks**: CRDT swap or hosted collab; no benefit over the working
  Yjs stack, and hosted contradicts self-hosting. Rejected.
- **tldraw/Excalidraw as canvas base**: generic whiteboards, wrong data model
  (semantic elements/relations/views); rejected.

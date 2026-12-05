# ADR-012. Modularize client and server without a framework

Status: Proposed · Scope: refactor `refactor/v1-clean`
Former ID: refactor series ADR-007 (`docs/refactor/adr/ADR-007-modularize-app.md`), renumbered on 2026-12-05.

## Context

`collab-app.ts` is one 5204-line mount function (~100 inner functions);
`y-arch-sync.ts` is 2533 lines; `main.ts` is 883 lines with no route table and no
tests (assessment section 2.2). This is the main obstacle to evolving the product.

## Decision

Split into modules with explicit interfaces (target-architecture.md section 5):

- Server: composition root + config + route table + static + WS (read-write /
  readonly) + persistence/autosave. Handlers receive injected services; integration
  tests run real HTTP against ephemeral ports and temp directories.
- Client: shell, api client, editor modules (controller, selection, connect,
  route-edit, groups, time-layers, inspector), dock panels (library, agent), UI
  components (toolbar, topbar, statusbar, menus, modals, shortcuts), theme, identity.
  One-way data flow: Yjs → subscriptions → editor state → render; UI dispatches
  intents; no cross-module DOM access.
- `arch-collab` splits into doc-shape / project-binding / view-ops / time-layer-ops /
  composite-ops / session-state.

No UI framework is introduced (ADR-007). The split is behaviour-preserving except
where the UI ADR-013 explicitly changes things; each split step keeps build+tests
green.

## Risks

- The client split touches nearly every line of the largest file; done as a
  dedicated step before the UI redesign so the redesign lands on clean modules.
- Shared mutable `ui` state must become an explicit editor-state object; careful
  extraction order (state first, then behaviours) avoids regressions.
- No DOM test environment today; pure logic is unit-tested in node, DOM behaviour
  is covered by the screenshot pass and manual verification. Adding happy-dom
  later would need its own justification.

## Alternatives

- Rewrite the client in React/Svelte: see ADR-007; rejected.
- Keep one file and add regions/comments: does not fix testability or ownership;
  rejected.

# ADR-013. UI layout, design system, editable Base

Status: Proposed · Scope: refactor `refactor/v1-clean`
Former ID: refactor series ADR-008 (`docs/refactor/adr/ADR-008-ui-layout-and-design-system.md`), renumbered on 2026-12-05.

## Context

~35 toolbar buttons in three rows, duplicated actions (LIBRARY ×2, AGENT ×2), five
export buttons, hidden Shift-click modes, native prompt/confirm/alert, hardcoded px
and hex outside tokens, invisible shortcuts, and a prototype rule that makes the
Base slice read-only (assessment section 2.4). Full inventory and target layout:
[../refactor/ui-redesign.md](../refactor/ui-redesign.md).

## Decision

1. **Screen frame**: global top bar (breadcrumb switchers, save state, Import, one
   Export menu, Agent toggle, theme menu, identity); sidebar for Pages/Models; one
   grouped diagram toolbar; right dock (Library **or** Agent); status bar for
   connection/role/users/autosave. One place per action; the room input and the
   agent FAB are removed.
2. **Design system**: shared components with unified sizes, spacing and states
   (default/hover/focus/active/disabled/loading/danger); colours and sizes only
   through tokens — product dimension tokens added next to brand tokens; the hex
   allowlist shrinks to the token source plus one generated module for headless
   export; signal red limited to one element per screen with explicit precedence.
3. **Shortcuts**: one keymap registry, existing keys preserved, additive tool/view
   keys, Ctrl+S save, `?` help modal; menu items display their keys.
4. **Base is editable**: baseline edits write baseline records; time layers remain
   optional evolution overlays with unchanged delta semantics. The read-only-Base
   hint and gating are removed.
5. Native dialogs replaced by the modal/toast components; Markdown export modes
   become explicit menu items.

## Risks

- Editable Base changes product behaviour and collab call paths (delete on Base
  becomes a real delete, not a deprecate delta). Covered by rewritten collab tests;
  slice semantics keep their existing tests.
- A large visual diff makes screenshot review essential; both themes are retaken.
- Token-only sizes require a dimension-token layer; getting the scale wrong is
  cheap to fix in one CSS file.

## Alternatives

- Keep Base read-only: forces every casual edit through a time layer; hostile to
  daily use; the evolution workflow still works with an editable Base. Rejected.
- Keep multiple export buttons: violates one-place-per-action; rejected.
- Adopt a component library (Radix/shoelace): new dependencies and styling
  surface against the brand; the needed component set is small; rejected.

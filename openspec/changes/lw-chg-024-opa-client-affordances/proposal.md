# lw-chg-024: client affordances from server-computed policy, no hardcoded write list

## Why

The client greys out write actions from a hardcoded `WRITE_ACTION_IDS` list (lw-chg-002), which
duplicates policy knowledge in the browser and drifts from the server seam. The reviewed plan's
option 4 proposed shipping a compiled Wasm policy artifact; the reviewer ruling (Q3) prefers
server-computed affordances first: the server already evaluates policy, so ship an affordance
snapshot and delete the hardcoded list - no new dependency, no ADR change, no cruft.

Reviewed plan: the maintainer-local OPA utilization plan (`opa-plan/opa-implementation-plan.md` outside the repository) option 4; rulings in
its reviewer rulings (`reviews/opa-plan/qwen-review.md` outside the repository).

## What

- Affordance snapshot: per-action `{allowed, reason}` computed by the policy seam, served over the
  existing REST session payload and refreshed over the existing SSE channel on policy/model change.
- Client disables actions from the snapshot with localized reasons; `WRITE_ACTION_IDS` deleted.
- Read-only mode (LW-FR-EDT-009) keeps its behavior, now driven by the snapshot.
- Wasm artifact (`@open-policy-agent/opa-wasm`) explicitly deferred: only via add-dependency +
  ADR-010 addendum if a measured pre-emptive/offline latency need appears; recorded as a decision.

## Impact

- `apps/workspace/src/main.ts` (snapshot in session payload), SSE event payload,
  `apps/workspace/src/client/*` (affordance consumption, delete WRITE_ACTION_IDS), i18n catalogs.
- No new runtime dependency; ADR-010 untouched.

## Traceability

- Requirements: LW-FR-EDT-009, LW-FR-AGT-020.
- Issues: #81
- Design: none (existing UI surfaces, reasons already localized by lw-chg-022).
- Milestone: v0.3.0 (target).
- Status: approved
- Approval: approved by Pavel in chat on 2026-12-10 (OPA batch); issues filed by Qwen under his delegation.

## Out of scope

Wasm engine/artifact in the client (deferred decision), graph rules (022), decision logs (023).

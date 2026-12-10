# lw-chg-025: save UX that never dead-ends, and layer-kind policy input

## Why

Live use on the teaching stand (2026-12-10) exposed a dead-end: the client lets a human edit
optimistically, Save then fails with a generic permission error, and every later Save fails too;
F5 does not help and there is no way to see or discard what changed. Root cause: policy rules match
literal layer names (`toBe`/`asIs`) while the product writes named override layers (time slices,
e.g. `2026-q4`), so human writes to any named layer are denied forever. Secondary gaps: no
save-affordance gating, no unsaved-changes list, no discard/revert, raw unlocalized reasons, and a
misconfigured OPA URL silently denies everything (fail-closed) with no startup signal.

Maintainer: «Мне не нравится пользовательский опыт… Нужно предложить улучшить значительно
пользовательский опыт и реализовать» (2026-12-10). UX findings U-1..U-5 recorded in
`reviews/opa-batch-mistral/rework-addendum-ux.md` (maintainer-local).

## What

- Server sends `resource.layerKind` (`base` | `override`) derived from the write target; Rego rules
  match the kind, never literal layer names. Base writes stay agent-only; override writes follow
  the role's toBe rights regardless of the layer's name.
- Client save affordance: Save disabled with a localized reason when the current target is not
  writable; editing gated the same way so unsavable optimistic edits cannot accumulate.
- State chip replaces the bare Save dot: `Saved` / `Unsaved: N changes` / `Save blocked: <reason>`;
  a changed-items list (elements/relations/views vs the server revision) shows what changed.
- Explicit Discard/revert control resyncs local state to the server revision; offered after a
  failed save and whenever local state diverges.
- Actionable error toast: localized reason + target layer + Retry / Discard / Switch-layer actions.
- Startup OPA health/URL validation with a clear config error instead of silent total denial.
- All denial reasons are localized codes (en/ru/zh-CN), never raw Rego or English strings.

## Impact

- `apps/workspace/src/main.ts` (layerKind in policy input, startup OPA check),
  `deploy/opa/arch_diagram.rego` (+ tests), client editor/save state machine, i18n catalogs,
  e2e specs. No new runtime dependency.

## Traceability

- Requirements: LW-FR-EDT-009, LW-FR-REV-002, LW-NFR-SEC-005.
- Issues: #83
- Design: none (existing surfaces; reasons already localized by lw-chg-022 rework).
- Milestone: v0.3.0 (target).
- Status: approved
- Approval: approved by Pavel in chat on 2026-12-10 («нужно предложить улучшить значительно
  пользовательский опыт и реализовать»); implementation delegated to Mistral Vibe, Qwen reviews.

## Out of scope

Affordance snapshot rework (lw-chg-024), decision logs (023), graph rules content (022).

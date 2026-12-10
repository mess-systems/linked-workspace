# lw-chg-023: OPA decision logs into the workspace audit log

## Why

OPA decision logs carry a per-response `decision_id` and a pluggable upload endpoint, but today
they go nowhere: the workspace audit log (LW-FR-AUD-001/002) records allow/deny without any link
to the policy decision that caused it. Correlating the two makes denials investigable and keeps
one audit surface for humans.

Reviewed plan option 3 (the maintainer-local OPA utilization plan (`opa-plan/opa-implementation-plan.md` outside the repository)), reviewer rulings in
its reviewer rulings (`reviews/opa-plan/qwen-review.md` outside the repository).

## What

- New app endpoint accepts OPA decision-log uploads (plugin config in `deploy/compose.example.yml`),
  authenticated by a shared secret (`OPA_DECISION_SECRET`), fail-closed on bad or missing secret.
- Each uploaded decision appends an audit record carrying `decision_id`, principal, action,
  result and rule/reason codes; no prompt text, model bodies or secrets in the log.
- Existing audit records for policy denials carry the same `decision_id`, so one grep correlates
  app audit and OPA decision.

## Impact

- `apps/workspace/src/main.ts` (endpoint), `apps/workspace/src/workspace/audit.ts`,
  `deploy/compose.example.yml` (decision_logs plugin), `docs/deployment.md` (secret + backup note).
- No new runtime dependency; no change to the policy seam contract beyond carrying decision_id.

## Traceability

- Requirements: LW-FR-AUD-001, LW-FR-AUD-002.
- Issues: #80
- Design: none.
- Milestone: v0.3.0 (target).
- Status: approved
- Approval: approved by Pavel in chat on 2026-12-10 (OPA batch); issues filed by Qwen under his delegation.

## Out of scope

Graph rules and reasons (lw-chg-022), client affordances (lw-chg-024), log retention policy
changes (existing LW-FR-AUD-003 stays as is).

# lw-chg-022: graph and catalog policy as OPA data, with explainable denials

## Why

Policy material is hardcoded in TS today: `cloud-rules.ts` (CIDR/zone rules), catalog relation
rules behind `describe_type`, and read-only `WRITE_ACTION_IDS`. The policy seam
(`packages/arch-access/src/policy.ts`, ADR-010) already supports an OPA sidecar
(`deploy/compose.example.yml`, `deploy/opa/arch_diagram.rego`), but the graph rules never reach it
and denials are bare booleans, so neither the agent nor the review panel can say WHY an action
was refused.

Reviewed plan: the maintainer-local OPA utilization plan (`opa-plan/opa-implementation-plan.md` outside the repository) options 1+2, with the reviewer
rulings in its reviewer rulings (`reviews/opa-plan/qwen-review.md` outside the repository) (ids renumbered from the plan's stale
020/021/022; reasons as localized codes; cache key must include the model revision).

## What

- `.archjson` model and `catalog-meta.json` become OPA data documents; graph rules (allowed
  relations, CIDR/zone constraints) move from TS into Rego under `deploy/opa/`.
- `policy.allow` returns `{allow, reason, rule}`; denial reason codes surface at every call site
  (WS join, MCP, proposal decide, settings-auth) and in the review panel, localized en/ru/zh-CN.
- Fail-closed stays: OPA unreachable denies with reason code `opa-unavailable` unless
  `OPA_FAIL_OPEN=1`.
- TTL cache key includes the model revision so a changed model is never answered from stale cache.
- `bun run test:policies` runs `opa test` in the pinned `openpolicyagent/opa:1.4.2` image already
  present in compose; hermetic TS stub-OPA tests stay inside `verify`.
- Threat-model row for the extended seam in mess-systems/requirements `non-functional/sec.md`
  (LW-NFR-SEC-005), status proposed, filed as a cross-repo PR in close-out.

## Impact

- `deploy/opa/` (rego + tests + data), `packages/arch-access/src/policy.ts`,
  `apps/workspace/src/workspace/mcp.ts`, `proposal-decide.ts`, `settings-auth.ts`,
  `apps/workspace/src/main.ts`, client denial display + i18n catalogs, `pipeline/forbidden.json`
  urlHosts (openpolicyagent.org when docs link it), compose example unchanged in shape.
- No new runtime dependency. Engine stays server-side (ADR-010 untouched).

## Traceability

- Requirements: LW-FR-AGT-020, LW-NFR-SEC-005.
- Issues: #79
- Design: none (no new UI surface beyond localized reason text in existing panels).
- Milestone: v0.3.0 (target).
- Status: approved
- Approval: approved by Pavel in chat on 2026-12-10 (OPA batch); issues filed by Qwen under his delegation.

## Out of scope

Decision logs (lw-chg-023), client affordances (lw-chg-024), CI wiring of `opa test`
(maintainer decision), SSE policy meta-flow and worker limits (deferred by review).

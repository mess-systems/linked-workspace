# Tasks: lw-chg-023 decision logs to audit

## 1. Approval (maintainer)

- [ ] 1.1 Chat approval; issue into Traceability; milestone v0.3.0
- [ ] 1.2 plan:next lists Ready

## 2. Implementation (tests titled [lw-chg-023-opa-decision-logs-to-audit/AC-n])

- [ ] 2.1 Endpoint + secret auth + fail-closed audited 403 (AC-3); DECISIONS-NIGHT entry for shape
- [ ] 2.2 Audit append with decision_id/principal/action/result/reason; body stripping (AC-1, AC-2)
- [ ] 2.3 App-side denial records carry decision_id (AC-1)
- [ ] 2.4 compose decision_logs plugin config; docs/deployment.md secret + backup note (AC-4)
- [ ] 2.5 Gates: verify, check:all, coverage --change; mutation-check AC-2 and AC-3

## 3. Close-out

- [ ] 3.1 PR scenario table; report with check:all exit code
- [ ] 3.2 Status done, archive with merge, plan:next

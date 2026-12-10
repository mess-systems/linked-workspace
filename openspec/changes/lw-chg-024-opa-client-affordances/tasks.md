# Tasks: lw-chg-024 client affordances

## 1. Approval (maintainer)

- [ ] 1.1 Chat approval; issue into Traceability; milestone v0.3.0
- [ ] 1.2 plan:next lists Ready

## 2. Implementation (tests titled [lw-chg-024-opa-client-affordances/AC-n])

- [ ] 2.1 Affordance snapshot in session payload from the policy seam (AC-1)
- [ ] 2.2 SSE affordance refresh + reconnect re-fetch; e2e three viewports (AC-2)
- [ ] 2.3 Client consumes snapshot; delete WRITE_ACTION_IDS; lw-chg-002 e2e stays green (AC-1, AC-3)
- [ ] 2.4 DECISIONS-NIGHT wasm deferral entry; lockfile unchanged (AC-4, manual-only: verified by lockfile diff and the decision entry in the report)
- [ ] 2.5 Gates: verify, test:e2e, check:all, coverage --change; mutation-check AC-1

## 3. Close-out

- [ ] 3.1 PR scenario table; report with check:all exit code
- [ ] 3.2 Status done, archive with merge, plan:next

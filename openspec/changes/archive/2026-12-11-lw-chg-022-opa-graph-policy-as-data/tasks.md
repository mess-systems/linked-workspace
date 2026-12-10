# Tasks: lw-chg-022 graph policy as data

## 1. Approval (maintainer)

- [ ] 1.1 Chat approval; file the GitHub issue into Traceability; milestone v0.3.0
- [ ] 1.2 `bun run plan:next` lists the change under Ready to implement

## 2. Implementation (one commit per item; tests titled [lw-chg-022-opa-graph-policy-as-data/AC-n])

- [ ] 2.1 Rego graph/catalog rules + `*_test.rego` in deploy/opa; data documents from .archjson + catalog-meta
- [ ] 2.2 `bun run test:policies` script via pinned opa:1.4.2 image; DECISIONS-NIGHT entry
- [ ] 2.3 policy.ts adapter: {allow, reason, rule}, revision in input and cache key; stub-OPA Vitest (AC-1, AC-4)
- [ ] 2.4 Reason-code inventory + i18n en/ru/zh-CN; call sites surface reason (AC-2, AC-5)
- [ ] 2.5 Fail-closed opa-unavailable reason + audited fail-open fallback (AC-3)
- [ ] 2.6 Review panel + editor localized denial reason; e2e forEachViewport three viewports (AC-2)
- [ ] 2.7 Delete TS hardcoded graph rules (cloud-rules graph part, WRITE_ACTION_IDS stays until 024)
- [ ] 2.8 forbidden.json urlHosts openpolicyagent.org if docs link OPA; docs English, hyphens
- [ ] 2.9 Gates: verify, test:e2e, check:all, coverage --change; mutation-check AC-3 and AC-4

## 3. Close-out

- [ ] 3.1 PR description scenario table; report with check:all exit code
- [ ] 3.2 Threat-model row PR in mess-systems/requirements (proposed), link in report (AC-6, manual-only: cross-repo PR verified by link, no in-repo test)
- [ ] 3.3 Status done, archive with merge, plan:next

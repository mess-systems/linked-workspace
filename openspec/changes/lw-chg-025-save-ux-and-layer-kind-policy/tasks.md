# Tasks: lw-chg-025 save UX and layer-kind policy

## 1. Approval (maintainer) - done 2026-12-10

- [x] 1.1 Chat approval recorded in proposal; issue filed; milestone v0.3.0
- [x] 1.2 plan:next lists Ready

## 2. Implementation (Mistral Vibe; tests titled [lw-chg-025-save-ux-and-layer-kind-policy/AC-n])

- [ ] 2.1 Server layerKind in policy input; Rego kind-matching + rego tests; literal names removed (AC-1)
- [ ] 2.2 Session affordance per target; Save/edit gating with localized reason (AC-2)
- [ ] 2.3 State chip + changed-items list from diff vs server revision (AC-3)
- [ ] 2.4 Discard/revert via resync; e2e recovery without reload (AC-4)
- [ ] 2.5 Actionable toast: reason + layer + Retry/Discard/Switch-layer (AC-5)
- [ ] 2.6 Startup OPA probe + /ready not-ready + UI config banner (AC-6)
- [ ] 2.7 Reason codes in three catalogs; no raw Rego/English in UI (AC-7)
- [ ] 2.8 Gates: verify, test:e2e (three viewports), check:all, coverage --change; mutation AC-2/AC-4; fresh-clone confirmation before push

## 3. Close-out

- [ ] 3.1 PR scenario table; report with check:all exit code
- [ ] 3.2 Status done, archive with merge, plan:next

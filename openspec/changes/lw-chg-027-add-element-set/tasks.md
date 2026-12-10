# Tasks: lw-chg-027 add_element set contract

## 1. Approval (maintainer) - done 2026-12-11

- [x] 1.1 Chat approval recorded; issue filed; milestone v0.3.0
- [x] 1.2 plan:next lists Ready

## 2. Implementation (Qwen; tests titled [lw-chg-027-add-element-set/AC-n])

- [x] 2.1 Shared validateElementSet; add_element validation uses it (AC-2)
- [x] 2.2 add_element apply merges set; properties survive accept (AC-1)
- [x] 2.3 update_element regression test (AC-3)
- [x] 2.4 Pack-icon resolution from persisted properties test (AC-4)
- [x] 2.5 docs/agents.md recipe: properties nested under set.properties; kind vs cloud.kind note
- [x] 2.6 CLI --packs-dir + loader moved to arch-render/headless (AC-5); gates: verify, test:e2e, check:all, coverage --change; fresh clone before push

## 3. Close-out

- [ ] 3.1 PR scenario table; report with check:all exit code
- [ ] 3.2 Status done, archive with merge, plan:next

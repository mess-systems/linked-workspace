# Tasks: lw-chg-020 canvas type icons (data-driven packs)

## 1. Approval (maintainer) - done 2026-12-10

- [x] 1.1 Chat approval (Pavel: prompt for Mistral to do 026 + OPA rework + 020); issue #71 linked
- [x] 1.2 plan:next lists Ready

## 2. Implementation (Mistral Vibe; tests titled [lw-chg-020-canvas-type-icons/AC-n])

- [ ] 2.1 Pack schema + loader + validation warnings (AC-1, AC-5)
- [ ] 2.2 Icon resolution by provider+kind/type in canvas and headless export (AC-2)
- [ ] 2.3 Fallback path unchanged; no-pack regression e2e (AC-3)
- [ ] 2.4 Fixture pack e2e: data-only addition renders icons (AC-4)
- [ ] 2.5 Library panel pack list with license/source (AC-5)
- [ ] 2.6 Gates: verify, test:e2e, check:all, coverage --change; mutation AC-2/AC-4; fresh clone before push

## 3. Close-out

- [ ] 3.1 PR scenario table; report with check:all exit code
- [ ] 3.2 Status done, archive with merge, plan:next

# Tasks: lw-chg-026 room/view switch state

## 1. Approval (maintainer) - done 2026-12-10

- [x] 1.1 Chat approval (acceptance bug report); issue filed; milestone v0.3.0
- [x] 1.2 plan:next lists Ready

## 2. Implementation (Mistral Vibe; tests titled [lw-chg-026-room-view-switch-state/AC-n])

- [ ] 2.1 Room open/switch: atomic baseline+divergence+modelSaved recompute; per-room save state (AC-1, AC-2)
- [ ] 2.2 selectView: refresh ui.spec/ghosts before repaint; minimap hidden for empty views in same batch (AC-3)
- [ ] 2.3 Minimap/canvas same-revision guarantee; e2e pixel assertion across view switches (AC-4)
- [ ] 2.4 e2e three viewports for AC-1..AC-4; mutation-check AC-1 and AC-3
- [ ] 2.5 Gates: verify, test:e2e, check:all, coverage --change; fresh-clone confirmation before push

## 3. Close-out

- [ ] 3.1 PR scenario table; report with check:all exit code
- [ ] 3.2 Status done, archive with merge, plan:next

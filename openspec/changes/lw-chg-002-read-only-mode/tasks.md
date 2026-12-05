# Tasks

## 1. Design

- [ ] 1.1 Draw LW-UI-021 in Figma (only after the maintainer approves Figma writes)
- [ ] 1.2 Review, then mark ready-for-dev after the maintainer's explicit approval

## 2. Implementation

- [ ] 2.1 Registry of write actions with a disabled state and reason text (verified by AC-1 and AC-2: e2e tests titled with `[lw-chg-002-read-only-mode/AC-n]`)
- [ ] 2.2 Status bar mode indicator (verified by AC-3: e2e test)
- [ ] 2.3 Tests with OpenFastTrace tags `[impl->req~LW-FR-EDT-009~1]` once the requirement file exists

## 3. Close out

- [ ] 3.1 Fill the pull request template: steps and expected result for AC-1 to AC-3, screenshots next to the LW-UI-021 frame
- [ ] 3.2 Mark LW-UI-021 as implemented in docs/design/index.yaml and regenerate docs/plan/NEXT.md

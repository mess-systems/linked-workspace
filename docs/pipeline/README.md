# The pipeline in this repository

```mermaid
flowchart LR
  R[Requirement] --> C[OpenSpec change: proposal, design, tasks, spec]
  C --> A[Acceptance scenarios AC-n with WHEN and THEN]
  A --> P[Approval pull request: status approved]
  P --> N[docs/plan/NEXT.md]
  N --> X[Prompt for the coding agent]
  X --> B[Branch off fresh main, work, AGENT-REPORT]
  B --> S[Scrub: check:all]
  S --> PR[Pull request: archive the change, template body]
  PR --> V[Acceptance: bun run preview, merge]
  V --> Rel[Release]
  Rel --> T[batch-retro]
  T -->|lesson| F[(Factory: check, skill, template, AGENTS.md line)]
```

Step by step, with the artifact each step produces and who may do it:

| Step | Artifact | Template | Who |
|---|---|---|---|
| 1. Requirement | `<PREFIX>-FR-AREA-NNN` file | [templates/requirement.md](templates/requirement.md) | maintainer or agent proposes, maintainer approves |
| 2. OpenSpec change | `openspec/changes/<name>/` with `proposal.md`, `design.md`, `tasks.md`, `specs/<capability>/spec.md` | [templates/openspec/](templates/openspec/) | agent drafts as `proposed` |
| 3. Acceptance scenarios | `#### Scenario: AC-n <title>` with WHEN and THEN in the spec | [templates/openspec/spec.md](templates/openspec/spec.md) | written before implementation; `check:acceptance` validates |
| 4. Approval | a pull request that only sets `Status: approved` | | maintainer |
| 5. Plan | `docs/plan/NEXT.md` from `bun run plan:next` | | generated, never edited by hand |
| 6. Prompt | short prompt for the coding agent | [prompts/agent-prompt.md](prompts/agent-prompt.md) | maintainer |
| 7. Work | branch off fresh main, commits, `AGENT-REPORT-<change>.md`, no push by the agent unless the task says so. When merge-ready: `Status: done`, `openspec archive`, `bun run plan:next`, in the same pull request | skill `implement-change` | coding agent |
| 8. Scrub | `bun run check:all` and a look at the findings before anything is pushed | | maintainer or agent, findings shown to the maintainer |
| 9. Pull request | body from `.github/pull_request_template.md` and one type label; the change is already archived in this branch | | the pushed branch's owner |
| 10. Acceptance | `bun run preview`, walk through the scenarios, merge | | maintainer; merging is the acceptance |
| 11. Release | milestone, tag by a person, draft release from `.github/workflows/release.yml`, notes by requirement with `bun run release:notes` | | maintainer |
| 12. Retro | lessons promoted to the strongest guardrail, starting from the report's Friction log | skill `batch-retro` | maintainer with the agent |

Labels used by release notes: `feature`, `fix`, `docs`, `ci`, `chore`, `breaking`, `skip-release-notes`. Create them once:

```bash
gh label create feature --color 0e8a16 --description "New capability"
gh label create fix --color d73a4a --description "Bug fix"
gh label create docs --color 0075ca --description "Documentation only"
gh label create ci --color ededed --description "CI and tooling"
gh label create chore --color ededed --description "Maintenance"
gh label create breaking --color b60205 --description "Breaks existing users"
gh label create skip-release-notes --color ffffff --description "Leave out of release notes"
```

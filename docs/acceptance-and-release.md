# Acceptance and releases

How a change is accepted, how a person looks at it, and how a release is written. Decision record: [ADR-018](adr/ADR-018-acceptance-and-release-notes.md).

## Acceptance

1. The OpenSpec change holds acceptance scenarios in user terms, each with a stable id: `#### Scenario: AC-1 <title>` with WHEN and THEN bullets. The reference is `<change-name>/AC-<n>`. See [openspec/README.md](../openspec/README.md).
2. Tests carry the reference in their title, for example `[lw-chg-002-read-only-mode/AC-1] create button is disabled`.
3. The pull request body follows [`.github/pull_request_template.md`](../.github/pull_request_template.md): ids, one command to start the review stand, steps and expected result per scenario, screenshots per viewport next to the Figma frame, deviations, known limitations. The agent's final report is that body.
4. The maintainer starts the stand, walks through the scenarios, and merges. **Merging the pull request is the acceptance.** If a scenario fails, the maintainer comments and does not merge.

Work that predates this flow (for example the visual components batches) is accepted the old way: by hand-testing the branch.

## Review stand

```bash
bun run preview                      # http://127.0.0.1:8180/
PORT=8200 bun run preview            # another port
bun run preview -- --mock-agent      # also starts the mock model, so the agent dock answers
bun run preview -- --no-build        # skip the build when dist/ is current
```

- Builds the app, then runs it in the foreground with a throwaway copy of `tools/fixtures/workspace`. Nothing is written to the repository. Ctrl+C stops the server and deletes the copy.
- Needs no secrets. The agent is off unless you pass `--mock-agent`; the mock model answers to the keywords `echo`, `propose`, `slow`, `fail401`, `fail500`, `empty`.
- Refuses to start when the port is busy and names a free alternative. It never reuses a running server.
- The app server listens on all interfaces. Run the stand on a network you trust.
- Roles: by default everyone is an admin (`AUTH_MODE=no-auth`). To look at a view without write access, use the role simulation described in the change (for example `AUTH_MODE=proxy-headers` with `bun run collab:test:viewer`).

A per-pull-request preview deployment (for example on Cloudflare) is a possible later step. It is not implemented.

## Releases

Plan: a GitHub Milestone (`v0.2.0`) collects issues and pull requests. Fact: the GitHub Release and its tag. Releases, tags and published notes are made by a person.

Every pull request carries:

- one type label: `feature`, `fix`, `docs`, `ci` or `chore` (the existing GitHub labels `enhancement`, `bug` and `documentation` count too), plus `breaking` when it breaks users, or `skip-release-notes` to leave it out;
- the milestone;
- the requirement ids in the body (`Requirements: LW-FR-...`).

Flow:

1. Merge the pull requests of the milestone. Check that none is missing a label or requirement ids.
2. Draft the notes grouped by requirement id: `bun run release:notes -- --milestone v0.2.0 --out RELEASE-NOTES-v0.2.0.md` (needs the GitHub CLI, signed in). The output is a draft. Edit it.
3. Create the GitHub Release for the tag. Use "Generate release notes" for the category list (configured in [`.github/release.yml`](../.github/release.yml)) and paste or merge the per-requirement section from the draft.
4. Close the milestone. OpenSpec changes are not archived here: a merge-ready change is archived in its implementation pull request (`Status: done`, `openspec archive`, `bun run plan:next`). See [openspec/README.md](../openspec/README.md).

Labels that do not exist yet can be created once by the maintainer:

```bash
gh label create feature --color 0e8a16 --description "New capability"
gh label create fix --color d73a4a --description "Bug fix"
gh label create docs --color 0075ca --description "Documentation only"
gh label create ci --color ededed --description "CI and tooling"
gh label create chore --color ededed --description "Maintenance"
gh label create breaking --color b60205 --description "Breaks existing users"
gh label create skip-release-notes --color ffffff --description "Leave out of release notes"
```

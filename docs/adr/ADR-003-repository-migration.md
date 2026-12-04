# ADR-003. Move to the mess-systems organisation

Status: Accepted
Date: 2026-10-27

## Context

The code currently lives in the author's personal private repository. Commit history, branches and working files contain ties to the author's local infrastructure: addresses, hostnames, paths, environment settings. Removing that data from current files does not remove it from git history.

Public mess.systems repositories are kept in Forgejo (primary) and on GitHub (mirror) in the mess-systems organisation.

## Decision

- A new repository `mess-systems/linked-workspace` is created (name per ADR-002, with the 27 November 2026 update).
- The code is moved after the cleanup (phase 1) in a single initial commit. The history of the personal repository is not transferred.
- The personal repository stays private and is not used for further development. It is kept as the author's archive.
- The default branch is `main`; changes go only through a pull request with CI checks.
- Before the first push to the public repository, a secret scan (gitleaks) is run over the whole tree, plus a check against the list of forbidden patterns.
- The repository receives `LICENSE`, `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, and a `docs/adr` folder with this project's ADRs.

## Consequences

- The development history from before the move is not visible publicly. A short account of the path taken can be given in `docs/history.md` without links to the personal repository.
- Open branches of the personal repository are not transferred. Needed changes move as tasks in the new repository.
- Authorship of the initial commit: mess.systems. Later commits are signed by the contributors (DCO per ADR-001).
- If a leak is found after publication, fixing it requires rewriting the history of the public repository. That is why the check before the first push is mandatory and is done twice: in CI and by hand.

## Alternatives

- Make the current repository public. Impossible without rewriting history: data about the author's infrastructure would remain in old commits and branches.
- Rewrite history (git filter-repo) and publish it. Keeps the history, but the risk of missing data in one of dozens of commits and branches is higher than the value of that history.
- Transfer with history of the default branch only. The same risks on a smaller scale.

## Update 2026-11-27

The repository name is `mess-systems/linked-workspace`, per the name choice in ADR-002. The history of the source tree is not transferred into the public repository: publication is a single initial commit after cleanup.

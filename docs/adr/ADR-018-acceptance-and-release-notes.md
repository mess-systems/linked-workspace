---
status: "proposed"
date: 2026-12-05
decision-makers: maintainer
consulted: research agent
informed: contributors and coding agents
---

# ADR-018. Acceptance scenarios, review stand and release notes

## Context and Problem Statement

[ADR-016](ADR-016-requirements-design-spec-workflow.md) defines how work is specified and gated, and [ADR-017](ADR-017-agent-context-in-repository.md) keeps agent procedures in the repository. Two gaps remain. First, the maintainer who accepts a change has no fixed list of what to try: acceptance is hand-testing guided by the agent's free-form report. Second, nothing links a merged pull request to the requirement it serves, so release notes would be written from memory.

## Decision Drivers

* Acceptance must be repeatable by a person who did not write the change, in user terms, in minutes.
* The same text should serve the spec, the tests, the pull request and the report, so nothing is retyped.
* A reviewer must be able to start the product with sample data with one command and no secrets.
* Release notes should follow requirement ids, because the requirements are what users were promised.
* No new service, no new dependency, no external writes by agents.

## Considered Options

* Keep free-form agent reports and write release notes by hand.
* A custom spec schema or a tracker plugin for acceptance criteria.
* OpenSpec scenarios with stable ids, a pull request template, a local review stand, and labels plus requirement ids for release notes.

## Decision Outcome

Chosen option: "OpenSpec scenarios with stable ids, a pull request template, a local review stand, and labels plus requirement ids for release notes", because it uses the formats the project already has and adds only conventions and two small scripts.

* **Scenarios.** Every OpenSpec change states acceptance scenarios in user terms, using the OpenSpec format `#### Scenario:` with WHEN and THEN bullets. The title starts with a stable id `AC-<n>`; the reference used by tests and pull requests is `<change-name>/AC-<n>`. Rules live in `openspec/config.yaml` (`rules.specs`) and `openspec/README.md`. `bun run check:acceptance` checks ids and uniqueness. A short exemption for `lw-chg-001-inspector` (approved before the rule) was lifted once ids were added to that change.
* **Open questions.** Where a requirement does not state a behavior, the change says so in an "Open Questions" section of `design.md`. Scenarios never invent behavior.
* **Pull request template.** `.github/pull_request_template.md` holds: issue, change, requirement and design ids; the review stand command; steps, expected result and a checkbox per scenario; e2e screenshots per viewport next to the Figma frame; deviations from the spec; known limitations. The agent's final report is the filled template (see the `implement-change` skill).
* **Acceptance.** The maintainer walks through the scenarios on the review stand. **Merging the pull request is the acceptance.** Agents leave the checkboxes unticked and never merge.
* **Review stand.** `bun run preview` builds the app and runs it in the foreground on a free port (default 8180, `PORT` overrides) with a throwaway copy of the fixture data. It needs no secrets, offers a mock model with `--mock-agent`, and refuses a busy port with a message.
* **Release notes.** Each pull request carries one type label, a milestone and requirement ids. `.github/release.yml` defines the categories for GitHub's generated notes. `bun run release:notes -- --milestone vX.Y.Z` drafts notes grouped by requirement id from the merged pull requests of a milestone. A person edits the draft and publishes the GitHub Release. Flow: milestone, merged pull requests, draft notes, GitHub Release.

### Consequences

* Good, because acceptance has one checklist that the spec, tests and pull request share.
* Good, because the stand and the template make review a short, predictable task.
* Good, because requirement ids in pull requests give traceable release notes without a separate tool.
* Bad, because every change now needs scenarios written and kept in step with the spec.
* Bad, because the quality of the notes depends on labels and ids being present; the script only flags what is missing.
* Bad, because the review stand binds all interfaces like the app server and is meant for a trusted network.
* Bad, because the labels and milestone must be created by the maintainer in GitHub once.

### Confirmation

`bun run check:acceptance` (also a CI step) and `scripts/check-acceptance.test.ts`; `scripts/preview.test.ts`; `scripts/release-notes.test.ts`, which also checks that `.github/release.yml` and the script use the same categories. Review of pull requests that touch the template.

## Pros and Cons of the Options

### Keep free-form agent reports and write release notes by hand

* Good, because it needs nothing new.
* Bad, because acceptance depends on each report and release notes depend on memory.

### A custom spec schema or a tracker plugin

* Good, because ids and checks could be enforced by the tool.
* Bad, because it adds a dependency and a format to maintain, while OpenSpec rules and a small checker are enough.

### OpenSpec scenarios, template, stand, labels and ids

* Good, because it reuses OpenSpec, GitHub and Bun only.
* Bad, because it relies on discipline plus a light check.

## More Information

* A per-pull-request preview deployment (for example on Cloudflare) would let a reviewer open the change without a local checkout. It is a later option and is not implemented here; it would need its own decision about hosting, data and access.
* A CI check that every pull request has a label, a milestone and requirement ids is a possible follow-up once the labels exist.
* Sources checked on 2026-12-05: OpenSpec documentation (spec format, `#### Scenario:`); the GitHub documentation page "Automatically generated release notes".

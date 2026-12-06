---
status: "proposed"
date: 2026-12-06
decision-makers: maintainer
consulted: none
informed: contributors and coding agents
---

# ADR-021. Adopt the app-factory template and keep the project-specific parts

## Context and Problem Statement

[mess-systems/app-factory](https://github.com/mess-systems/app-factory) is a Copier template with the pipeline that linked-workspace grew in its first batches: checks, skills, report and pull request templates, CODEOWNERS, Renovate configuration. Its first release (`v0.1.0`) was seeded from this repository, so most of its content exists here in an earlier or more specific form. How does linked-workspace take the factory's improvements and keep receiving them, without losing what is specific to this project?

## Decision Drivers

* Lessons found in one project should reach all projects as a template update, not as a longer prompt.
* A check or gate of this repository must not get weaker by moving to the template version.
* One version of each thing: no old and new configuration side by side.
* `copier update` must keep working, so the answers file is committed and project-owned files are few and named.

## Considered Options

* Stay as is and copy factory changes by hand.
* Replace every project script with the factory version.
* Adopt the template with `copier copy`, take what adds value, keep the project versions where the template would regress them, and record both lists.

## Decision Outcome

Chosen option: "adopt the template and keep the project parts", because it is the only option that gives updates and loses no gate.

Template `v0.1.0` is applied with the documented `--skip` list (`AGENTS.md`, `.github/workflows/ci.yml`, `.github/pull_request_template.md`). The answers are committed in `.copier-answers.yml`.

Taken from the template:

- `tools/pipeline-checks/` (not edited here), used for `check:skills`, `check:thresholds`, the generic `forbidden` rules, the report check and `logged` runs.
- The lint rule `no-use-before-define` through `eslint.config.mjs` and `bun run lint` (lesson L-001), part of `bun run verify` and CI.
- `pipeline/forbidden.json` with the project settings of the generic scan (hosts, localisation paths, the example address plan of the cloud template).
- Skills `batch-retro` and `e2e-browser-testing`; the Thresholds, long-run log and todo-list rules in `implement-change`; the mirror-URL recovery step in `add-dependency`.
- `CODEOWNERS`, `renovate.json`, the release draft workflow and the weekly `copier check-update` workflow.
- The report additions: calibrated thresholds, and a Friction log (per detour: what broke, time lost, cause, guardrail that would prevent it; raw agent logs are not stored or published).

Kept from this repository, because the template version is weaker or generic:

- `scripts/plan-next*.ts`: the template plan has no design-index gate (Figma status and drift).
- `scripts/check-acceptance*.ts`: the template does not skip proposal-only changes (ADR-016).
- `scripts/check-lockfile*.ts`: stricter than the template (requires the tarball URL). After `bun add`, run `bun run lockfile:fill-urls`: Bun 1.4.4 writes empty URLs for the default registry and clears existing ones on the next add. The script fills only empty slots with the canonical `https://registry.npmjs.org/...` URL.
- `scripts/check-forbidden.sh`: private-context terms and history scan are not in the template. Both scanners run under `bun run check:forbidden`.
- `scripts/check-boundaries.ts`, `scripts/release-notes*.ts`, brand token sync.
- CI job `build-test` (name kept for branch protection), `AGENTS.md`, the pull request template ("Closes" and Figma fields), `propose-change`, `implement-change`, `add-dependency` and `visual-check-against-frame` with their project rules, `.agents/README.md`, `AGENTS.local.example.md`, the ADR template (MADR 4.0 with project ids), `.github/release.yml`.

Dropped as duplicates: the template skill `visual-check-against-design` (this repository has `visual-check-against-frame`), the starter `src/` files, and `scripts/check-skills.test.ts` (covered by `check:skills`).

### Consequences

* Good, because factory lessons now arrive through `copier update` and Renovate.
* Good, because the lint rule and the threshold guard come with the template.
* Bad, because project versions of kept files conflict with the template at each update; resolve them by hand. `visual-check-against-design` and the starter files come back at the first update and are deleted again.
* Bad, because two scanners and two copies of the allowed-host list exist until the project rules move into `pipeline/forbidden.json`.

### Confirmation

`bun run check:all`, `bun run verify` and CI. `copier update` in a clean tree shows the remaining differences.

## More Information

Follow-ups: move the plan design gate, the proposal-only exemption and the strict lockfile rule into the factory, then drop the project copies. Move the project scan rules from `check-forbidden.sh` into `pipeline/forbidden.json`.

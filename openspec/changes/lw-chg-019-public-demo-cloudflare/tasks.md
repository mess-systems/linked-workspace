# Tasks

> **Update 2026-12-27.** The maintainer decided that the demo is not public. It lives only inside the private network, at `demo.gov.ext.svc.mess.systems`, and is reachable after connecting through `vpn.mess.systems`. It has no name in public DNS. How the Cloudflare deployment is kept reachable only from the private network is not decided yet.

Depends on: none. Start only when these are on `origin/main`.

Order: 0, then 1 and 2 in parallel, then 3, 4, 5, 6, 7. Each group may be its own pull request. Every pull request lists the scenarios it covers, with steps, expected result and test title. Nothing in this change touches the Cloudflare account or DNS; groups 1 and 5 contain steps that only the maintainer runs, and the agent stops before them.

## 0. Frames

- [x] 0.1 Draw the missing frames in the Figma file `linked-workspace-editor-UI`: start page with the check, status pages (full, paused, session ended, check failed), "Connect your agent" panel, demo footer. Add them to `docs/design/index.yaml` with new `LW-UI-NNN` ids. Writes only in that file, under the 2026-12-06 rule; "Ready for dev" stays with the maintainer. Done: LW-UI-025 to LW-UI-034 on the page "Public demo 2026-12-06", node ids in `design.md`; the editor frames show the AWS example workspace (supports AC-1, AC-5, AC-9, AC-14, AC-15).

## 1. Measure before choosing (#44)

- [x] 1.1 Re-read the Containers pages linked in `design.md` and record every difference. With Docker locally: image size, memory and CPU of one idle editor and of one editor with a layout run, start time of the server. Run a one-session test on the maintainer's Cloudflare account **only after the maintainer's explicit OK**: cold start, real memory use, whether `basic` is enough. Decide the instance type and the monthly budget default. Output: `docs/demo-measurements.md` (no account id, no host names other than `demo.gov.ext.svc.mess.systems` and `workers.dev` patterns). Verified by: the document and the values it sets in `wrangler.jsonc` (supports AC-5, AC-9).

## 2. Server demo mode (#44)

- [x] 2.1 `DEMO_MODE` and `SOURCE_REF` in the one config schema of `apps/workspace/src/config.ts`; `DEMO_MODE=1` without a valid `SOURCE_REF` stops the process before it accepts connections. Verified by AC-15 (config part).
- [x] 2.2 Agent off in demo mode: no Agent button, dock or settings; agent settings and agent diagram routes answer not found. Verified by AC-13 (e2e with `DEMO_MODE=1` and `AGENT_*` set).
- [x] 2.3 Footer with AGPL-3.0-only and the permanent source link, i18n in en, ru and zh-CN, no overflow at the three standard viewports. Verified by AC-15 (e2e).
- [x] 2.4 "Connect your agent" panel showing `DEMO_MCP_URL` with a copy button (hidden when the variable is unset). Verified by AC-14 (e2e reads the address from the panel).
- [x] 2.5 Sample workspace of the demo: `tools/fixtures/demo-workspace/` with the model "Serverless web app" (elements and relations of `design.md`) and English wiki pages `index.md` and `overview.md`, example addresses only. The `Dockerfile` also copies it to `/data/demo-workspace` (the default seed of the normal image is unchanged) and the Worker sets `DATA_DIR=/data/demo-workspace`. Verified by AC-19 (a vitest test reads the fixture, checks the elements, types, relations and labels, and runs the model validation of the CLI) and by AC-4.

## 3. Worker core, platform neutral (#44)

- [x] 3.1 `deploy/cloudflare/src/core/`: session and MCP tokens, cookie, Turnstile verifier interface, Admission ledger over a SQL interface, request router, header filtering. Verified by AC-1, AC-2, AC-3, AC-11.
- [x] 3.2 Ledger rules: session cap, idle and maximum length with an injected clock, per-address burst and daily limits (addresses stored as a keyed hash, removed after two days), monthly budget with reservation and refund, release of expired leases. Verified by AC-5, AC-6, AC-7, AC-8, AC-9, AC-10.
- [x] 3.3 `ProcessBackend` for tests: one real workspace server process per session on a free port, the demo sample workspace of task 2.5 copied per session. Verified by AC-4 and AC-14 (a made-up address never reaches a backend).
- [x] 3.4 Integration tests against the real router, the real SQLite ledger, the real workspace server and a local Siteverify server that implements the documented request and response. Each test title carries `[lw-chg-019-public-demo-cloudflare/AC-n]`.

## 4. Cloudflare adapter and configuration (#44)

- [x] 4.1 `deploy/cloudflare/src/cf/`: Session and Admission Durable Object classes, Rate Limiting binding for the burst limit, HTTP and WebSocket bridge to port 8080, readiness probe on the health endpoint, idle and deadline alarms, `setInactivityTimeout`, `destroy()` at the deadline. Container started with `enableInternet: false`, no intercepts, and the environment listed in `design.md`. Verified by AC-12 (a recording `ctx.container` shows the start options and the environment) and by the integration tests of group 3 through the shared interfaces.
- [x] 4.2 `wrangler.jsonc`: `durable_object` scheduling policy, image from the root `Dockerfile` with the repository root as build context, Durable Object classes with SQLite storage, rate limit binding, variables of `design.md` with their defaults, public Turnstile site key placeholder, **no** `routes` entry, `workers_dev` on for the first test. Secrets are never in the file. Verified by `wrangler deploy --dry-run` in the pull request and by a test that fails when the file contains a `routes` entry, a secret-looking value or an account identifier.
- [x] 4.3 Add `wrangler` and `@cloudflare/workers-types` through the `add-dependency` skill; `bun run check:lockfile` stays green.

## 5. Deploy and operations (#44)

- [x] 5.1 `deploy/cloudflare/deploy.sh`: sets `SOURCE_REF` from `git rev-parse HEAD`; stops before any build when the tree is dirty or the commit is not an ancestor of `origin/main`. Verified by AC-16 (test with temporary git repositories).
- [x] 5.2 `deploy/cloudflare/smoke.sh`: against a given base URL, checks the start page, a refused start without a token, the footer link, the agent routes, and (with Cloudflare's dummy test keys, if the maintainer agrees, Open Question 9) a full start and a made-up MCP address. Not a scenario test; its result is a manual line in the pull request.
- [x] 5.3 `docs/demo-operations.md`: the maintainer's steps from `design.md` (alerts, spending limit for Workers, Durable Objects alert only, Turnstile widget, secrets, internal publication, manual stop, first cost check). No account id, no e-mail address, no token. Verified by the forbidden-pattern check and review.
- [ ] 5.4 After the first approved test deploy: look at Billable Usage and record whether Containers cost appears there, in `docs/demo-measurements.md`.

## 6. Documentation (#44)

- [x] 6.1 ADR-020 (MADR 4.0): demo on Cloudflare Containers, demo address `demo.gov.ext.svc.mess.systems` instead of the `linked-workspace.x.mess.systems` of ADR-002, AGPL source offer in demo mode, cost ceiling by code. Add it to the ADR index. Done in the approval pull request (`docs/adr/ADR-020-public-demo-on-cloudflare.md`).
- [x] 6.2 README: name the demo and its limits, replace "no mess.systems-hosted service", "Not a hosted service" and "There is no public hosted instance" with the truth, keep the warning for self-run instances. The example address and the `x.mess.systems` demo reservation are already replaced (approval pull request). `SECURITY.md` and `ROADMAP.md`: the same correction. `docs/deployment.md`: a short section "Public demo" pointing to the runbook. Verified by AC-17 and AC-18 (vitest reads the files).
- [x] 6.3 A vitest test for AC-18 that reads every tracked file (`git ls-files`) and fails when one contains the former internal gateway example address, which the test builds from parts so the test file stays clean, or when an agent address example differs from `https://llm.example.com/v1`. The fixture in `scripts/check-forbidden.test.ts` already uses the new address. Verified by AC-18.

## 7. Tests and close out

- [x] 7.1 Every scenario AC-1 to AC-19 has a test whose title carries `[lw-chg-019-public-demo-cloudflare/AC-n]`. UI scenarios are Playwright e2e; the others are integration tests as in `design.md`. No placeholder tests: a test that asserts only that something exists or that `true` is true does not count, and a scenario without a real test is reported as not done.
- [x] 7.2 `bun run verify`, `bun run test:e2e`, `bun run check:plan`, `bun run check:acceptance`, `bash scripts/check-forbidden.sh` and `bun run check:lockfile` pass.
- [x] 7.3 **AGENT-REPORT is mandatory.** Write `AGENT-REPORT-lw-chg-019-public-demo-cloudflare.md` from `.github/pull_request_template.md` (not committed), paste it as the pull request body and as the final reply. A pull request without it, or with unticked-but-claimed scenarios, is not accepted. Report every changed file outside the named paths.
- [x] 7.4 Pull request description lists every scenario with steps, expected result and test title.
- [x] 7.5 Mark the change done and regenerate `docs/plan/NEXT.md` after merge.
- [ ] 7.6 Update the coverage rows in mess-systems/requirements when the requirement of Open Question 1 exists.

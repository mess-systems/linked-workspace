# Design

## Context

The maintainer wants a public demo of linked-workspace at `https://demo.mess.systems`. Decisions of 2026-12-06: Workers Paid is active, the subdomain is `demo.mess.systems`, and the spend above the subscription is capped at 5 US dollars a month. The base is variant C of the Cloudflare evaluation: the whole Bun server from the existing `Dockerfile` in a Cloudflare container, one container per visitor session, with `/mcp` proxied to the container of the same session. The server is one process with file-based data (`DATA_DIR`), a Yjs WebSocket and an MCP endpoint at `/mcp` (README, `docs/deployment.md`).

Facts used below were read on 2026-12-06 from developers.cloudflare.com. They are linked where they matter. Cloudflare marks the Durable Object scheduling policy of Containers as public beta and the older `default` policy as deprecated, so names and limits can change; task 1.1 re-checks them.

## Goals / Non-Goals

**Goals:**

- A visitor presses one button and gets a private, writable copy of the sample workspace (an example AWS serverless web application), with live canvas, wiki, proposals and MCP.
- A bot cannot start containers: a Turnstile check guards the start button, and the server-side check cannot be skipped.
- Running cost is bounded by code, because the platform has no hard cap for Containers compute (see "Spend controls").
- The AGPL-3.0-only source offer is visible in the running demo and points to the exact version that runs.
- Nothing outside the sample data can leave the container: no outbound internet, no secrets inside the image.

**Non-Goals:**

- Accounts, saved or shared sessions, a second instance for a team, a hosted service for other people's models.
- The built-in diagram agent in the demo. Visitors bring their own agent through MCP.
- A CI deployment workflow. The maintainer deploys by hand (task group 5).
- Changes to the Cloudflare account or to DNS by an agent.

## Decisions

### Request flow

```mermaid
flowchart LR
  V["Visitor browser"] -->|"GET /, POST /start"| W["Worker (demo.mess.systems)"]
  A["Visitor's own MCP client"] -->|"/mcp/SESSION.MAC"| W
  W -->|"siteverify"| T["Turnstile"]
  W -->|"acquire / release"| L["Admission Durable Object (one, global)"]
  W -->|"proxy by session id"| S["Session Durable Object (one per session)"]
  S -->|"start, destroy"| C["Container: the existing image, one per session"]
```

1. `GET /` without a valid session cookie returns the start page: a short explanation, the Turnstile widget and a "Start demo" button.
2. `POST /start` carries the Turnstile token. The Worker checks, in this order: the secrets are configured (otherwise 503, never "skip the check"), the per-address burst limit, the Turnstile token with Siteverify (success, the hostname equals the demo hostname, and the token is not reused), then asks the Admission object for a slot. On success it creates a session, sets the cookie and redirects to `/`.
3. Every other path with a valid cookie is forwarded to the Session object of that session, which starts its container on first use, waits for the health endpoint, and forwards HTTP and WebSocket traffic to port 8080.
4. `/mcp/<session>.<mac>` is forwarded to the same Session object with the path rewritten to `/mcp`. A wrong or expired address is answered by the Worker and never reaches a container.

### Session identity

- Session id: 128 random bits, base64url.
- Cookie `__Host-lw-demo=<id>.<expires>.<mac>`, `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, no `Domain`; `mac` is HMAC-SHA-256 over `cookie:<id>.<expires>` with the Worker secret `SESSION_KEY`.
- MCP address: `https://demo.mess.systems/mcp/<id>.<mac>` with a different HMAC label (`mcp:<id>`), so a leaked MCP address does not give browser access and the other way round. The Worker computes it at session start and hands it to the container in the environment variable `DEMO_MCP_URL`; the editor shows it in a "Connect your agent" panel with a copy button. The address is a bearer secret: it is never logged and dies with the session.
- The Worker removes `Cookie` and `Authorization` before it forwards a request into the container, and removes the `CF-*` and `X-Forwarded-*` headers.
- The container runs with `AUTH_MODE=no-auth` and `POLICY_MODE=allow-all`. That is acceptable only because every visitor has an isolated instance. MCP callers without a principal are `agent` principals and can only propose (README, "Connect an agent"), so the visitor still accepts every agent change in the review panel.

### Guard rails (all in the Worker, all configurable by variables)

| Setting | Default | Meaning |
|---|---|---|
| `MAX_SESSIONS` | 3 | Running sessions at once. The Admission object counts them. Beyond that: 503 with `Retry-After` and a friendly page. |
| `IDLE_MINUTES` | 3 | No page load, API call, MCP call or WebSocket message from the visitor for this long ends the session. This is the "short sleep". |
| `SESSION_MAX_MINUTES` | 20 | Hard end of a session, even when a tab stays open. An open Yjs WebSocket otherwise keeps a Durable Object, and so its container, awake forever. |
| `START_BURST_PER_MINUTE` | 3 | Per-address burst limit with the Workers Rate Limiting binding. Cloudflare says these limits are approximate per location. |
| `STARTS_PER_ADDRESS_PER_DAY` | 10 | Strict per-address count in the Admission object. Addresses are stored only as a keyed hash and are deleted after two days. |
| `MONTHLY_CONTAINER_MINUTES` | 6000 for `basic`, 3000 for `standard-1` | Budget of container time per calendar month (UTC). The Admission object reserves `SESSION_MAX_MINUTES` at start and returns the unused part at the end. At zero: 503 and a page that says when the demo returns. |
| `DEMO_PAUSED` | off | A variable that makes `/start` answer "paused". It is the manual stop switch (see "Operations"). |

The `default` scheduling policy has a `max_instances` setting, but that policy is deprecated and the `durable_object` policy does not support it ("Enforce any per-application cap in application code", [migration guide](https://developers.cloudflare.com/containers/guides/migrate-to-durable-object-scheduling-policy/)). This change uses the `durable_object` policy, so the cap is the Admission object. Platform backstops: the container is started with `setInactivityTimeout`, and the session object destroys the container from an alarm at its deadline. Pending alarms are held, not lost, if a Durable Object spending limit ever blocks the object, which is one reason to use only an alert, not a limit, for Durable Objects (see "Spend controls").

How the monthly default was derived (estimate from the [Containers pricing page](https://developers.cloudflare.com/containers/platform/pricing/), to be re-checked in task 1.1; included monthly usage: 25 GiB-hours of memory, 375 vCPU-minutes, 200 GB-hours of disk):

| Instance type | Memory + disk per hour above the included usage | CPU per hour if fully busy | Budget | Worst case above the subscription |
|---|---|---|---|---|
| `basic` (1/4 vCPU, 1 GiB, 4 GB) | 0.010 USD | 0.018 USD | 100 container-hours | about 2.1 USD |
| `standard-1` (1/2 vCPU, 4 GiB, 8 GB) | 0.038 USD | 0.036 USD | 50 container-hours | about 3.0 USD |

Both leave at least 2 USD of the 5 USD for Worker requests, Durable Object duration, logs and anything not modelled. Which type is used is decided by measurement (task 1.1); `basic` may be too small for the layout engine.

### Container start

- Scheduling policy `durable_object`, image `base` built from the repository `Dockerfile` with the repository root as build context, `linux/amd64`.
- `ctx.container.start({ image, instance, enableInternet: false, env })`, with no outbound intercepts. With `enableInternet: false` only intercepted HTTP(S) can leave the container, so with no intercept nothing leaves ([outbound traffic](https://developers.cloudflare.com/containers/configuration/outbound-traffic/)).
- Environment: `AUTH_MODE=no-auth`, `POLICY_MODE=allow-all`, `DEMO_MODE=1`, `SOURCE_REF`, `DEMO_MCP_URL`, `DATA_DIR=/data/demo-workspace`, `PORT=8080`. No `AGENT_*`, no secret of any kind.
- The disk comes fresh from the image after every stop, so the sample data resets without code ([FAQ](https://developers.cloudflare.com/containers/faq/)).
- Observability is configured at a sampling rate that keeps log ingestion inside the included usage; container logs use Observability pricing from 2026-12-01.

### Demo mode of the server

- `DEMO_MODE=1` turns the diagram agent off even if `AGENT_*` is set: the Agent button, the agent dock and the agent settings are not shown; `GET/PUT /api/settings/agent`, `POST /api/settings/agent/test` and `/api/agent/diagram` answer "not found" in the structured error form of lw-chg-010 when it is on `main`.
- `DEMO_MODE=1` requires `SOURCE_REF` (a full or abbreviated commit id, or a release tag). A missing or malformed value stops the process before it accepts connections, with a message that names the variable (LW-NFR-OPS-004).
- The footer shows "AGPL-3.0-only" linked to `https://github.com/mess-systems/linked-workspace/blob/<SOURCE_REF>/LICENSE` and "Source code" linked to `https://github.com/mess-systems/linked-workspace/tree/<SOURCE_REF>`. A commit id is a permanent link; a tag is also accepted once releases exist. This is the AGPL-3.0 section 13 offer for a modified version used over a network, kept simple by always showing it in demo mode.
- The deploy script (task 5.1) sets `SOURCE_REF` from `git rev-parse HEAD` and refuses to build when the tree has uncommitted changes or the commit is not an ancestor of `origin/main`, so the link always resolves to what runs.
- Strings go through the existing i18n catalogs (en, ru, zh-CN).

### Sample workspace of the demo

The demo does not start from the fictional mess.systems model of `tools/fixtures/workspace` (that fixture stays the default seed of the normal image and of the tests). The maintainer decided on 2026-12-06 that the example should be a cloud application architecture on AWS. The demo seeds `/data/demo-workspace` from a new fixture, `tools/fixtures/demo-workspace/` (task 2.5), and the Worker starts the container with `DATA_DIR=/data/demo-workspace`. The disk is fresh after every stop, so every session starts from it (AC-4).

The model is called "Serverless web app" (project name in the top bar of the frames). Element types come from the example type catalog `metamodel/archimate-3.2.json`; service names follow the AWS names (Amazon CloudFront, Amazon API Gateway, AWS Lambda, Amazon S3, Amazon DynamoDB).

| Element | Type | Role in the example |
|---|---|---|
| Web user | `BUSINESS_ACTOR` | Opens the site in a browser |
| Amazon CloudFront | `TECHNOLOGY_SERVICE` | Content delivery in front of the site and the API |
| Amazon S3 | `TECHNOLOGY_SERVICE` | Static files of the web app |
| Amazon API Gateway | `TECHNOLOGY_INTERFACE` | HTTP entry point of the API |
| AWS Lambda | `NODE` | Runs the API code |
| Amazon DynamoDB | `SYSTEM_SOFTWARE` | Stores application data |
| orders-api.zip | `ARTIFACT` | The packaged function deployed to AWS Lambda |

| From | To | Label | Relation type |
|---|---|---|---|
| Web user | Amazon CloudFront | HTTPS | `FLOW` |
| Amazon CloudFront | Amazon API Gateway | HTTPS | `FLOW` |
| Amazon CloudFront | Amazon S3 | HTTPS | `FLOW` |
| Amazon API Gateway | AWS Lambda | Invoke | `TRIGGERING` |
| orders-api.zip | AWS Lambda | Deployed to | `ASSOCIATION` |
| AWS Lambda | Amazon DynamoDB | HTTPS | `FLOW` |

The relation types are the intended ones; if the validator of the catalog rejects a type for a pair of element types, the implementer picks an allowed type and keeps the label. The layout is the one in the frames: a row of Web user, Amazon CloudFront, Amazon API Gateway and AWS Lambda, Amazon S3 under Amazon CloudFront, and orders-api.zip above and Amazon DynamoDB below AWS Lambda, so that nothing is hidden by the "Connect your agent" panel. The wiki has an English index page and an overview page that describe the example and embed its view. Names and addresses are examples only; no real account, region or resource identifier appears. AC-19 tests the content.

### Where the code lives

`deploy/cloudflare/` is a workspace package. `src/core/` holds the platform-neutral logic: session and MCP tokens, the Admission ledger over a small SQL interface, the Turnstile verifier behind an interface, the request router. `src/cf/` holds the thin adapters: the two Durable Object classes, the bindings and the container calls. `wrangler.jsonc`, `Dockerfile` references, `deploy.sh`, `smoke.sh` and the runbook live next to them. Dev dependencies (`wrangler`, `@cloudflare/workers-types`) are added through the `add-dependency` skill; `bun.lock` keeps resolving only from the public registry. Wrangler is used rather than the newer `cf` CLI because the repository already uses Bun scripts and Wrangler supports the `durable_object` policy. The maintainer confirmed Wrangler on 2026-12-06; the `cf` CLI is reconsidered when it is stable.

### Tests (no placeholders)

- Integration tests run the real router and the real ledger (SQLite through `bun:sqlite`) in front of the real workspace server, started as a local Bun process per session by a `ProcessBackend` that implements the same interface as the container adapter. The Turnstile verifier is a local HTTP server that implements the documented Siteverify request and response (`secret`, `response`, `remoteip`; `success`, `error-codes`, `hostname`). Time is injected, so idle, maximum length and month rollover run in seconds.
- UI scenarios are Playwright e2e against `DEMO_MODE=1` (`bun run test:e2e`).
- Documentation scenarios are vitest tests that read the tracked files.
- What only the real platform can prove (a real container start, no outbound internet, the Custom Domain) is not claimed by an AC test of the platform; the adapter is tested against a recording `ctx.container`, and `deploy/cloudflare/smoke.sh` runs against the deployed demo after the maintainer's approval. Its result goes into the pull request as a manual line, never as a ticked scenario.

## Spend controls (what Cloudflare offers, read on 2026-12-06)

**Result: there is no hard spending cap for Containers.** The controls that exist:

| Control | Covers | Blocks usage | Source |
|---|---|---|---|
| Spending limit for Workers | requests and CPU time above included usage, whole account; HTTP visitors get error 1103; static assets keep working | yes | [Workers spending limits](https://developers.cloudflare.com/workers/platform/spend-management/) |
| Spending limit for Durable Objects | requests, duration, SQLite rows, key-value operations above included usage, whole account; open WebSocket messages and running requests continue; pending alarms are held | yes | [Durable Objects spending limits](https://developers.cloudflare.com/durable-objects/platform/spend-management/) |
| Email alert for Workers or Durable Objects | the same spend, at 80 and 100 percent of a threshold | no | [Spending limits and alerts](https://developers.cloudflare.com/billing/manage/spend-management/) |
| Budget alert | account-wide usage-based spend, in dollars, by email | no ("informational only") | [Budget alerts](https://developers.cloudflare.com/billing/manage/budget-alerts/) |
| Billable Usage dashboard | daily cost per product, matches the invoice | no | [Monitor billable usage](https://developers.cloudflare.com/billing/manage/billable-usage/) |

Why this is not enough for Containers: the spending-limit page says limits exist "for Workers and Durable Objects, support for more products is coming soon", lists what counts toward each limit, and Containers memory, CPU and disk are in neither list. "A limit does not guarantee a maximum invoice amount" either: usage reporting and blocking lag. The Workers limit also applies to the whole account, so a test Worker could trip it. The announcement of 2026-11-13 ([blog](https://blog.cloudflare.com/spend-management/)) says "starting with Workers and Durable Objects". The usage-based billing table ([page](https://developers.cloudflare.com/billing/understand/usage-based-billing/)) does not list Containers. Whether Containers cost shows up in a budget alert is therefore unverified; task 5.4 checks the Billable Usage dashboard after the first test run.

So the ceiling is built from layers: the code limits above (the real brake, they bound container-hours), the dashboard alerts (the signal), and a manual stop (the last resort).

## Operations: what the maintainer does in the dashboard

All of this is the maintainer's work. No agent changes the account. The runbook `docs/demo-operations.md` (task 5.3) repeats these steps without any account identifier.

1. **Budget alerts.** Billing, Billable Usage, Create budget alert: one at 2 USD and one at 4 USD, to the maintainer's address ([Budget alerts](https://developers.cloudflare.com/billing/manage/budget-alerts/)). Informational only.
2. **Spending limit for Workers.** Billing, Spend Management, Workers row, Edit the spending limit: for example 3 USD with a notification email ([guide](https://developers.cloudflare.com/billing/manage/spend-management/)). It stops a request flood against the Worker. It does not stop container cost. Note that the spending limit page says a limit created in the dashboard has no notification email until one is added to the policy.
3. **Durable Objects: email alert only, no limit.** Reason (our reading of the page, not a Cloudflare statement): a limit rejects `setAlarm()` and holds pending alarms while open WebSocket messages continue, which could keep a session alive past the end that the alarm is supposed to enforce.
4. **Turnstile widget.** Turnstile, Add widget for hostname `demo.mess.systems`, mode Managed; the site key goes into `wrangler.jsonc` as a public value, the secret key is stored as a Worker secret ([Turnstile](https://developers.cloudflare.com/turnstile/get-started/), [server-side validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)).
5. **Worker secrets.** `TURNSTILE_SECRET` and `SESSION_KEY` (32 random bytes), set in the dashboard or with `wrangler secret put` ([secrets](https://developers.cloudflare.com/workers/configuration/secrets/)). Never in the repository, the image or a log.
6. **Custom Domain** (next section), after the maintainer's explicit OK.
7. **Manual stop.** Set `DEMO_PAUSED` to `1` (new sessions are refused, existing ones end by their timers). Hard stop: detach the Custom Domain, or delete the Container application; deleting an application also deletes its instances ([scheduling policies](https://developers.cloudflare.com/containers/configuration/scheduling-policy/)).
8. **After the first test run:** Workers & Pages, Containers dashboard for status, metrics and logs; Billable Usage for the first real cost.

## DNS record for `demo.mess.systems`

Checked by a public DNS query on 2026-12-06: `demo.mess.systems` does not exist (NXDOMAIN), so there is no CNAME in the way. The zone `mess.systems` is on Cloudflare name servers.

**Chosen: Custom Domain on the Worker.** In `wrangler.jsonc`:

```jsonc
"routes": [{ "pattern": "demo.mess.systems", "custom_domain": true }]
```

or in the dashboard: Workers & Pages, the Worker, Settings, Domains & Routes, Add, Custom Domain, `demo.mess.systems` ([Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)). Cloudflare then creates the DNS record itself (proxied, pointing at the Worker, no origin address to manage) and issues the certificate. All paths of the hostname go to the Worker, which is what we want. The main site and mail records are not touched. To remove the demo, remove the Custom Domain under Domains & Routes and check the zone's DNS records afterwards. When the Custom Domain is deleted, the certificate it created is not deleted automatically and has to be removed under SSL/TLS, Edge Certificates.

**Not chosen: a route plus a placeholder record.** It would need a proxied `AAAA demo 100::` record that the maintainer creates by hand, and it matches only the patterns written in the route. The docs recommend Custom Domains when the Worker is the origin.

**When the record is created.** The committed `wrangler.jsonc` deliberately has no `routes` entry, so a deploy never creates DNS by itself. The first test deploy runs on a `workers.dev` address with `DEMO_PAUSED` on. The maintainer adds the Custom Domain (dashboard, or the `routes` lines above) only after reading the smoke test result and giving an explicit OK. The agents do not create the record. If the maintainer wants the naming standard to decide first, see Open Question 4.

## Risks / Trade-offs

- **Cost.** Bounded by code, not by the platform. Mitigation: budget minutes, session length, session cap, alerts, manual stop. An error in the ledger is the main risk; AC-5, AC-9 and AC-10 cover it.
- **Beta platform.** The `durable_object` policy is beta; names and limits may change. The adapter is thin and the image runs anywhere Docker runs.
- **Abuse of a no-auth editor.** Each visitor is isolated, has no outbound network and a short life. Content typed into the demo is shown only to that visitor. A visitor can still use their container's CPU for the session length. Accepted at this scale.
- **MCP address in a URL.** It can end up in a client log. It lives only as long as the session (20 minutes at most) and gives only the right to propose.
- **Host and Origin checks inside the server.** The server may check the `Host` or `Origin` of requests (CORS in no-auth mode is limited to the local address, LW-NFR-SEC-006). Same-origin browser traffic needs no CORS, but WebSocket and MCP behaviour behind the proxy must be proven by the integration tests and by the smoke test.
- **Cold start.** Typically one to three seconds for the container plus the server start. The start page shows progress and times out with a retry after 60 seconds.

## Figma

Frames drawn on 2026-12-06 under the maintainer's same-day rule (UI without a ready frame is drawn and used at once, under ADR-016 and `AGENTS.md`). They are in the file `linked-workspace-editor-UI`, page "Public demo 2026-12-06" (`98:92`), with English text and example addresses only. The maintainer set "Ready for dev" on all ten frames on 2026-12-06; the agent does not change that status. The editor frames show the sample model above (LW-UI-033, LW-UI-034). Local components on that page: `demo/PageTopBar` (`99:4`), `demo/FooterStrip` (`99:24`), `demo/TurnstileBox` (`100:76`, states Verifying, Success, Failed) and `demo/StatusCard` (`100:45`). PNG copies of the frames are kept outside the repository.

| Design | Frame | Node | Covers |
|---|---|---|---|
| LW-UI-025 | Start page with Turnstile | `102:666` | AC-1, AC-2 |
| LW-UI-026 | Start page, check failed | `102:716` | AC-2 |
| LW-UI-027 | Status: starting | `101:616` | AC-1 (cold start, progress) |
| LW-UI-028 | Status: session ended | `101:660` | AC-6, AC-7 |
| LW-UI-029 | Status: demo is full | `101:704` | AC-5 |
| LW-UI-030 | Status: too many starts | `101:748` | AC-8 |
| LW-UI-031 | Status: paused until next month | `101:792` | AC-9 (also the manual pause switch) |
| LW-UI-032 | Status: not configured | `101:836` | AC-11 |
| LW-UI-033 | Editor with the demo footer and the Connect agent button | `102:256` | AC-13, AC-15 |
| LW-UI-034 | Editor with the Connect your agent panel open | `102:798` (panel `102:930`) | AC-14 |

Notes for the implementation: the editor frames are copies of `42:4`, so the Russian labels of the editor (menus, status bar) are the app's own i18n strings; the demo parts, the project name and the example diagram are new and in English. The built-in Agent button is replaced by "Connect agent". "Paused" has one frame because the spec has one page for the monthly budget (AC-9); the manual `DEMO_PAUSED` switch uses the same page. The start page and status page copy is a first draft; the English strings are final only once the catalogs (Open Question 8) are chosen.

## Requirements

- LW-NFR-SEC-006 (no foreign origin in a deployed instance)
- LW-NFR-SEC-007 (process in the container is not root)
- LW-NFR-OPS-004 (invalid configuration stops the process before it accepts connections)
- LW-NFR-OPS-005 (`/health` and `/ready`, used as the readiness probe)

## Open Questions

1. **No requirement covers a hosted demo.** The requirement set lists "a public service that mess.systems hosts for other people's models" as out of scope, and nothing says how a demo instance is run. Proposal: a new operations requirement in `mess-systems/requirements` (a demo instance isolates visitors, has no outbound network, shows the AGPL source offer) and a security requirement for the start check and the cost ceiling. Ids are the maintainer's to reserve. This change lists no new id until then.
2. **Frames.** Closed on 2026-12-06: drawn as LW-UI-025 to LW-UI-034 (see "Figma").
3. **Other places with the old internal gateway address.** Closed on 2026-12-06: the maintainer said to replace it everywhere. Done in the approval pull request for this decision; AC-18 now covers the whole repository.
4. **Naming standard.** Closed on 2026-12-06: `demo.mess.systems` is for linked-workspace only for now. ADR-020 records it and replaces the `linked-workspace.x.mess.systems` reservation in README, ADR-002 and ADR-004.
5. **Tooling.** Closed on 2026-12-06: Wrangler with `wrangler.jsonc`.
6. **Instance type and disk.** `basic` or `standard-1`, and does the image fit the instance disk ("image size: same as instance disk space")? Decided by task 1.1.
7. **Budget calendar.** The ledger counts a UTC calendar month. Cloudflare counts a billing period that starts when the subscription began. Align the ledger to the subscription day, or leave it as is?
8. **Start page language.** English only, or reuse the en, ru and zh-CN catalogs of the editor? Proposal: the catalogs, chosen by `Accept-Language`.
9. **Real Turnstile test.** Siteverify is faked locally in tests. Cloudflare publishes dummy site and secret keys for testing; the smoke test can use them against the deployed Worker on `workers.dev` before the real keys. Is that wanted?

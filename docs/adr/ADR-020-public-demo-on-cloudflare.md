---
status: "proposed"
date: 2026-12-06
decision-makers: maintainer
consulted: research agent
informed: contributors and coding agents
updated: 2026-12-27, demo moved inside the private network
---

# ADR-020. Demo on Cloudflare Containers, internal only, at demo.gov.ext.svc.mess.systems

## Context and Problem Statement

linked-workspace has no public place where a person can try it. The README, SECURITY.md and ROADMAP.md say that no hosted instance exists, [ADR-002](ADR-002-name-and-platform-x.md) and [ADR-004](ADR-004-contours-and-publishing.md) reserve `linked-workspace.x.mess.systems` for a demo that would run behind a reverse proxy of the mess.systems contour, and no such proxy exists. The maintainer decided on 2026-12-06 to run a public demo on Cloudflare, with Workers Paid active and the spend above the subscription capped at 5 US dollars a month. The editor is one Bun process with file-based data, so the demo is the product itself: one throwaway container per visitor session behind a small Worker.

OpenSpec change: [`lw-chg-019-public-demo-cloudflare`](../../openspec/changes/lw-chg-019-public-demo-cloudflare/proposal.md). Requirements it must keep: LW-NFR-SEC-006, LW-NFR-SEC-007, LW-NFR-OPS-004, LW-NFR-OPS-005. Frames: LW-UI-025 to LW-UI-034 in `docs/design/index.yaml`.

## Decision Drivers

* A visitor must be able to try the full editor without an account.
* Visitors must not see each other, and a bot must not be able to start containers at will.
* The running cost must stay under the ceiling. Cloudflare has no hard spending cap for Containers compute, so the ceiling cannot rest on the platform alone.
* The AGPL-3.0-only source offer for a modified version used over a network must be visible and must point to the version that runs.
* No change to the Cloudflare account or to DNS by an agent.
* One address scheme, with no stale reservations left in the documents.

## Considered Options

* Cloudflare Worker with Durable Objects and one container per session, at `demo.gov.ext.svc.mess.systems`.
* The demo behind the mess.systems reverse proxy at `linked-workspace.x.mess.systems`, as ADR-004 describes.
* One shared instance for all visitors.
* No demo: screenshots and a recorded walkthrough only.

## Decision Outcome

Chosen option: "Cloudflare Worker with Durable Objects and one container per session, at `demo.gov.ext.svc.mess.systems`", because it is the only option that gives every visitor a private writable editor, resets by itself, needs no machine of ours and no inbound port, and can be capped in code.

The details:

* **Address.** The demo is `demo.gov.ext.svc.mess.systems`, internal only, reachable after connecting through `vpn.mess.systems`. Decision of 2026-12-27: the demo is not published in public DNS. The maintainer decided on 2026-12-06 that the host is for linked-workspace only. A demo of another product needs its own decision. This replaces the `linked-workspace.x.mess.systems` demo reservation of ADR-002 and ADR-004. The working-instance address `app.linked-workspace.x.mess.systems` is not affected.
* **Platform.** Cloudflare Containers with the `durable_object` scheduling policy (public beta at the time of writing). The Worker, the Admission Durable Object (session cap, per-address limits, monthly budget) and the Session Durable Object (one per session) are described in the design of the change. The container has no outbound internet and no secret inside the image.
* **Tooling.** Wrangler with `wrangler.jsonc`, run by the maintainer. The newer `cf` CLI is not used until it is stable. The committed file has no `routes` entry, so a deploy never creates DNS. No public Custom Domain is added: the demo must be reachable only from the private network. How the Cloudflare deployment is limited to the private network is not decided yet.
* **Start check.** A Turnstile check guards the start button. A missing secret refuses every start; it never skips the check.
* **Licence offer.** In demo mode the server requires `SOURCE_REF` and shows a footer that names AGPL-3.0-only and links to the licence text and the source of the running commit. The deploy script refuses a tree that is not published.
* **Cost ceiling by code.** The Admission object caps running sessions, session length, starts per address, and container minutes per month. Dashboard alerts and the spending limit for Workers are extra, not the only control.
* **Agent.** The built-in agent is off in the demo. A visitor connects their own agent to the session's own MCP address.
* **Sample workspace.** Every session starts from an example AWS serverless web app (model "Serverless web app", in English), not from the fictional mess.systems model of the normal fixture. The maintainer chose a cloud architecture as the example on 2026-12-06 (AC-19).
* **Example address.** Every example of an agent API address in the repository is `https://llm.example.com/v1`. No internal gateway address appears in any tracked file (AC-18 of the change checks the whole repository).

### Consequences

* Good, because readers of mess.systems posts can try the product in a minute, and nothing they type outlives the session.
* Good, because the cost, the abuse surface and the licence offer are all covered by tests of the change, not by the platform alone.
* Good, because the documents no longer reserve an address nobody will use.
* Bad, because Containers and the `durable_object` policy are in beta, so names and limits can change. The adapter is thin and the image runs anywhere Docker runs.
* Bad, because a no-auth editor can still burn its own container CPU for the session length. This is accepted at this scale.
* Bad, because the README, SECURITY.md and ROADMAP.md must be corrected when the demo is live (task 6.2 of the change), and until then they say that no hosted instance exists.

### Confirmation

The scenarios AC-1 to AC-19 of `lw-chg-019-public-demo-cloudflare`, each with a test whose title carries the scenario id: start check, isolation, cap, idle and maximum session length, per-address limits, monthly budget, missing secrets, no outbound internet, agent off, own MCP address, footer with the source offer, refusal to deploy an unpublished version, README text, the example address and the sample workspace. What only the real platform can prove (a real container start, no outbound internet, the internal publication) is checked by the smoke script after the maintainer's approval and reported as a manual line, never as a ticked scenario.

## Pros and Cons of the Options

### Cloudflare Worker with Durable Objects and one container per session

* Good, because every visitor is isolated and the data resets without code.
* Good, because there is no machine to patch and no inbound port to open.
* Bad, because the platform has no hard cap for Containers compute, so a ledger is needed in code.
* Bad, because the container feature is in beta.

### The demo behind the mess.systems reverse proxy

* Good, because it follows ADR-004 as written.
* Bad, because the proxy and a host for the instance do not exist, and the instance would need its own abuse protection and its own reset.

### One shared instance for all visitors

* Good, because it is the cheapest to run.
* Bad, because visitors would overwrite each other's data and see each other's work, and a single abusive visitor would spoil it for all.

### No demo

* Good, because there is nothing to operate.
* Bad, because the product cannot be tried without running it locally.

## More Information

* [ADR-002](ADR-002-name-and-platform-x.md), [ADR-004](ADR-004-contours-and-publishing.md), [ADR-016](ADR-016-requirements-design-spec-workflow.md).
* OpenSpec change: `openspec/changes/lw-chg-019-public-demo-cloudflare/` (proposal, design, tasks, scenarios).
* Status "proposed" becomes "accepted" when the maintainer merges the pull request that records this decision.

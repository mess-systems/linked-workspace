# Proposal

> **Update 2026-12-27.** The maintainer decided that the demo is not public. It lives only inside the private network, at `demo.gov.ext.svc.mess.systems`, and is reachable after connecting through `vpn.mess.systems`. It has no name in public DNS. How the Cloudflare deployment is kept reachable only from the private network is not decided yet.

## Why

linked-workspace has no public place where a person can try it. The README says "no mess.systems-hosted service" and "do not publish an instance to the internet", which is right for a self-hosted product but leaves readers of mess.systems posts without a demo. The maintainer decided on 2026-12-06 to run a demo on Cloudflare: Workers Paid is bought, the demo address was chosen then, and the spend above the subscription must stay under 5 US dollars a month.

The editor is one Bun process with file-based data and a Yjs WebSocket, so the cheapest honest demo is the product itself: one throwaway container per visitor session, started from the existing `Dockerfile`, behind a small Worker. Data resets by itself, visitors cannot see each other, and the built-in agent stays off. A visitor who wants an agent connects their own through the session's MCP address, which is the "agent proposes, person applies" story of the product.

Cloudflare has no hard spending cap for Containers (Workers and Durable Objects have spending limits, Containers compute does not; see `design.md`). The ceiling therefore has to live in code as well as in the dashboard.

## What Changes

- A Cloudflare Worker in `deploy/cloudflare/` serves a start page with a Turnstile check, starts one container per session, and proxies the editor, the WebSocket and `/mcp` to the container of that session only.
- Platform-independent guard rails in the Worker: a cap on running sessions, a short idle sleep, a hard maximum session length, a per-address start rate limit and a monthly budget of container minutes.
- A `DEMO_MODE` of the workspace server: the diagram agent is off and its endpoints answer "not found", and a footer shows the licence AGPL-3.0-only with a permanent link to the source of the running version (`SOURCE_REF`).
- Documentation: README, SECURITY.md and ROADMAP.md stop saying that no hosted instance exists; every example of an agent API address in the repository becomes `https://llm.example.com/v1`; a runbook for the maintainer (secrets, Turnstile widget, spend alerts, internal publication).
- The sample workspace of the demo is an example AWS serverless web app (model "Serverless web app": Web user, Amazon CloudFront, Amazon API Gateway, AWS Lambda, Amazon S3, Amazon DynamoDB and a deployment artifact), in English, as a new fixture `tools/fixtures/demo-workspace/`. The existing fixture stays the default seed.
- An ADR records the decision, including that the demo address is `demo.gov.ext.svc.mess.systems`, reserved for linked-workspace, and not the `linked-workspace.x.mess.systems` that ADR-002 reserved.

Out of scope: any change to the Cloudflare account or to DNS by an agent (the maintainer does that after approval); a deployment workflow in GitHub Actions; accounts, saved sessions or sharing between visitors; the built-in agent in the demo; authentication (OIDC) of the product; a hosted service for other people's models.

Depends on (must be on `main` before this change starts): none.

## Capabilities

### New Capabilities

- `public-demo`: see `specs/public-demo/spec.md`.

### Modified Capabilities

## Impact

See `design.md` and `tasks.md`.

## Traceability

- Status: approved
- Requirements: LW-NFR-SEC-006, LW-NFR-SEC-007, LW-NFR-OPS-004, LW-NFR-OPS-005
- Design: LW-UI-025, LW-UI-026, LW-UI-027, LW-UI-028, LW-UI-029, LW-UI-030, LW-UI-031, LW-UI-032, LW-UI-033, LW-UI-034
- Milestone: v0.2.0
- Issues: #44
- Approval: the maintainer decided on 2026-12-06 (chat) to run the demo on Cloudflare Containers, to choose the demo address, and to set a spend ceiling of 5 US dollars a month above the subscription. This pull request is the approval PR of ADR-016: merging it by the maintainer records the approval of this text. No requirement covers a hosted demo yet (the requirement set lists a public hosted service as out of scope); the listed requirements are the existing ones the demo must keep, and the missing requirement is Open Question 1. Decisions of 2026-12-06 (chat): the host is for linked-workspace only, the tool is Wrangler, and `https://llm.example.com/v1` is the example address everywhere. The frames LW-UI-025 to LW-UI-034 were drawn under the same-day rule; the maintainer set Ready for dev on them in Figma and decided that the sample workspace of the demo is an AWS serverless web app.

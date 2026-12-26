# Spec Delta

> **Update 2026-12-27.** The maintainer decided that the demo is not public. It lives only inside the private network, at `demo.gov.ext.svc.mess.systems`, and is reachable after connecting through `vpn.mess.systems`. It has no name in public DNS. How the Cloudflare deployment is kept reachable only from the private network is not decided yet.

## Purpose

Acceptance scenarios of `lw-chg-019-public-demo-cloudflare` for `public-demo`. Source: the maintainer's decisions of 2026-12-06 and variant C of the Cloudflare evaluation; related requirements LW-NFR-SEC-006, LW-NFR-SEC-007, LW-NFR-OPS-004, LW-NFR-OPS-005. Ids are stable; tests carry `[lw-chg-019-public-demo-cloudflare/AC-n]` in the title. Every scenario is covered by an e2e or an integration test, never by a placeholder.

## ADDED Requirements

### Requirement: Start a private session

The demo SHALL give each visitor a private, writable copy of the sample workspace (an example AWS serverless web application) after a successful human check.

#### Scenario: AC-1 Start a session

- **WHEN** a visitor opens the demo address, passes the check and presses "Start demo"
- **THEN** the editor opens with the sample workspace of the demo: the model "Serverless web app" (an example AWS architecture) and its English pages
- **AND** the visitor can edit an element and the change is shown on the canvas

#### Scenario: AC-2 Start is refused without a valid check

- **WHEN** a start request has no check token, a wrong token, an expired token or a token that was already used
- **THEN** no session is created and no container is started
- **AND** the page says that the check failed and offers to try again

#### Scenario: AC-3 Sessions are isolated

- **WHEN** two visitors start sessions and the first one renames an element
- **THEN** the second visitor does not see the new name
- **AND** a request that carries the first visitor's session cookie never reaches the second visitor's session
- **AND** the session cookie is marked secure and hidden from page scripts

#### Scenario: AC-4 Every session starts from the sample data

- **WHEN** a visitor ends a session after editing and then starts a new one
- **THEN** the new session shows the original sample workspace without the earlier edits

### Requirement: Bounded use of the demo

The demo SHALL bound its running sessions, their length, the start rate per address and the container time per month.

#### Scenario: AC-5 A full demo says so

- **WHEN** the number of running sessions equals the configured maximum and another visitor presses "Start demo"
- **THEN** the visitor sees that the demo is full and when to try again, with the matching status and a retry hint
- **AND** no new container is started and the running sessions keep working

#### Scenario: AC-6 An idle session ends

- **WHEN** a session has had no activity from its visitor for the configured idle time
- **THEN** the session ends and its place becomes free
- **AND** opening the demo again asks the visitor to start a new session

#### Scenario: AC-7 A session ends at its maximum length

- **WHEN** a visitor keeps the editor open and active past the configured maximum session length
- **THEN** the session ends at that time and the page says so
- **AND** its place becomes free

#### Scenario: AC-8 Starts from one address are limited

- **WHEN** one address asks for more starts than the configured burst or daily limit
- **THEN** further starts from that address are refused with a "too many starts" answer
- **AND** a visitor from another address can still start a session

#### Scenario: AC-9 The monthly budget stops new sessions

- **WHEN** the container minutes reserved or used in the month reach the configured monthly budget
- **THEN** a new start is refused with a page that says the demo is paused until the next month
- **AND** sessions already running end at their normal limits

#### Scenario: AC-10 Counts survive a restart

- **WHEN** the demo service restarts while sessions are running and minutes have been used
- **THEN** the running count, the per-address counts and the used minutes are the same after the restart
- **AND** a session whose lease has run out is released without a report from its container

#### Scenario: AC-11 Missing secrets never open the demo

- **WHEN** the check secret or the signing secret is not configured
- **THEN** every start is refused with a "demo is not configured" answer
- **AND** no session is created and no check is skipped

### Requirement: Contained sessions, agent off, MCP per session

The demo SHALL keep session containers off the internet, keep the built-in agent off and offer each visitor an MCP address of their own session only.

#### Scenario: AC-12 Session containers have no outbound internet

- **WHEN** the demo starts a session container
- **THEN** the container is started with internet access off and without any outbound allow rule
- **AND** its environment holds no secret, no model key and no agent address

#### Scenario: AC-13 The built-in agent is off

- **WHEN** a visitor opens the demo, even when an agent address, key and model are configured for the server
- **THEN** the editor shows no Agent button, agent dock or agent settings
- **AND** the agent settings and agent diagram requests are answered as not found

#### Scenario: AC-14 Own MCP address, own session only

- **WHEN** a visitor copies the MCP address shown in their session and a client calls `canvas_snapshot` and `canvas_act` on it
- **THEN** the proposal appears in the review panel of that visitor's session only
- **AND** other sessions show no such proposal
- **AND** a made-up or ended address is refused before it reaches any container

### Requirement: Licence offer and truthful documentation

The demo SHALL show the AGPL-3.0-only source offer for the running version, and the documentation SHALL describe the demo without the old "no hosted service" claims.

#### Scenario: AC-15 Footer with the source offer

- **WHEN** a visitor looks at the editor in the demo
- **THEN** a footer names AGPL-3.0-only and links to the licence text and to the source of the running version, as a permanent link to that commit or tag
- **AND** a server in demo mode started without a source reference refuses to start and names the missing setting

#### Scenario: AC-16 Deploy refuses an unpublished version

- **WHEN** the maintainer deploys from a tree with uncommitted changes, or from a commit that is not on the public main branch
- **THEN** the deploy stops before any build and says which condition failed

#### Scenario: AC-17 The README describes the demo

- **WHEN** a reader opens the README
- **THEN** it names the demo at `demo.gov.ext.svc.mess.systems`, says that data is temporary, that the agent is off and that no sign-in is needed
- **AND** it no longer says that no hosted service exists, and it still warns against publishing a self-run instance without authentication

#### Scenario: AC-18 One example address, no internal gateway in the repository

- **WHEN** a reader or a tool looks through every tracked file of the repository for an example of the agent API address
- **THEN** the example is `https://llm.example.com/v1` wherever one appears, including the README, `AGENTS.md`, `.env.example`, `deploy/compose.example.yml` and the ADRs
- **AND** no tracked file contains the address of the former internal gateway example (the test builds that string from parts, so the test file does not contain it either)

#### Scenario: AC-19 The sample workspace is the AWS example

- **WHEN** a visitor starts a session
- **THEN** the canvas shows the model "Serverless web app" with exactly these elements: Web user (Business Actor), Amazon CloudFront (Technology Service), Amazon API Gateway (Technology Interface), AWS Lambda (Node), Amazon S3 (Technology Service), Amazon DynamoDB (System Software) and orders-api.zip (Artifact)
- **AND** it shows six relations, each labelled with its protocol or its meaning, as in the frames LW-UI-033 and LW-UI-034
- **AND** all names, labels and wiki pages of the sample workspace are in English and use only example addresses
- **AND** the model passes the validation of the model CLI against the example type catalog

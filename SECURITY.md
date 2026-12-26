# Security policy

linked-workspace is a networked workspace that can hold a model of your systems. Treat security reports as a priority.

## Supported versions

This is a first version, not a formal release. Once releases exist, only the latest release receives security fixes. Do not publish an instance to the internet until authentication and CORS are in place; the demo at `demo.gov.ext.svc.mess.systems` is not public either and is reachable only inside the private network, after connecting through `vpn.mess.systems`. It isolates every visitor in a temporary container with no outbound network ([ADR-020](docs/adr/ADR-020-public-demo-on-cloudflare.md)).

## Reporting a vulnerability

Email **x@mess.systems** with:

- a description of the problem and its impact;
- steps to reproduce, or a proof of concept;
- the affected version or commit.

Please do not open a public issue, pull request or discussion for a vulnerability, and do not include real secrets or data from a real organisation in the report. We will acknowledge the report, agree on a fix and a disclosure date with you, and credit you in the release notes unless you ask us not to.

## Threat model

Each row names a threat and the requirement that closes it, or the accepted risk. New auth, policy or agent seams must add a row here or reference an existing one (LW-NFR-SEC-005).

| ID | Threat | Mitigation |
|---|---|---|
| TH-1 | Anonymous full access in local mode | Accepted risk for local mode. In compose contour closed by LW-FR-ACC-002 and LW-FR-ACC-005. |
| TH-2 | Model write bypassing policy via REST or MCP | LW-FR-ACC-006 |
| TH-3 | Secret in repository, log or API response | LW-NFR-SEC-001 |
| TH-4 | Model field text changes agent behavior | LW-NFR-SEC-004 |
| TH-5 | Dependency fetched from a non-public npm registry | LW-NFR-SEC-002 |
| TH-6 | Container process with root privileges | LW-NFR-SEC-007 |
| TH-7 | Agent or MCP applies a change itself | LW-FR-AGT-002, LW-FR-AGT-005 |
| TH-8 | In compose contour a model call bypasses agentgateway | LW-FR-AGT-004 |
| TH-9 | Foreign site calls the API of a deployed instance from a browser | LW-NFR-SEC-006 |
| TH-10 | Session cache diverges from files and is treated as source of truth | LW-FR-DAT-008 |
| TH-11 | Update rewrites a file the new schema does not accept | LW-NFR-OPS-008 |
| TH-12 | Agent principal acts with human rights without a separate record | LW-FR-ACC-008, LW-FR-AUD-002 |

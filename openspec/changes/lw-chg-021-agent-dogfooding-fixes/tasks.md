# Tasks: lw-chg-021 agent dogfooding fixes

## 1. Design and approval (maintainer)

- [x] 1.1 Answer Q1 (containers render vs document) and Q2 (legacy era) in design.md - answered 2026-12-10: D10 render containers, D11 reject legacy with an actionable message, no legacy/backward-compat ever
- [x] 1.2 File requirement IDs and the GitHub issue; attach the friction-log evidence PNGs - issue #74 (2026-12-10); existing requirement IDs referenced; PNG attachment pending
- [x] 1.3 Approve the change (Status proposed -> approved) - maintainer chat yes 2026-12-10, recorded in proposal.md

## 2. Implementation (one commit per item, tests titled [lw-chg-021-agent-dogfooding-fixes/AC-n])

- [ ] 2.1 AC-1 font subset aliases + unicode-range fallback stack; glyph-coverage test for Latin and Cyrillic (F3)
- [ ] 2.2 AC-2 export bounds from actual node sizes and frame extents; wide/tall/frame regression model (F4)
- [ ] 2.3 AC-3 containers rendered as frames via the GROUPING frame code path; mixed containers+GROUPING view test (F5, D10)
- [ ] 2.4 AC-4 edge labels inside GROUPING frames stay inside; tall-frame distinct positions test (F6)
- [ ] 2.5 AC-5 avatar title/description layout geometry test (F7)
- [ ] 2.6 AC-6 readiness probe imports lazy MCP graph; /mcp 503 MCP_UNAVAILABLE without paths; preview start-commit + HEAD-drift warning (F1)
- [ ] 2.7 AC-7 envelope-less initialize actionable error; README MCP client requirement (F2)
- [ ] 2.8 AC-8 proposal_list/proposal_get resolve model_create target ids with principal scoping (F8)
- [ ] 2.9 AC-9 preview image block + short text summary; text-size bound test (F9)
- [ ] 2.10 AC-10 audit log in DATA_DIR for HTTP and stdio; deployment docs (F10)
- [ ] 2.11 AC-11 preview keep-data flag + stop reminder (F11)
- [ ] 2.12 Update the lw-chg-017 conformance golden PNG where label placement changed; review the visible diff
- [ ] 2.13 bun run verify, bun run check:all, bun run test:e2e green; mutation-check AC-1, AC-2, AC-8

## 3. Close-out

- [ ] 3.1 PR description lists every scenario with steps, expected result and test title
- [ ] 3.2 Mark the change done, archive it, regenerate docs/plan/NEXT.md
- [ ] 3.3 Update coverage rows in mess-systems/requirements once the requirement IDs exist

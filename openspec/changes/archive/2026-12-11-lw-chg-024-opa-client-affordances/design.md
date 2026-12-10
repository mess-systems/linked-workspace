# Design: lw-chg-024 client affordances

## Decisions

- D1: server-computed affordance snapshot in the session payload + SSE refresh; the client never
  evaluates policy (review ruling Q3: no wasm dependency yet).
- D2: delete WRITE_ACTION_IDS in the same commit that consumes the snapshot - no dual source.
- D3: reasons reuse the lw-chg-022 localized codes; no new reason strings here.
- D4: wasm artifact deferred; condition to revisit = measured pre-emptive/offline latency need,
  then add-dependency + ADR-010 addendum (engine still server-side).

## Open questions

- Q1: snapshot granularity (per action id vs per capability group); propose per action id, matching
  current WRITE_ACTION_IDS ids so the e2e selectors stay stable.

## Risks

- SSE payload growth: snapshot is small (tens of actions); measure if it grows.
- Stale snapshot after reconnect: re-fetch on session resume (covered by AC-2 e2e reconnect case).

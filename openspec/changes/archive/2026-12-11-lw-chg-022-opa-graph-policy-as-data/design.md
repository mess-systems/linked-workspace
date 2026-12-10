# Design: lw-chg-022 graph policy as data

## Decisions

- D1: whole `.archjson` + catalog sent as OPA data per decision (current scale: tens of elements);
  `revision` included in the input AND in the TTL cache key. Delta/subgraph only after a measured
  `// @threshold` justification, not pre-emptively (review ruling Q2).
- D2: Rego returns `{allow, reason, rule}`; reason codes are stable identifiers localized in the
  three catalogs; raw Rego text never reaches UI or client bundles (review ruling C5).
- D3: engine stays server-side sidecar (ADR-010 unchanged); no embedded library, no wasm here.
- D4: `test:policies` runs `opa test` via the pinned image already in compose; hermetic stub-OPA
  Vitest tests stay in `verify` so CI needs no docker (review ruling Q4).
- D5: TS graph rules are deleted in the same commit that adds the Rego equivalent - no dual source
  of truth, no legacy path (maintainer no-cruft principle).

## Open questions

- Q1: catalog-meta versioning as an OPA data document (bundle vs per-request push); propose
  per-request with revision key first, bundle later if measured need.
- Q2: which existing reason strings map to which codes (inventory in tasks 2.4).

## Risks

- Latency per decision grows with model size; measure and record a calibrated threshold before
  any delta optimization.
- Fail-open misconfiguration: keep default fail-closed and audit the fallback (AC-3).

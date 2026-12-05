# ADR-010. Policy seam: allow-all default, OPA adapter

Status: Proposed · Scope: refactor `refactor/v1-clean`
Former ID: refactor series ADR-005 (`docs/refactor/adr/ADR-005-policy-seam.md`), renumbered on 2026-12-05.

## Context

An OPA client already exists inside `arch-collab` with allow-all when
`OPA_ALLOW_URL` is unset — the right default, but implicit, collab-scoped, and
bypassed by REST model/page writes. Redaction makes one policy call per node per
field.

## Decision

`arch-access` owns a `PolicyEngine` port: `allow(input)` and `redact(view, input)`.

- **allow-all** (default, `POLICY_MODE=allow-all`): everything permitted, no
  redaction, zero external calls.
- **opa** (`POLICY_MODE=opa`): POST `{input}` to `OPA_ALLOW_URL`; timeout
  (`OPA_TIMEOUT_MS`), fail-closed unless `OPA_FAIL_OPEN=1`, TTL cache
  (`OPA_CACHE_TTL_MS`). Redaction batches field checks per node/edge instead of
  per field.

The server applies the port at **every** entry point: model/page reads and writes,
WS join/write, agent runs, snapshot, whoami. The example Rego policy moves to
`deploy/opa/` as deployment material, not app code.

## Risks

- Batched redaction changes the policy input shape; the example Rego is updated
  with it and keeps its tests (`policy/arch_diagram_test.rego` moves along).
- Fail-closed on OPA outage can lock out writes; `OPA_FAIL_OPEN` remains an
  explicit, documented opt-in.

## Alternatives

- Keep policy inside collab: REST/agent would keep importing collab for auth;
  rejected.
- Embed OPA as a sidecar/library in the app image: violates "app does not pull
  infrastructure inside"; rejected.
- Cedar/other engines: no requirement; OPA is the chosen contour component;
  rejected.

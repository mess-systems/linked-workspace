# ADR-014. Deployment: app artifact only, infrastructure by configuration

Status: Proposed · Scope: refactor `refactor/v1-clean`
Former ID: refactor series ADR-009 (`docs/refactor/adr/ADR-009-deployment-shape.md`), renumbered on 2026-12-05.

## Context

The tree ships a broken gateway overlay: `docker-compose.gateway.yml` (APISIX +
OPAL server/client + nginx data source) and `infra/apisix` whose upstreams point at
`arch:8080` while the compose service is `linked-workspace` — unresolvable as
shipped. The target contour (Keycloak, APISIX, agentgateway, OPA) is external
infrastructure the app must compose with, not embed (requirement 3b).

## Decision

1. Keep one **app Dockerfile**: Bun base image pinned to `.bun-version`, non-root
   user, built client bundle, volumes for `DATA_DIR` and `PERSISTENCE_DIR`,
   healthcheck, env-only configuration.
2. Write **`docs/deployment.md`**: placing the app behind APISIX (OIDC via Keycloak,
   identity headers → `AUTH_MODE=proxy-headers`), or direct OIDC bearer verification
   (`AUTH_MODE=oidc`); enabling the OPA adapter; pointing `AGENT_BASE_URL` at
   agentgateway (LLM/MCP traffic only); mounting workspace data; CORS guidance.
3. Add **`deploy/compose.example.yml`** — an illustrative, explicitly
   not-maintained wiring of the external components, and **`deploy/opa/`** with the
   example Rego + data + tests.
4. Delete `docker-compose.gateway.yml`, `infra/apisix/`, OPAL services and
   `scripts/stack-up.ts`. Root `docker-compose.yml` stays as the single-service
   quick start. `docs/DOCKER.md`/`docs/POLICY.md` fold into `docs/deployment.md`.

## Risks

- Users of the old overlay (none external) lose it; the example compose plus
  deployment doc covers the same ground with correct naming.
- The example compose can drift from real component versions; labelled as an
  example, not CI-tested.

## Alternatives

- Fix and keep the full overlay: maintains infrastructure the product should not
  own; contradicts the requirement; rejected.
- No compose example at all: leaves the contour wiring undocumented; rejected.

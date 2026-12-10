# Deployment

linked-workspace is one Bun process serving the UI, wiki, model API and Yjs sync.
External infrastructure - an identity provider, an HTTP gateway, an LLM/MCP gateway
and a policy decision point - is **not** part of the application image. It is reached
through configuration and adapters (see [ADR-014](adr/ADR-014-deployment-shape.md)).

## Local development (no external services)

```bash
bun install
bun dev          # watch mode, http://localhost:8080/
```

Defaults: `AUTH_MODE=no-auth` (a local full-access principal), `POLICY_MODE=allow-all`,
agent off. No Keycloak, Apache APISIX, agentgateway or OPA is contacted.

## Container image

`Dockerfile` builds only the application. It runs as the unprivileged `bun` user
(`USER bun`, LW-NFR-SEC-007) and contains no identity provider, gateway or policy
engine binaries or configuration (LW-NFR-OPS-002). Data lives in volumes:

- `DATA_DIR` (`/data/workspace`) - `.archjson` models and wiki pages.
- `PERSISTENCE_DIR` (`/data/yjs`) - Yjs session cache (disposable; files are the source of truth).

```bash
docker compose up --build      # single-service quick start
```

## Configuration (environment only)

All settings come from environment variables, validated by one schema at the server
entry point (`apps/workspace/src/config.ts`). An unknown or empty required value stops
the process before it accepts connections; the message names the variable, never a secret.

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | HTTP listen port |
| `DATA_DIR` | fixtures workspace | models + wiki directory |
| `PERSISTENCE_DIR` | `.yjs-data` | Yjs cache directory |
| `AUTH_MODE` | `no-auth` | `no-auth` \| `proxy-headers` \| `oidc` |
| `OIDC_ISSUER` / `OIDC_AUDIENCE` / `OIDC_JWKS_URL` | none | required when `AUTH_MODE=oidc` |
| `POLICY_MODE` | `allow-all` | `allow-all` \| `opa` |
| `OPA_ALLOW_URL` | none | required when `POLICY_MODE=opa`; boolean allow endpoint |
| `OPA_DECIDE_URL` | none | optional rich-decision endpoint (`/v1/data/arch/graph/decision`); defaults to `OPA_ALLOW_URL` |
| `OPA_TIMEOUT_MS` / `OPA_FAIL_OPEN` / `OPA_CACHE_TTL_MS` | `1000` / `0` / `1500` | OPA adapter tuning |
| `OPA_DECISION_SECRET` | none | bearer secret for `POST /api/opa-decisions`; OPA decision logs upload there (lw-chg-023). Set the same value on the app and the opa service |
| `AGENT_MODEL` / `AGENT_BASE_URL` / `AGENT_API_KEY` | none | agent enabled only when all three set |
| `AGENT_USER_ID` | none | optional `x-user-id` for gateway attribution |
| `OPEN_PROPOSAL_LIMIT` | `20` | max open (pending) MCP proposals per principal; `canvas_act` is denied with a message naming the limit and the denial is audited |
| `LW_IMPORT_MAX_BYTES` | `5242880` (5 MiB) | max raw size of a whole-document `canvas_import` / `model_create` archjson; over the limit the tool answers `TOO_LARGE` naming the limit and stores no proposal (lw-chg-014 AC-9) |

## Contour with external components

`deploy/compose.example.yml` is a supported example (`docker compose -f deploy/compose.example.yml config`
validates) declaring the application plus four separate services: Keycloak, Apache APISIX,
agentgateway and Open Policy Agent.

### Identity (Keycloak, OIDC)

Two supported shapes:

1. **Direct OIDC** - `AUTH_MODE=oidc`. The app verifies RS256 bearer tokens against
   `OIDC_JWKS_URL`, checking `OIDC_ISSUER` and `OIDC_AUDIENCE`. Keycloak issues the tokens;
   the app never stores passwords and never runs Keycloak.
2. **Gateway headers** - `AUTH_MODE=proxy-headers`. Apache APISIX terminates OIDC at the
   edge and injects `X-Principal-Id` / `X-Principal-Role` / `X-Principal-Type`. Enable this
   mode only when the app is reachable exclusively through the gateway.

### HTTP gateway (Apache APISIX)

APISIX is the public entry point: TLS termination, routing and (optionally) OIDC. The app
binds an internal port; no public IP or inbound port is needed on the app host. See
`deploy/apisix.example.yaml` for the configuration mount shape.

### LLM/MCP gateway (agentgateway)

Set `AGENT_BASE_URL` to the agentgateway address. All model traffic goes through it; the
app talks to no provider directly. `AGENT_USER_ID` / per-run session id are forwarded as
identity headers when configured.

### Policy (Open Policy Agent)

`POLICY_MODE=opa` with `OPA_ALLOW_URL` pointing at the OPA decision endpoint. The same
`PolicyEngine` guards REST model/page writes, session join/write, agent runs, snapshot and
whoami. A network error or timeout **denies** unless `OPA_FAIL_OPEN=1` is set explicitly.
Example policy: `deploy/opa/arch_diagram.rego` (+ `data.json`, tests).

Graph and catalog rules live in `deploy/opa/graph.rego` and are evaluated with the model and
catalog as data (lw-chg-022): rich decisions go to `OPA_DECIDE_URL`
(`/v1/data/arch/graph/decision` in `deploy/compose.example.yml`) and every denial carries a
stable reason code plus the deciding rule id, localized in the UI by reason code. The model
revision is part of both the policy input and the adapter cache key, so a changed model is
never answered from a stale cache entry. Policy tests run in the pinned OPA image with
`bun run test:policies` (see [openpolicyagent.org](https://openpolicyagent.org/)).

With `OPA_DECISION_SECRET` set (same value on the app and the `opa` service in
`deploy/compose.example.yml`), OPA uploads its decision logs to `POST /api/opa-decisions`
(`deploy/opa/config.yaml`, gzip batches, bearer auth, fail-closed 403 on a missing or wrong
secret). The app appends one audit record per decision - decision_id, principal, action,
result, reason/rule codes only, never input bodies or secrets - to `.audit/audit.jsonl`
inside `DATA_DIR`, so a `DATA_DIR` backup covers the correlated log. App-side denials carry
the same `decision_id`, which OPA includes in decision responses while decision logging is
enabled; correlation is one grep for the id (lw-chg-023).

## Public demo (Cloudflare)

A public demo of the workspace runs at https://demo.mess.systems on Cloudflare: one Worker
plus one container per visitor session. The deployment scripts, the runbook (start limits,
container lifecycle, rollback, first deploy) and the measured container numbers live in
[docs/demo-operations.md](demo-operations.md) and [docs/demo-measurements.md](demo-measurements.md);
the change record and limits are in
[ADR-020](adr/ADR-020-public-demo-on-cloudflare.md) and the OpenSpec change
`lw-chg-019-public-demo-cloudflare`. The worker source is `deploy/cloudflare/`; the session
image is the repository `Dockerfile`. For local development of the worker itself, run
`bun deploy/cloudflare/src/dev-server.ts` and open http://127.0.0.1:8787/.

## Health and readiness

- `GET /health` - 200 once the process accepts connections.
- `GET /ready` - 200 when the data directory is open and the schema is loaded, else 503.

## Backup and restore

Back up the `DATA_DIR` workspace directory (models + wiki + the `.audit/audit.jsonl` journal,
which both the HTTP server and the stdio MCP server write there). The Yjs cache is disposable.
Restoring the workspace directory into a fresh `DATA_DIR` brings up the same models and
pages; the session cache rebuilds from files.

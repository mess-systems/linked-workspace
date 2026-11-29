# APISIX gateway (optional overlay)

Standalone Apache APISIX config for the **optional** production-shaped edge (routing, WebSocket, future OIDC). The default product stack does **not** require APISIX — use `docker compose up` → `:8080`.

## Enable the overlay

```bash
bun run stack:up -- --gateway
# or:
docker compose -f docker-compose.yml -f docker-compose.gateway.yml up --build
```

Open **http://127.0.0.1:9081/**

## Routes

| Public path | Upstream | Notes |
|-------------|----------|--------|
| `/ws/*` | `arch:8080` | WebSocket to unified workspace |
| `/api/agent/diagram` | `arch:8080` | Long-timeout agent POST |
| `/*` | `arch:8080` | HTML, static, `/api/*`, `/snapshot/*`, `/whoami/*` |

Set `OPA_ALLOW_URL` on `arch` when using this overlay (compose gateway file does so). See [POLICY.md](../../docs/POLICY.md) and [DOCKER.md](../../docs/DOCKER.md).

## Diagram agent + LM Studio

The agent uses the **OpenAI-compatible** HTTP API (`POST …/v1/chat/completions`). In LM Studio, enable the OpenAI-compatible local server. Set `AGENT_MODEL` and `OPENAI_BASE_URL` (must end with `/v1`) in `.env`.

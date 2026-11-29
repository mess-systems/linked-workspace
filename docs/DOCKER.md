# Docker

```bash
docker compose up --build
# → http://localhost:8080/
```

One image, one service (`linked-workspace`), one port. The container serves the demo workspace unless you mount another directory on `DATA_DIR`.

```bash
docker compose -f docker-compose.yml -f docker-compose.gateway.yml up --build
# → http://localhost:9081/  (optional APISIX + OPAL overlay)
```

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8080` | HTTP and WebSocket port |
| `DATA_DIR` | demo workspace | Workspace root (`archjson/`, `pages/`, `views/`) |
| `LINKED_WORKSPACE_TARGET` | unset | Load `targets/<name>.json` instead of `DATA_DIR` |
| `LINKED_WORKSPACE_REPO_ROOT` | `/app` in the image | Repository root inside the container |
| `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `AGENT_MODEL` | unset | Optional OpenAI-compatible API; agent stays off when unset |
| `OPA_ALLOW_URL` | unset | Optional OPA allow URL for the gateway overlay |

Do not publish the container to the internet in this version: there is no built-in authentication, and CORS is not yet restricted. Put it behind your own access control if you share it on a private network.

See [docs/POLICY.md](POLICY.md) for the optional policy overlay.

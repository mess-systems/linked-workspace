# ADR-011. 12-factor configuration and the AI gateway seam

Status: Proposed · Scope: refactor `refactor/v1-clean`
Former ID: refactor series ADR-006 (`docs/refactor/adr/ADR-006-config-and-ai-gateway.md`), renumbered on 2026-12-05.

## Context

`process.env` is read inside library code (OPA client, principal verifier, agent
runner); the agent has a hardcoded default provider URL (`http://127.0.0.1:1234/v1`)
and fallback key (`lm-studio`); env names are duplicated (`PORT`/`COLLAB_PORT`,
`DATA_DIR`/`WORKSPACE`, `OPENAI_BASE_URL`/`AGENT_OPENAI_BASE_URL`). The future
contour routes LLM/MCP traffic through agentgateway.

## Decision

1. **Libraries take options; only composition roots read env.** `arch-agent`,
   `arch-access` adapters and `arch-collab` receive plain options objects.
   `apps/workspace/src/server/config.ts` (and CLI target resolution) parse env
   through one zod schema, fail fast with readable errors, and pass values down.
2. **Single names**: `PORT`, `DATA_DIR`, `PERSISTENCE_DIR`, `LINKED_WORKSPACE_TARGET`,
   `AUTOSAVE_MS`, `CORS_ORIGIN`, `REPO_ROOT`; `AUTH_MODE`, `OIDC_*`,
   `TRUST_PROXY_HEADERS`, `POLICY_MODE`, `OPA_*`; `AGENT_BASE_URL`, `AGENT_API_KEY`,
   `AGENT_MODEL`, `AGENT_TIMEOUT_MS`, `AGENT_USER_ID`, `AGENT_SESSION_ID`.
   Legacy aliases are removed (no external users).
3. **No hardcoded provider defaults.** Agent off when `AGENT_MODEL` unset; when
   set, `AGENT_BASE_URL` and `AGENT_API_KEY` are required. In the contour,
   `AGENT_BASE_URL` points at agentgateway; identity headers (`x-user-id`,
   `x-session-id`) are passed through when configured. A future MCP endpoint uses
   the same pattern (`AGENT_MCP_*`), not implemented now.
4. `.env.example` documents every variable; `docs/deployment.md` maps contour
   components to variables. CORS defaults to same-origin (no `*`).

## Risks

- Renaming env vars breaks existing local `.env` files and the current compose
  overlay; both are updated in-repo, and the change is announced in the step
  commit message.
- Fail-fast startup on bad config is stricter than today's silent defaults;
  intended.

## Alternatives

- Config files (JSON/YAML) alongside env: contradicts 12-factor for this app;
  targets/*.json remain a dev convenience for workspace paths only. Rejected.
- Keep OpenAI-standard names (`OPENAI_BASE_URL`): the SDK reads them implicitly,
  which hides configuration; explicit `AGENT_*` names are passed to the SDK
  directly. Rejected.

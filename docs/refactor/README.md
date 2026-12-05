# Refactor plan — `refactor/v1-clean`

Analysis and plan for the clean-break refactor of linked-workspace. Phase 1 deliverable:
documents only, no code changes. Implementation (Phase 2) starts after explicit approval
and follows [plan.md](plan.md) step by step, one commit per step.

| Document | Contents |
|---|---|
| [assessment.md](assessment.md) | Current state: strengths, blockers, technical debt, duplication, boundary problems |
| [target-architecture.md](target-architecture.md) | Target packages, data model, auth/policy/AI seams, configuration, deployment shape |
| [ui-redesign.md](ui-redesign.md) | Full action inventory and the new screen layout, design system, shortcuts, states |
| [../adr/](../adr/) | One ADR per significant decision: ADR-006 to ADR-015 (formerly a separate refactor series ADR-001 to ADR-010, see the [ADR index](../adr/README.md)) |
| [plan.md](plan.md) | Ordered steps with done-criteria, verification protocol and risks |

Constraints carried through every document:

- One model format, no legacy: no `DiagramSpec` file format, no migrations, no v1/v2
  vocabulary in code, tests or docs. Breaking `.archjson` and package APIs is allowed.
- Stack changes only with an ADR (what, why, risks, alternatives).
- Two run modes: one-command local dev without external services or auth; a future
  compose contour with Keycloak (OIDC), Apache APISIX, agentgateway (LLM/MCP only) and
  OPA — reached through configuration and seams, never bundled into the app.
- 12-factor configuration: env only, no hardcoded hosts.
- mess.systems brand preserved: tokens from `apps/workspace/public/styles/brand-tokens.css`,
  light/dark themes, IBM Plex, at most one signal-red element per screen, colours and
  sizes only through tokens.
- Open-repo hygiene: no internal hosts, IPs, home paths, machine names, corporate systems,
  access groups or secrets; `scripts/check-forbidden.sh` and gitleaks before every commit;
  `bun.lock` only from `registry.npmjs.org`.

# Architecture decision records

linked-workspace keeps one ADR series in this directory. Numbers are unique and never reused.

On 2026-12-05 the refactor decisions, which had their own series under `docs/refactor/adr/` with numbers that overlapped this one, were renumbered to continue this series. The "Former number" column keeps the old identifier so that older commits, pull requests and notes can still be followed. Those former paths are no longer in the tree.

New ADRs use the [MADR 4.0](https://github.com/adr/madr) template: copy [`template.md`](template.md) to `ADR-NNN-short-title.md` with the next free number. Existing ADRs keep their original layout.

| ADR | Title | Status | Former number |
|---|---|---|---|
| [ADR-001](ADR-001-license.md) | Licence | Accepted | |
| [ADR-002](ADR-002-name-and-platform-x.md) | Product name and platform X | Accepted | |
| [ADR-003](ADR-003-repository-migration.md) | Move to the mess-systems organisation | Accepted | |
| [ADR-004](ADR-004-contours-and-publishing.md) | Contour model and publishing through x.mess.systems | Accepted | |
| [ADR-005](ADR-005-ai-model-policy.md) | AI model policy | Accepted | |
| [ADR-006](ADR-006-single-model-format.md) | One model format, no legacy | Proposed | refactor ADR-001 |
| [ADR-007](ADR-007-keep-stack.md) | Keep the stack: Bun, TypeScript, Zod, Yjs | Proposed | refactor ADR-002 |
| [ADR-008](ADR-008-real-package-boundaries.md) | Real package boundaries | Proposed | refactor ADR-003 |
| [ADR-009](ADR-009-auth-seam.md) | Authentication seam: no-auth default, OIDC adapter | Proposed | refactor ADR-004 |
| [ADR-010](ADR-010-policy-seam.md) | Policy seam: allow-all default, OPA adapter | Proposed | refactor ADR-005 |
| [ADR-011](ADR-011-config-and-ai-gateway.md) | 12-factor configuration and the AI gateway seam | Proposed | refactor ADR-006 |
| [ADR-012](ADR-012-modularize-app.md) | Modularize client and server without a framework | Proposed | refactor ADR-007 |
| [ADR-013](ADR-013-ui-layout-and-design-system.md) | UI layout, design system, editable Base | Proposed | refactor ADR-008 |
| [ADR-014](ADR-014-deployment-shape.md) | Deployment: app artifact only, infrastructure by configuration | Proposed | refactor ADR-009 |
| [ADR-015](ADR-015-dev-experience-and-verification.md) | Dev experience and verification protocol | Proposed | refactor ADR-010 |
| [ADR-016](ADR-016-requirements-design-spec-workflow.md) | Requirements, design and feature specification workflow | Proposed | |
| [ADR-017](ADR-017-agent-context-in-repository.md) | Agent context lives in the repository | Proposed | |
| [ADR-018](ADR-018-acceptance-and-release-notes.md) | Acceptance scenarios, review stand and release notes | Proposed | |
| [ADR-019](ADR-019-mcp-canvas-server-and-mcp-app.md) | MCP canvas server and MCP App | Accepted | |
| [ADR-020](ADR-020-public-demo-on-cloudflare.md) | Demo on Cloudflare Containers, internal only, at demo.gov.ext.svc.mess.systems | Proposed | |
| [ADR-021](ADR-021-adopt-app-factory-template.md) | Adopt the app-factory template and keep the project-specific parts | Proposed | |
| [ADR-022](ADR-022-presentation-layer-separation.md) | Presentation layer separation | Proposed | |
| [ADR-023](ADR-023-architecture-knowledge-and-standards.md) | Architecture knowledge layer and standards-aligned ingestion | Proposed | |

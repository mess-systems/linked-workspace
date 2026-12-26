# Roadmap

linked-workspace is a self-hosted architecture workspace: live collaborative diagrams, a file-based model, and a Markdown wiki in one process. This first version is a working prototype, not a release. A demo runs inside the private network at `demo.gov.ext.svc.mess.systems`, reachable after connecting through `vpn.mess.systems` (temporary, isolated visitor sessions; see [ADR-020](docs/adr/ADR-020-public-demo-on-cloudflare.md)).

Already in this tree: the canvas, the wiki, `.archjson` models, headless export, compose import, an optional diagram agent that only proposes changes, an optional policy overlay, and the mess.systems brand (light / dark / system themes).

Planned next, in this order:

1. Built-in authentication (for example OIDC), strict CORS, and workspace roles, so an instance can be opened on a private network without a separate gateway.
2. Daily-use features in the UI: in-page diagram embedding, Markdown preview, search, and a visible change history that uses git.
3. An MCP server (read-only by default; writes are proposals) and export to commonly used interchange formats.
4. A model of mess.systems itself, kept in a separate repository, as the first full user of the product.

The demo at `demo.gov.ext.svc.mess.systems`, reachable only inside the private network, runs with isolated session containers, a start check and a cost ceiling in code. Publishing your own instance still waits on the safety steps above and on an explicit decision. See [docs/adr](docs/adr) and [docs/demo-operations.md](docs/demo-operations.md).

# Roadmap

linked-workspace is a self-hosted architecture workspace: live collaborative diagrams, a file-based model, and a Markdown wiki in one process. This first version is a working prototype, not a release. There is no public hosted instance.

Already in this tree: the canvas, the wiki, `.archjson` models, headless export, compose import, an optional diagram agent that only proposes changes, an optional policy overlay, and the mess.systems brand (light / dark / system themes).

Planned next, in this order:

1. Built-in authentication (for example OIDC), strict CORS, and workspace roles, so an instance can be opened on a private network without a separate gateway.
2. Daily-use features in the UI: in-page diagram embedding, Markdown preview, search, and a visible change history that uses git.
3. An MCP server (read-only by default; writes are proposals) and export to commonly used interchange formats.
4. A model of mess.systems itself, kept in a separate repository, as the first full user of the product.

A public demo, if it is ever published, waits on those safety steps and on an explicit decision. See [docs/adr](docs/adr).

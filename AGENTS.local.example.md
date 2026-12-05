# Local agent notes (template)

Copy this file to `AGENTS.local.md` in the repository root and fill in what applies to your machine.
`AGENTS.local.md` is gitignored. Never commit it, never paste its values into issues, pull requests,
commits, skills or `AGENTS.md`. This template holds placeholders only.

Agents read `AGENTS.local.md` at the start of a task when it exists (see `AGENTS.md`). Keep it short
and factual: it tells an agent about your environment, not about the project.

## Package registry mirror

Only if you must use a mirror to install packages.

- Mirror URL: `https://registry.example.com/` (placeholder)
- How it is configured on your machine: `<for example a user-level bun or npm config, not a file in this repository>`
- Rule that always holds: lockfile changes are made against the public registry only. Use the command in
  `docs/TOOLCHAIN.md` (`BUN_CONFIG_REGISTRY=https://registry.npmjs.org NPM_CONFIG_USERCONFIG= bun install`)
  and run `bun run check:lockfile` before you commit `bun.lock`.

## Secrets and credentials

- Where your secrets live: `<name of your secret manager or password tool, no paths or item names>`
- How a command gets them: `<for example "export from the manager into the shell before running">`
- Agents never read, print or store secret values. If a task needs one, the agent asks you to supply it.
- Model access for the diagram agent (`AGENT_BASE_URL`, `AGENT_API_KEY`, `AGENT_MODEL`): set in your shell or
  in `.env` (gitignored), never in tracked files. e2e tests use the mock model and need none of this.

## Ports and processes

- Ports already in use on your machine that tests must avoid: `<ports>`
- e2e overrides: `LW_E2E_PORT=<port>` and `LW_E2E_LLM_PORT=<port>` if the defaults (8196, 8197) are taken.
- Long-running servers you started and the agent must not stop: `<description>`

## Tools on this machine

- Browser for Playwright and screenshots: `<how it is installed, or "managed by Playwright">`
- Figma access for agents: `<which tool or MCP server you use, read-only>`
- Anything else an agent cannot discover by itself: `<one line each>`

## Directories the agent must not touch

- `<description of a folder or a project outside this repository, without its real path>`

## Personal preferences

- Language of chat replies: `<language>`. Repository text stays English.
- `<anything else>`

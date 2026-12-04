# Agent and contributor notes

This repository is **linked-workspace** from mess.systems: a live collaborative canvas, `.archjson` models, a Markdown wiki, headless PNG and Markdown export, compose import, and an optional diagram agent. One Bun process, default port `8080`. The shipped demo target is `demo` (fictional mess.systems workspace). See [README.md](README.md).

## Commands

```bash
bun install
bun dev                   # one-command dev (watch) at http://localhost:8080/
bun run start             # workspace UI at http://localhost:8080/
bun run start -- --target demo
./demo.sh                 # validate, render, short-lived server, tests
bun run verify            # boundaries + build + test + render:fixture
bun run test
bun run check:boundaries
bun run build

bun run validate:archjson -- --target demo mess-systems.archjson
bun run render:fixture    # tools/out/render-fixture/fixture.png
bun run export:markdown -- --input tools/fixtures/arch-diagram/sample.archjson --out /tmp/diagram.md
bun run export:diagram-doc -- --input tools/fixtures/workspace/archjson/mess-systems.archjson --out /tmp/diagram.md
bun run import:compose -- --file tools/fixtures/compose/sample-compose.yml --name sample

# The CLI binary name is mess-arch (same entry as bun run cli / bun run mess-arch):
#   bun run mess-arch -- validate:archjson --target demo mess-systems.archjson
```

The diagram agent is off unless you set `AGENT_BASE_URL`, `AGENT_API_KEY` and `AGENT_MODEL` to an OpenAI-compatible API that you control. Example: `https://gateway.ai.corp.svc.mess.systems/v1`. Do not put provider keys or internal hostnames in the repository.

Workspace data: `DATA_DIR=...` or `bun run start -- --target demo`. Demo data: [`tools/fixtures/workspace/`](tools/fixtures/workspace/).

## Conventions

- TypeScript, Bun, Vitest. Keep tests next to the code they cover.
- Examples and fixtures use only the fictional mess.systems organisation and the domains `mess.systems` and `example.com`.
- Do not add real hostnames, IP addresses, secret paths, access groups or names of other organisations.
- The type catalog in `metamodel/` is a list of type names and layers, not specification text. Do not add specification documentation to the tree.
- Agent changes to a model are proposals. A person applies them.
- Repository language is English: code, comments, documentation, commit messages and pull requests. Russian and Chinese appear only in localization catalogs and localized templates.
- Licence: AGPL-3.0-only for code, CC BY 4.0 for documentation. New TypeScript files get an SPDX header.
- Commit with a Developer Certificate of Origin (`git commit -s`).

## Scope
- Change only the paths named in the task. Shared files (schema/, scripts/, CI, lockfiles, deploy/) are out of scope unless the task names them.
- If a check can only pass by editing out-of-scope files, stop and report instead of editing.
- Report every changed file outside the named paths in the final summary.

Project rules live in [`.cursor/rules/`](.cursor/rules/).

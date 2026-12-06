# Agent context in this repository

The repository carries everything a coding agent needs, so a task prompt can be as short as "take issue #N and follow AGENTS.md". People and agents (JetBrains Air, Junie, Cursor, Claude Code, Codex and others) work the same way. Decision record: [ADR-017](../docs/adr/ADR-017-agent-context-in-repository.md).

## Layout

| Path | Purpose | Read by |
|---|---|---|
| `AGENTS.md` | Always-loaded rules and the reading order. Keep it short. | Codex, Cursor, Junie, Gemini CLI, Copilot coding agent and others |
| `CLAUDE.md` | One line that imports `AGENTS.md`. | Claude Code |
| `.agents/skills/<name>/SKILL.md` | Task procedures, loaded on demand. The single source. | Codex, Cursor, JetBrains Air, Junie CLI, Gemini CLI, Copilot |
| `.claude/skills/<name>` | Symlinks to `../../.agents/skills/<name>`. | Claude Code (reads only `.claude/skills`) |
| `.cursor/rules/` | Project rules for Cursor. | Cursor |
| `AGENTS.local.example.md` | Template for your private notes. | humans |
| `AGENTS.local.md` | Your private notes. Gitignored, never committed. | you and your agent |

Skills `add-dependency`, `batch-retro` and `e2e-browser-testing` come from [mess-systems/app-factory](https://github.com/mess-systems/app-factory) and are refreshed with `copier update`. `propose-change`, `implement-change` (a project version of the factory skill), `add-dependency` (with project rules) and `visual-check-against-frame` are specific to this repository. Decision: [ADR-021](../docs/adr/ADR-021-adopt-app-factory-template.md).

Skills:

| Skill | Use it for |
|---|---|
| `propose-change` | Draft up to three OpenSpec proposals (`proposal.md` only). |
| `implement-change` | Take an issue from `docs/plan/NEXT.md` to a pull request. |
| `add-dependency` | Change a dependency without damaging `bun.lock`. |
| `visual-check-against-frame` | Check UI work against its Figma frame. |
| `e2e-browser-testing` | Write reliable Playwright tests: test hooks, device pixel ratio, canvas backing size. |
| `batch-retro` | Turn what went wrong into a skill, a rule or a CI check. |

## Writing or changing a skill

- One folder per skill under `.agents/skills/`. `SKILL.md` starts with YAML front matter: `name` (lowercase letters, digits, single hyphens; equals the folder name) and `description` (up to 1024 characters: what it does and when to use it, with trigger words). Optional folders: `references/`, `scripts/`, `assets/`.
- English only, imperative steps, one job per skill, `SKILL.md` under 500 lines. Put long detail in `references/`, one level deep.
- No private values: hostnames, addresses, machine paths, secret locations, names of other organisations. Those belong in `AGENTS.local.md`.
- Add a symlink in `.claude/skills/` for every skill. `bun run check:skills` (a CI step, part of `bun run check:all`) fails when a skill is invalid or a link is missing. It also caps `AGENTS.md` at 150 lines.
- On Windows, symlinks need `git config core.symlinks true` (Developer Mode) or WSL. Without them Claude Code does not see the skills; `AGENTS.md` still points to the paths, so read the `SKILL.md` directly.

## Sources for this layout

- AGENTS.md format and nesting: agents.md.
- Agent Skills format (name, description, optional folders, progressive disclosure): agentskills.io/specification.
- Codex reads `.agents/skills` from the working directory up to the repository root and follows symlinked skill folders: developers.openai.com/codex/skills.
- Cursor reads `.agents/skills/` and `.cursor/skills/`: cursor.com/docs/context/skills.
- JetBrains Air: shared skills in `.agents/skills`, plus `.claude/skills`, `.codex/skills`, `.junie/skills` per agent: jetbrains.com/help/air/skills.html. Junie CLI also loads `.agents/skills` in a trusted project: junie.jetbrains.com/docs/agent-skills.html. Most agents use `AGENTS.md`, Claude Agent uses `CLAUDE.md`: jetbrains.com/help/ai-assistant/configure-agent-behavior.html.
- Claude Code reads project skills from `.claude/skills/` (symlinked skill folders are supported) and reads `AGENTS.md` when there is no `CLAUDE.md`, or through an `@AGENTS.md` import: code.claude.com/docs/en/skills and code.claude.com/docs/en/memory.

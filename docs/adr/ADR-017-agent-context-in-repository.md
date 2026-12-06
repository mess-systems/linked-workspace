---
status: "proposed"
date: 2026-12-05
decision-makers: maintainer
consulted: research agent
informed: contributors and coding agents
---

# ADR-017. Agent context lives in the repository

## Context and Problem Statement

Task prompts for coding agents had grown into long private documents that carried the rules of the project: how to start a session, what to check after every item, how to handle dependencies, how to compare a screen with its design. Only the person who held the prompt could reuse it, other developers with their own agents could not, and every new batch repeated the same mistakes until someone remembered to paste another paragraph. This follows [ADR-016](ADR-016-requirements-design-spec-workflow.md): an agent must find its work and its sources without a private prompt.

## Decision Drivers

* Developers use different agents (JetBrains Air, Junie, Cursor, Claude Code, Codex) and they must behave the same way.
* The repository is public; rules and procedures must be reviewable and versioned with the code.
* Always-loaded instructions cost context in every task; procedures should load only when needed.
* Environment-specific facts (mirrors, secret managers, ports) must never reach a public repository.

## Considered Options

* Keep long per-task prompts outside the repository.
* One `AGENTS.md` that holds everything.
* Short `AGENTS.md` plus Agent Skills (`SKILL.md`) in one portable folder, with a gitignored local file for private notes.

## Decision Outcome

Chosen option: "Short `AGENTS.md` plus Agent Skills in `.agents/skills/`", because it is the only layout that the listed tools read, and it keeps always-loaded text small.

* `AGENTS.md` holds the rules that apply to every task and points to the skills. It follows the AGENTS.md convention (agents.md).
* Skills follow the Agent Skills format (agentskills.io/specification) and live once in `.agents/skills/<name>/SKILL.md`. Codex, Cursor, JetBrains Air and Junie CLI read that folder (see [`.agents/README.md`](../../.agents/README.md) for the sources).
* Claude Code reads only `.claude/skills/`, so each skill has a symlink there. Symlinked skill folders are supported by Claude Code and Codex. `CLAUDE.md` is one line that imports `AGENTS.md`.
* Private notes go in `AGENTS.local.md` (gitignored). `AGENTS.local.example.md` is the committed template with placeholders only. `AGENTS.md` tells agents to read the local file when it exists.
* Every agent run ends with the `batch-retro` skill: a lesson becomes a CI check, a skill edit or a one-line rule through a small pull request, and the per-task prompt stays "take issue #N and follow AGENTS.md".
* `bun.lock` hygiene is a CI check (`bun run check:lockfile`), not only a convention.

### Consequences

* Good, because any developer or agent can start from the same context, and changes to it go through review.
* Good, because skills load on demand and keep `AGENTS.md` short.
* Good, because a repeated mistake can be turned into a check once.
* Bad, because there are two skill paths (`.agents/skills` and symlinks in `.claude/skills`); on Windows symlinks need extra git configuration.
* Bad, because some tools may list a skill twice when they scan both folders.
* Bad, because the format is young and tool support differs in details (invocation names, optional fields); only `name` and `description` are relied on here.

### Confirmation

`bun run check:skills` (a CI step) validates every skill and its symlink, the size of `AGENTS.md` and the ignore rules for private notes. `bun run check:lockfile` runs in CI. Review of pull requests that touch `AGENTS.md` or `.agents/`.

## Pros and Cons of the Options

### Keep long per-task prompts outside the repository

* Good, because nothing needs review.
* Bad, because it is not shared, not versioned, and invisible to other developers and to CI.

### One `AGENTS.md` that holds everything

* Good, because one file works in most tools.
* Bad, because it loads in full in every task, so it must stay short.

### Short `AGENTS.md` plus Agent Skills

* Good, because of progressive disclosure and portability.
* Bad, because of the symlink step for Claude Code.

## More Information

Sources checked on 2026-12-05: agents.md; agentskills.io/specification; developers.openai.com/codex/skills; cursor.com/docs/context/skills; jetbrains.com/help/air/skills.html; junie.jetbrains.com/docs/agent-skills.html; code.claude.com/docs/en/skills; code.claude.com/docs/en/memory.

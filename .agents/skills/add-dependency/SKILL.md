---
name: add-dependency
description: Adds or upgrades an npm dependency in linked-workspace without damaging bun.lock. Use whenever a task adds, removes or bumps a package, changes package.json dependencies, or touches bun.lock. Covers installing from the public registry only, reviewing the lockfile diff, the frozen-lockfile check, scripts/check-lockfile.ts, and when to stop.
license: AGPL-3.0-only
---

# Add or change a dependency

Why this matters: `bun.lock` is public. A private registry mirror, a wrong tarball URL or a changed checksum in it leaks internals or hides a swapped artifact. CI runs `bun run check:lockfile` and `scripts/check-forbidden.sh`, but catch problems before the push.

## Before you install

1. Confirm the task names the dependency, or that no existing package covers the need. A new dependency needs an entry in `DECISIONS-NIGHT.md` (name, exact version, licence, why, how to remove it). The licence must be compatible with AGPL-3.0-only (MIT, BSD, ISC, Apache-2.0 are fine; ask when unsure).
2. Do not add a canvas library such as React Flow. Do not add a package that the task did not name.
3. Read `AGENTS.local.md` if it exists. If it names a registry mirror, you still install from the public registry below.

## Install from the public registry only

```bash
BUN_CONFIG_REGISTRY=https://registry.npmjs.org NPM_CONFIG_USERCONFIG= bun add <package>@<exact-version>
bun run lockfile:fill-urls
```

Run the add inside the workspace package that needs the dependency (for example `apps/workspace`), so `package.json` of that package changes, then run `lockfile:fill-urls` from the repository root. Use an exact version unless the repository already uses a range for similar packages. Never edit `bun.lock` by hand.

Bun 1.4.4 writes an empty tarball URL to mean "the default registry" and, on the next `bun add`, rewrites existing URLs to empty as well. This project requires an explicit `https://registry.npmjs.org/...` URL (`bun run check:lockfile`). `lockfile:fill-urls` fills only empty slots with that canonical URL; it does not change a URL that is already present or any integrity field. If a tool rewrote `bun.lock` with mirror URLs, restore it with `git restore bun.lock` and install again with the commands above.

## Review the diff (stop rule)

```bash
git diff --stat
git diff -- package.json '*/package.json' bun.lock
bun run check:lockfile -- --base origin/main
```

Expected: one `dependencies` line in one `package.json`, and lockfile entries only for the target package and its new transitive packages. The check prints them as `+ name@version`.

**Stop and report if any of these happens** (undo only your own `package.json` and `bun.lock` edits with `git restore`, then describe what changed):

- an existing package changed version, was removed, or appears as both added and removed;
- any URL in `bun.lock` is not `https://registry.npmjs.org/...`;
- an `integrity` value changed for an unchanged name and version (the check fails on this);
- more packages changed than the target dependency and what it pulls in;
- the install wants network access to a host other than the public registry.

## Verify

```bash
bun install --frozen-lockfile     # must succeed without changing bun.lock
git status --short                # bun.lock unchanged by the install
bun run check:lockfile -- --base origin/main
bash scripts/check-forbidden.sh
bun run build && bun run test     # includes the browser bundle guard (no Node builtins in the client)
```

If the dependency reaches the client bundle, run `bun run test:e2e` too and look at the bundle size change.

## Record

Put the decision entry, the licence, the exact version and the list printed by `check:lockfile` in the pull request description. Commit `package.json`, `bun.lock` and the decision entry together, in one commit named `chore(deps): add <package>`.

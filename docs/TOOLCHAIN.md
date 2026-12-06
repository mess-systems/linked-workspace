# Toolchain

The workspace runs on [Bun](https://bun.sh). The repository pins `1.4.4` in `.bun-version`.
Headless PNG rendering uses `@napi-rs/canvas`; SVG export uses `svgcanvas`. Golden PNG tests
render with the repository fonts only (`apps/workspace/public/fonts`, registered under private
aliases), so CI installs no system fonts. Tests run on [Vitest](https://vitest.dev).

```bash
bun install
bun dev                   # one-command dev (client watch + server reload)
bun run build             # tsc declarations + esbuild browser/headless bundles
bun run test              # Vitest, including the browser-bundle regression guard
bun run check:boundaries  # package import boundaries + no-env-in-libraries
bun run verify            # boundaries + build + test + render:fixture
bun run preview           # review stand: build + fixture data, foreground (docs/acceptance-and-release.md)
bun run screenshots       # refresh docs/screenshots (light and dark README gallery)
./demo.sh                 # validate, render, short-lived server, tests
```

## Browser bundle guard

The browser client is bundled to an IIFE (`scripts/bundle-collab.mjs`). It must never
contain a Node builtin: `scripts/browser-bundle.test.ts` (part of `bun run test`) builds the
bundle and fails on any `node:*` specifier. Library packages are marked `sideEffects: false`
and expose Node-only code under a `/node` subpath (`arch-core/node`, `arch-export/node`,
`arch-agent/node`, `arch-render/headless`) so the browser graph stays clean.

## Dependencies

`bun.lock` resolves only from `https://registry.npmjs.org`. When updating dependencies:

```bash
BUN_CONFIG_REGISTRY=https://registry.npmjs.org NPM_CONFIG_USERCONFIG= bun install
```

`scripts/check-forbidden.sh` verifies the lockfile hosts and scans the tree (and, with
`--history`, the git history) for private hosts, paths and secrets.

`bun run check:lockfile` (also a CI step) verifies that every package in `bun.lock` has a tarball URL on
`https://registry.npmjs.org/` that matches its name and version, and a sha512 integrity. On a pull request it
compares against the base branch, lists added and removed packages, and fails when the same version changes its
integrity. The `add-dependency` skill in `.agents/skills/` describes the full procedure.

Project conventions for agents and contributors are in [AGENTS.md](../AGENTS.md) and
[`.cursor/rules/`](../.cursor/rules/). Deployment is covered in [deployment.md](deployment.md).

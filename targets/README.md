# Targets

A target is a project whose architecture you document with this workspace. Each target is a JSON file in this directory, validated by `targetConfigSchema` in `packages/arch-core`.

| Field | Required | Default | Meaning |
|---|---|---|---|
| `projectRoot` | yes | none | Target project root, absolute or relative to this repository |
| `archjsonDir` | no | `.` | Directory of `.archjson` models, relative to `projectRoot` |
| `pagesDir` | no | `pages` | Wiki pages |
| `outDir` | no | `.` | Rendered views |
| `defaultView` | no | `default` | View id opened by default |
| `composeFiles` | no | `[]` | docker-compose files the importer may read |

```bash
bun run validate:archjson -- --target demo mess-systems.archjson
bun run render:fixture -- --target demo --input mess-systems.archjson --out /tmp/view.png
bun run export:diagram-doc -- --target demo --input mess-systems.archjson
```

Bundled example: [`demo.json`](demo.json) - the fictional mess.systems workspace under `tools/fixtures/workspace`.

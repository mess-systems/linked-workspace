# Toolchain

The workspace runs on [Bun](https://bun.sh). The repository pins `1.4.4` in `.bun-version`. Headless PNG rendering uses `@napi-rs/canvas`. CI installs the DejaVu fonts so golden PNG tests stay stable.

```bash
bun install
bun run build
bun test
bun run render:fixture
```

Project conventions for agents and contributors are in [AGENTS.md](../AGENTS.md) and [`.cursor/rules/`](../.cursor/rules/).

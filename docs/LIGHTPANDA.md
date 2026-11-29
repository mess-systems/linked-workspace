# Lightpanda

Some Markdown export paths can use a headless browser when a diagram must be rendered as HTML. [Lightpanda](https://lightpanda.io) is the intended engine for that path. The default headless PNG path does not need it; `bun run render:fixture` uses the canvas renderer.

```bash
bun run export:markdown -- --input tools/fixtures/arch-diagram/sample.archjson --out /tmp/diagram.md
bun run validate:archjson -- tools/fixtures/arch-diagram/sample.archjson
```

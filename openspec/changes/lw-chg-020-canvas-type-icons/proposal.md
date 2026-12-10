# lw-chg-020: canvas type icons as data-driven vendor packs

## Why

Pavel wants to model any architecture of any provider and see recognizable vendor icons on canvas
nodes, without hardcoding vendor artwork into the renderer (2026-12-10: «иконки я хочу… чтобы можно
было смоделировать любую архитектуру любого провайдера… это относится и к иконкам»). The earlier
idea record (issue #71) is now scoped: icon packs are DATA (manifest + SVG assets), resolved by
element properties, with mandatory licensing metadata.

## What

- Icon-pack directory: `apps/workspace/public/icons/packs/<pack>/manifest.json` + SVG assets.
  Manifest: id, name, license, source URL, entries mapping `{provider, kind|type}` to an asset.
- Loader validates manifests at startup; invalid packs skipped with a warning (AC-1, AC-5).
- Icon resolution in the canvas renderer and the headless PNG export by provider+kind/type;
  fallback to the existing shape/type icon when nothing matches (AC-2, AC-3).
- Adding a pack is a data-only change: new directory + manifest, restart, icons render (AC-4).
- Library panel lists loaded packs with license and source (AC-5).
- No vendor artwork or vendor names hardcoded in renderer sources; no new runtime dependency.

## Impact

- packages/arch-render (icon resolution hook), apps/workspace (pack loader, Library panel),
  public/icons/packs (fixture pack for tests), e2e specs. Schema for manifests in arch-core.

## Traceability

- Requirements: LW-FR-RND-001, LW-FR-AGT-020.
- Issues: #71.
- Design: none (data-driven; no new UI surface beyond the Library list).
- Milestone: v0.3.0 (target).
- Status: approved
- Approval: approved by Pavel in chat on 2026-12-10 (instruction to prepare the Mistral prompt
  covering 026, the OPA rework and 020); implementation Mistral Vibe, review Qwen.

## Out of scope

Icon editing UI, pack marketplace/download, per-user pack selection; policy rules (lw-chg-022).

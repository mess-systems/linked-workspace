// SPDX-License-Identifier: AGPL-3.0-only
// Browser-safe public API. Node-only file IO and target-config loading live at
// the `@linked-workspace/arch-core/node` subpath so browser bundles never pull
// node builtins (mirrors arch-render/headless).
export * from './schema/index.js';
// lw-chg-032 P7.1 (ADR-022 step 1): the presentation vocabulary moved out of
// the semantic catalog into the presentation module (layer L2). Re-exported
// here so package-root consumers keep one import surface; model modules under
// schema/ and behaviour packages must not import the presentation module
// directly (scripts/check-boundaries.ts).
export * from './presentation/index.js';
export * from './diagram-document.js';
export * from './diff.js';
export * from './grouping.js';
export * from './requirements.js';
export * from './graph.js';

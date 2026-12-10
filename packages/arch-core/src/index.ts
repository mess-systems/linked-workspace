// SPDX-License-Identifier: AGPL-3.0-only
// Browser-safe public API. Node-only file IO and target-config loading live at
// the `@linked-workspace/arch-core/node` subpath so browser bundles never pull
// node builtins (mirrors arch-render/headless).
export * from './schema/index.js';
export * from './diagram-document.js';
export * from './diff.js';

// SPDX-License-Identifier: AGPL-3.0-only
// Browser-safe public API. Node-only headless PNG render lives at the
// `@linked-workspace/arch-render/headless` subpath so browser bundles never
// pull the native canvas dependency.
export * from './editor/index.js';
export * from './composite-ids.js';

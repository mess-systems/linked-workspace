// SPDX-License-Identifier: AGPL-3.0-only
// Browser-safe public API (SSE parsing). Node-only runner, tools and service
// live at the `@linked-workspace/arch-agent/node` subpath so browser bundles
// never pull the native canvas or the AI SDK.
export * from './agent-sse.js';

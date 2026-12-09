// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-021 AC-6 (F1): true when an import/link failure means the process holds a
 * module graph older than the working tree (a merge added an export). Kept in a
 * tiny module so main.ts can classify without eagerly loading the MCP graph.
 */
export function isStaleModuleGraphError(message: string): boolean {
  return /not found in module|ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|Cannot find module/.test(message);
}

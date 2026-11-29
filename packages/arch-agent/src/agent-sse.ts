// SPDX-License-Identifier: AGPL-3.0-only
import type { DiagramAgentStreamEvent } from './run-diagram-agent.js';

/**
 * Parse one SSE line (`data: {...}`) from `/api/agent/diagram`.
 * Ignores comments, event names, and malformed JSON.
 */
export function parseAgentSseLine(line: string): DiagramAgentStreamEvent | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data:')) return null;
  const payload = trimmed.slice(5).trim();
  if (!payload) return null;
  try {
    const ev = JSON.parse(payload) as DiagramAgentStreamEvent;
    if (!ev || typeof ev !== 'object' || typeof (ev as { type?: unknown }).type !== 'string') {
      return null;
    }
    return ev;
  } catch {
    return null;
  }
}

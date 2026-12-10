// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Agent event bus (lw-chg-016-agent-events-and-idempotency, LW-FR-AGT-017):
 * server-sent events on GET /api/events — `models.changed` (id, revision,
 * source), `proposal.decided` (proposalId, status, by), `model.created`.
 *
 * `affordances.changed` (id, revision — clients re-fetch their per-action
 * snapshot from /whoami), and `models.changed`/`proposal.decided`/`model.created`.
 * Replay window: the last 500 events or 10 minutes, whichever is smaller, kept
 * in memory (per process). A `Last-Event-ID` that is not in the window replays
 * nothing — the client resyncs with canvas_snapshot, which carries the
 * revision the events point at.
 */

export type AgentEventType = 'models.changed' | 'proposal.decided' | 'model.created' | 'affordances.changed';

export type AgentEvent = {
  id: string;
  type: AgentEventType;
  at: string;
  data: Record<string, unknown>;
};

const MAX_EVENTS = 500;
const MAX_AGE_MS = 10 * 60 * 1000;

let seq = 0;
const buffer: AgentEvent[] = [];
const listeners = new Set<(e: AgentEvent) => void>();

function prune(now = Date.now()): void {
  const cutoff = now - MAX_AGE_MS;
  while (buffer.length > MAX_EVENTS || (buffer.length > 0 && Date.parse(buffer[0]!.at) < cutoff)) {
    buffer.shift();
  }
}

/** Publish one event: assigns a stable monotonic id, buffers it, notifies listeners. */
export function publish(type: AgentEventType, data: Record<string, unknown>): AgentEvent {
  prune();
  const ev: AgentEvent = { id: `evt-${++seq}`, type, at: new Date().toISOString(), data };
  buffer.push(ev);
  for (const l of [...listeners]) {
    try {
      l(ev);
    } catch {
      /* a broken listener must not break the write path */
    }
  }
  return ev;
}

/** Events after `lastId`; empty when lastId is unknown or null means "from now" handled by the caller. */
export function replayAfter(lastId: string | null): AgentEvent[] {
  prune();
  if (lastId === null) return [];
  const idx = buffer.findIndex((e) => e.id === lastId);
  if (idx < 0) return [];
  return buffer.slice(idx + 1);
}

/** All buffered events (tests). */
export function bufferedEvents(): AgentEvent[] {
  prune();
  return [...buffer];
}

export function subscribe(listener: (e: AgentEvent) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** SSE wire format: id, event name, JSON data. */
export function formatSse(ev: AgentEvent): string {
  return `id: ${ev.id}\nevent: ${ev.type}\ndata: ${JSON.stringify({ at: ev.at, ...ev.data })}\n\n`;
}

/** Test helper: drop the buffer and reset the id sequence. */
export function resetEvents(): void {
  seq = 0;
  buffer.length = 0;
}

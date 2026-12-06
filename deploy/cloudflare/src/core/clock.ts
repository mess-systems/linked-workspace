// SPDX-License-Identifier: AGPL-3.0-only
/** Injected clock: idle, deadline and month rollover run in seconds in tests. */
export interface Clock {
  now(): number;
}

export const systemClock: Clock = { now: () => Date.now() };

export function fixedClock(now: number): Clock & { set(ms: number): void } {
  let t = now;
  return { now: () => t, set: (ms: number) => (t = ms) };
}

/** UTC calendar month key (YYYY-MM) and UTC day key (YYYY-MM-DD). */
export function monthKey(now: number): string {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function dayKey(now: number): string {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/** Milliseconds from `now` until the first day of the next UTC month. */
export function msUntilNextMonth(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - now;
}

// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Admission ledger: session cap, idle and maximum session length, per-address
 * start limits (keyed hash only, removed after two days) and the monthly budget
 * of container minutes with reservation and refund. Runs over the SqlDb
 * interface, so the same code persists in a Durable Object SQLite storage (AC-10)
 * and in bun:sqlite in tests.
 */
import type { Clock } from './clock.js';
import { dayKey, monthKey, msUntilNextMonth } from './clock.js';
import type { DemoLimits } from './limits.js';
import type { SqlDb } from './sql.js';

export type SessionState = 'active' | 'ended' | 'unknown';

export type AcquireResult =
  | { ok: true; deadline: number }
  | { ok: false; kind: 'full'; retryAfterSeconds: number }
  | { ok: false; kind: 'budget'; retryAfterSeconds: number };

export class AdmissionLedger {
  constructor(
    private db: SqlDb,
    private clock: Clock,
    private limits: DemoLimits,
  ) {}

  init(): void {
    this.db.exec(`CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL,
      last_activity INTEGER NOT NULL,
      deadline_at INTEGER NOT NULL,
      state TEXT NOT NULL,
      end_reason TEXT,
      address_hash TEXT NOT NULL,
      reserved_minutes INTEGER NOT NULL,
      used_minutes INTEGER NOT NULL DEFAULT 0,
      ended_at INTEGER
    )`);
    // Existing databases (dev) may lack the column.
    try {
      this.db.exec('ALTER TABLE sessions ADD COLUMN ended_at INTEGER');
    } catch {
      // column already exists
    }
    this.db.exec(`CREATE TABLE IF NOT EXISTS starts (
      address_hash TEXT NOT NULL,
      day TEXT NOT NULL,
      count INTEGER NOT NULL,
      PRIMARY KEY (address_hash, day)
    )`);
    this.db.exec(`CREATE TABLE IF NOT EXISTS usage (
      month TEXT NOT NULL PRIMARY KEY,
      minutes INTEGER NOT NULL
    )`);
    this.db.exec(`CREATE TABLE IF NOT EXISTS used_tokens (
      token_hash TEXT PRIMARY KEY,
      used_at INTEGER NOT NULL
    )`);
  }

  /** Delete per-address counts, used check tokens and ended sessions older than two days. */
  cleanup(now: number): void {
    const twoDaysAgo = now - 2 * 24 * 60 * 60 * 1000;
    this.db.exec('DELETE FROM starts WHERE day < ?', dayKey(twoDaysAgo));
    this.db.exec('DELETE FROM used_tokens WHERE used_at < ?', twoDaysAgo);
    // Ended sessions keep the address hash; delete them with the same two-day rule.
    this.db.exec("DELETE FROM sessions WHERE state = 'ended' AND ended_at IS NOT NULL AND ended_at < ?", twoDaysAgo);
  }

  /** Strict per-address starts per UTC day (AC-8). Returns false at the daily limit. */
  recordStart(addressHash: string, now: number): boolean {
    this.cleanup(now);
    const day = dayKey(now);
    const rows = this.db.exec('SELECT count FROM starts WHERE address_hash = ? AND day = ?', addressHash, day).toArray();
    const current = rows.length > 0 ? Number(rows[0]!['count']) : 0;
    if (current >= this.limits.STARTS_PER_ADDRESS_PER_DAY) return false;
    if (rows.length > 0) {
      this.db.exec('UPDATE starts SET count = ? WHERE address_hash = ? AND day = ?', current + 1, addressHash, day);
    } else {
      this.db.exec('INSERT INTO starts (address_hash, day, count) VALUES (?, ?, 1)', addressHash, day);
    }
    return true;
  }

  /** A used check token may never be replayed (AC-2). Returns false on replay. */
  consumeToken(tokenHash: string, now: number): boolean {
    this.cleanup(now);
    const rows = this.db.exec('SELECT token_hash FROM used_tokens WHERE token_hash = ?', tokenHash).toArray();
    if (rows.length > 0) return false;
    this.db.exec('INSERT INTO used_tokens (token_hash, used_at) VALUES (?, ?)', tokenHash, now);
    return true;
  }

  /**
   * Release leases that ran out without a report from their container: past the
   * hard deadline (AC-7, AC-10) or past the idle time (AC-6), so an abandoned
   * tab frees its slot and its reserved minutes.
   */
  releaseExpiredLeases(now: number): void {
    const idleMs = this.limits.IDLE_MINUTES * 60 * 1000;
    const rows = this.db
      .exec('SELECT id, deadline_at, last_activity FROM sessions WHERE state = ?', 'active')
      .toArray();
    for (const row of rows) {
      const id = String(row['id']);
      if (Number(row['deadline_at']) <= now) this.end(id, now, 'lease-expired');
      else if (Number(row['last_activity']) + idleMs <= now) this.end(id, now, 'idle');
    }
  }

  /**
   * Reserve a slot: cap on running sessions (AC-5) and the monthly budget of
   * container minutes (AC-9). Reserves SESSION_MAX_MINUTES at start.
   */
  acquire(sessionId: string, addressHash: string, now: number): AcquireResult {
    this.releaseExpiredLeases(now);
    const active = this.db.exec('SELECT COUNT(*) AS n FROM sessions WHERE state = ?', 'active').toArray();
    const running = Number(active[0]!['n'] ?? 0);
    if (running >= this.limits.MAX_SESSIONS) {
      // Retry after the earliest deadline among the running sessions.
      const next = this.db
        .exec('SELECT MIN(deadline_at) AS m FROM sessions WHERE state = ?', 'active')
        .toArray();
      const earliest = next.length > 0 && next[0]!['m'] != null ? Number(next[0]!['m']) : now;
      return { ok: false, kind: 'full', retryAfterSeconds: Math.max(1, Math.ceil((earliest - now) / 1000)) };
    }
    const month = monthKey(now);
    const usageRows = this.db.exec('SELECT minutes FROM usage WHERE month = ?', month).toArray();
    const used = usageRows.length > 0 ? Number(usageRows[0]!['minutes']) : 0;
    if (used + this.limits.SESSION_MAX_MINUTES > this.limits.MONTHLY_CONTAINER_MINUTES) {
      return { ok: false, kind: 'budget', retryAfterSeconds: Math.ceil(msUntilNextMonth(now) / 1000) };
    }
    const deadline = now + this.limits.SESSION_MAX_MINUTES * 60 * 1000;
    this.db.exec(
      'INSERT INTO sessions (id, created_at, last_activity, deadline_at, state, address_hash, reserved_minutes, used_minutes) VALUES (?, ?, ?, ?, ?, ?, ?, 0)',
      sessionId,
      now,
      now,
      deadline,
      'active',
      addressHash,
      this.limits.SESSION_MAX_MINUTES,
    );
    if (usageRows.length > 0) {
      this.db.exec('UPDATE usage SET minutes = ? WHERE month = ?', used + this.limits.SESSION_MAX_MINUTES, month);
    } else {
      this.db.exec('INSERT INTO usage (month, minutes) VALUES (?, ?)', month, this.limits.SESSION_MAX_MINUTES);
    }
    return { ok: true, deadline };
  }

  /**
   * Activity check with the injected clock: ends the session at its hard deadline
   * (AC-7) or after the idle time (AC-6), and refreshes last_activity otherwise.
   */
  touch(sessionId: string, now: number): SessionState {
    const rows = this.db
      .exec('SELECT state, last_activity, deadline_at, created_at, reserved_minutes FROM sessions WHERE id = ?', sessionId)
      .toArray();
    if (rows.length === 0) return 'unknown';
    const row = rows[0]!;
    if (row['state'] !== 'active') return 'ended';
    const deadline = Number(row['deadline_at']);
    const lastActivity = Number(row['last_activity']);
    if (now >= deadline) {
      this.end(sessionId, now, 'max-length');
      return 'ended';
    }
    if (now - lastActivity > this.limits.IDLE_MINUTES * 60 * 1000) {
      this.end(sessionId, now, 'idle');
      return 'ended';
    }
    this.db.exec('UPDATE sessions SET last_activity = ? WHERE id = ?', now, sessionId);
    return 'active';
  }

  /** End a session and return the unused part of its reservation to the budget. */
  end(sessionId: string, now: number, reason: string): void {
    const rows = this.db
      .exec('SELECT state, created_at, reserved_minutes FROM sessions WHERE id = ?', sessionId)
      .toArray();
    if (rows.length === 0) return;
    const row = rows[0]!;
    if (row['state'] !== 'active') return;
    const createdAt = Number(row['created_at']);
    const reserved = Number(row['reserved_minutes']);
    const used = Math.min(reserved, Math.max(0, Math.ceil((now - createdAt) / 60_000)));
    const refund = reserved - used;
    const month = monthKey(createdAt);
    this.db.exec('UPDATE sessions SET state = ?, end_reason = ?, used_minutes = ?, ended_at = ? WHERE id = ?', 'ended', reason, used, now, sessionId);
    if (refund > 0) {
      const usageRows = this.db.exec('SELECT minutes FROM usage WHERE month = ?', month).toArray();
      const minutes = usageRows.length > 0 ? Math.max(0, Number(usageRows[0]!['minutes']) - refund) : 0;
      this.db.exec('UPDATE usage SET minutes = ? WHERE month = ?', minutes, month);
    }
  }

  state(sessionId: string): SessionState {
    const rows = this.db.exec('SELECT state FROM sessions WHERE id = ?', sessionId).toArray();
    if (rows.length === 0) return 'unknown';
    return rows[0]!['state'] === 'active' ? 'active' : 'ended';
  }

  /** Introspection for tests and the report. */
  counts(now: number): { running: number; minutesThisMonth: number; startsToday: number } {
    const running = Number(this.db.exec('SELECT COUNT(*) AS n FROM sessions WHERE state = ?', 'active').toArray()[0]!['n']);
    const month = monthKey(now);
    const usageRows = this.db.exec('SELECT minutes FROM usage WHERE month = ?', month).toArray();
    const minutesThisMonth = usageRows.length > 0 ? Number(usageRows[0]!['minutes']) : 0;
    const day = dayKey(now);
    const startsToday = Number(this.db.exec('SELECT COALESCE(SUM(count), 0) AS n FROM starts WHERE day = ?', day).toArray()[0]!['n']);
    return { running, minutesThisMonth, startsToday };
  }
}

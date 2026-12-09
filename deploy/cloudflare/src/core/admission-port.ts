// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Async port the router uses to reach the Admission object. Locally (tests, dev
 * server) it wraps the ledger directly; on Cloudflare it forwards to the
 * Admission Durable Object over RPC.
 */
import { AdmissionLedger, type AcquireResult, type SessionState } from './ledger.js';

export interface Admission {
  acquire(sessionId: string, addressHash: string, now: number): Promise<AcquireResult>;
  touch(sessionId: string, now: number): Promise<SessionState>;
  end(sessionId: string, now: number, reason: string): Promise<void>;
  recordStart(addressHash: string, now: number): Promise<boolean>;
  consumeToken(tokenHash: string, now: number): Promise<boolean>;
  state(sessionId: string): Promise<SessionState>;
}

export class LedgerAdmission implements Admission {
  constructor(private ledger: AdmissionLedger) {}
  acquire(sessionId: string, addressHash: string, now: number): Promise<AcquireResult> {
    return Promise.resolve(this.ledger.acquire(sessionId, addressHash, now));
  }
  touch(sessionId: string, now: number): Promise<SessionState> {
    return Promise.resolve(this.ledger.touch(sessionId, now));
  }
  end(sessionId: string, now: number, reason: string): Promise<void> {
    this.ledger.end(sessionId, now, reason);
    return Promise.resolve();
  }
  recordStart(addressHash: string, now: number): Promise<boolean> {
    return Promise.resolve(this.ledger.recordStart(addressHash, now));
  }
  consumeToken(tokenHash: string, now: number): Promise<boolean> {
    return Promise.resolve(this.ledger.consumeToken(tokenHash, now));
  }
  state(sessionId: string): Promise<SessionState> {
    return Promise.resolve(this.ledger.state(sessionId));
  }
}

/** RPC op names shared by the DO and the client stub. */
export type AdmissionOp =
  | { op: 'acquire'; sessionId: string; addressHash: string; now: number }
  | { op: 'touch'; sessionId: string; now: number }
  | { op: 'end'; sessionId: string; now: number; reason: string }
  | { op: 'recordStart'; addressHash: string; now: number }
  | { op: 'consumeToken'; tokenHash: string; now: number }
  | { op: 'state'; sessionId: string }
  | { op: 'counts'; now: number };

export function applyAdmissionOp(ledger: AdmissionLedger, op: AdmissionOp): unknown {
  switch (op.op) {
    case 'acquire':
      return ledger.acquire(op.sessionId, op.addressHash, op.now);
    case 'touch':
      return { state: ledger.touch(op.sessionId, op.now) };
    case 'end':
      ledger.end(op.sessionId, op.now, op.reason);
      return { ok: true };
    case 'recordStart':
      return { ok: ledger.recordStart(op.addressHash, op.now) };
    case 'consumeToken':
      return { ok: ledger.consumeToken(op.tokenHash, op.now) };
    case 'state':
      return { state: ledger.state(op.sessionId) };
    case 'counts':
      return ledger.counts(op.now);
  }
}

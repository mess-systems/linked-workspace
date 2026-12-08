// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Admission Durable Object core: the SQLite-backed ledger behind a small RPC
 * interface. Plain class so tests run it against bun:sqlite; exports.ts wraps
 * it in a DurableObject for Cloudflare.
 */
import { applyAdmissionOp, type AdmissionOp } from '../core/admission-port.js';
import { AdmissionLedger } from '../core/ledger.js';
import { systemClock } from '../core/clock.js';
import { limitsFromVars } from '../core/limits.js';
import type { SqlDb } from '../core/sql.js';
import type { Env } from './env.js';

export class AdmissionCore {
  readonly ledger: AdmissionLedger;

  constructor(sql: SqlDb, env: Env) {
    this.ledger = new AdmissionLedger(sql, systemClock, limitsFromVars(env as unknown as Record<string, string | undefined>));
    this.ledger.init();
  }

  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'POST') {
      return new Response(JSON.stringify({ code: 'METHOD_NOT_ALLOWED', message: 'POST only' }), { status: 405, headers: { 'content-type': 'application/json' } });
    }
    let op: AdmissionOp;
    try {
      op = (await req.json()) as AdmissionOp;
    } catch {
      return new Response(JSON.stringify({ code: 'VALIDATION_FAILED', message: 'Invalid JSON' }), { status: 400, headers: { 'content-type': 'application/json' } });
    }
    const result = applyAdmissionOp(this.ledger, op);
    return new Response(JSON.stringify(result), { headers: { 'content-type': 'application/json' } });
  }
}

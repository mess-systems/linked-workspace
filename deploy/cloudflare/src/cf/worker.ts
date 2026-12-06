// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Worker entry: wires the platform-neutral router to the Cloudflare bindings —
 * the Admission Durable Object (ledger RPC), the Session Durable Object
 * namespace (one per session), the Rate Limiting binding (burst limit) and the
 * Siteverify client (Turnstile check).
 */
import { createRouter } from '../core/router.js';
import type { Admission, AdmissionOp } from '../core/admission-port.js';
import type { AcquireResult, SessionState } from '../core/ledger.js';
import { SiteverifyClient, type BurstLimiter } from '../core/turnstile.js';
import { systemClock } from '../core/clock.js';
import type { SessionEnv, SessionFactory, SessionHandle } from '../core/backend.js';
import { configFromEnv, type Env } from './env.js';

interface FetcherLike {
  fetch(req: Request): Promise<Response>;
}

/** Admission port over the Durable Object stub (RPC ops). */
class DoAdmission implements Admission {
  constructor(private stub: FetcherLike) {}

  private async call<T>(op: AdmissionOp): Promise<T> {
    const res = await this.stub.fetch(new Request('https://admission.example.com/rpc', { method: 'POST', body: JSON.stringify(op) }));
    return (await res.json()) as T;
  }

  acquire(sessionId: string, addressHash: string, now: number): Promise<AcquireResult> {
    return this.call<AcquireResult>({ op: 'acquire', sessionId, addressHash, now });
  }
  async touch(sessionId: string, now: number): Promise<SessionState> {
    return (await this.call<{ state: SessionState }>({ op: 'touch', sessionId, now })).state;
  }
  async end(sessionId: string, now: number, reason: string): Promise<void> {
    await this.call({ op: 'end', sessionId, now, reason });
  }
  async recordStart(addressHash: string, now: number): Promise<boolean> {
    return (await this.call<{ ok: boolean }>({ op: 'recordStart', addressHash, now })).ok;
  }
  async consumeToken(tokenHash: string, now: number): Promise<boolean> {
    return (await this.call<{ ok: boolean }>({ op: 'consumeToken', tokenHash, now })).ok;
  }
  async state(sessionId: string): Promise<SessionState> {
    return (await this.call<{ state: SessionState }>({ op: 'state', sessionId })).state;
  }
}

/** Workers Rate Limiting binding as the per-address burst limit (AC-8). */
class CfBurstLimiter implements BurstLimiter {
  constructor(private rl: { limit(options: { key: string }): Promise<{ success: boolean }> }) {}
  async allow(key: string): Promise<boolean> {
    const outcome = await this.rl.limit({ key });
    return outcome.success;
  }
}

/** Session factory over the Session Durable Object namespace (one object per session). */
class DoSessionFactory implements SessionFactory {
  constructor(private env: Env) {}

  async create(sessionId: string, env: SessionEnv): Promise<SessionHandle> {
    const ns = this.env.SESSION;
    const stub = ns.get(ns.idFromName(sessionId)) as unknown as FetcherLike;
    await stub.fetch(new Request('https://session.example.com/init', { method: 'POST', body: JSON.stringify(env) }));
    return {
      ready: async () => {
        const res = await stub.fetch(new Request('https://session.example.com/ready'));
        const body = (await res.json()) as { ready?: boolean };
        return body.ready === true;
      },
      fetch: (req: Request) => stub.fetch(req),
    };
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const config = configFromEnv(env);
    const admissionNs = env.ADMISSION;
    const router = createRouter({
      config,
      clock: systemClock,
      admission: new DoAdmission(admissionNs.get(admissionNs.idFromName('admission')) as unknown as FetcherLike),
      verifier: new SiteverifyClient(config.turnstileSecret),
      burst: new CfBurstLimiter(env.START_BURST),
      sessions: new DoSessionFactory(env),
    });
    return router(req);
  },
};

// Durable Object classes must be exported from the entrypoint (wrangler check).
export { AdmissionDO, SessionDO } from './exports.js';

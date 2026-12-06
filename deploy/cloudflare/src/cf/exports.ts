// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Durable Object class exports for wrangler.jsonc. The thin wrappers extend
 * DurableObject from cloudflare:workers and delegate to the plain cores, which
 * tests drive with a recording context.
 */
import { DurableObject } from 'cloudflare:workers';
import type { DurableObjectState } from 'cloudflare:workers';
import { AdmissionCore } from './admission-do.js';
import { SessionCore, type DoCtxLike } from './session-core.js';
import { limitsFromVars } from '../core/limits.js';
import type { Env } from './env.js';

export class AdmissionDO extends DurableObject<Env> {
  private core: AdmissionCore;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.core = new AdmissionCore(ctx.storage.sql, env);
  }

  override async fetch(req: Request): Promise<Response> {
    return this.core.fetch(req);
  }
}

export class SessionDO extends DurableObject<Env> {
  private core: SessionCore;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.core = new SessionCore(ctx as unknown as DoCtxLike, env, limitsFromVars(env as Record<string, string | undefined>));
  }

  override async fetch(req: Request): Promise<Response> {
    return this.core.fetch(req);
  }

  override async alarm(): Promise<void> {
    return this.core.alarm();
  }
}

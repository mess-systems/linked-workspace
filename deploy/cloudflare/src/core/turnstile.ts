// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Turnstile verifier behind an interface. The real client posts to the documented
 * Siteverify endpoint; tests run a local server that implements the same request
 * and response (secret, response, remoteip -> success, error-codes, hostname).
 */
export interface SiteverifyResponse {
  success: boolean;
  hostname?: string;
  'error-codes'?: string[];
  challenge_ts?: string;
}

export interface TurnstileVerifier {
  verify(token: string, remoteIp: string): Promise<SiteverifyResponse>;
}

export const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export class SiteverifyClient implements TurnstileVerifier {
  constructor(
    private secret: string,
    private url: string = SITEVERIFY_URL,
    private fetchFn: typeof fetch = fetch,
  ) {}

  async verify(token: string, remoteIp: string): Promise<SiteverifyResponse> {
    const body = new URLSearchParams({ secret: this.secret, response: token, remoteip: remoteIp });
    const res = await this.fetchFn(this.url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!res.ok) return { success: false, 'error-codes': [`siteverify-http-${res.status}`] };
    return (await res.json()) as SiteverifyResponse;
  }
}

/** Per-address burst limit. On Cloudflare this is the Workers Rate Limiting
 *  binding (approximate per location); in tests an in-memory sliding window. */
export interface BurstLimiter {
  allow(key: string, now: number): Promise<boolean>;
}

export class InMemoryBurstLimiter implements BurstLimiter {
  private hits = new Map<string, number[]>();
  constructor(private limitPerMinute: number) {}

  allow(key: string, now: number): Promise<boolean> {
    const windowStart = now - 60_000;
    const hits = (this.hits.get(key) ?? []).filter((t) => t > windowStart);
    if (hits.length >= this.limitPerMinute) {
      this.hits.set(key, hits);
      return Promise.resolve(false);
    }
    hits.push(now);
    this.hits.set(key, hits);
    return Promise.resolve(true);
  }
}

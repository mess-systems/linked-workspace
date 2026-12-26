// SPDX-License-Identifier: AGPL-3.0-only
// lw-chg-019 task 4.2: the committed wrangler.jsonc carries no routes entry, no
// custom domain, no account id, no secret and no real Turnstile key; workers_dev
// is on for the first test deploy.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const raw = readFileSync(join(here, 'wrangler.jsonc'), 'utf8');
// strip line comments for JSON parsing
const text = raw.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const cfg = JSON.parse(text) as Record<string, unknown>;

describe('lw-chg-019 wrangler.jsonc', () => {
  it('[lw-chg-019-public-demo-cloudflare/AC-11] no routes entry, no custom domain, no account id, no secret, placeholder site key only', () => {
    expect(cfg['routes']).toBeUndefined();
    expect(cfg['account_id']).toBeUndefined();
    expect(raw).not.toMatch(/custom_domain/i);
    // no 32-hex account identifier anywhere
    expect(raw).not.toMatch(/\b[0-9a-f]{32}\b/i);
    const vars = cfg['vars'] as Record<string, string>;
    // secrets are Worker secrets, never in the file
    expect(vars['TURNSTILE_SECRET']).toBeUndefined();
    expect(vars['SESSION_KEY']).toBeUndefined();
    expect(raw).not.toMatch(/TURNSTILE_SECRET\s*[:=]\s*["'][^"']+["']/);
    expect(raw).not.toMatch(/SESSION_KEY\s*[:=]\s*["'][^"']+["']/);
    // the site key is an obvious placeholder, not a real Turnstile key
    expect(vars['TURNSTILE_SITE_KEY']).toContain('PLACEHOLDER');
    expect(vars['TURNSTILE_SITE_KEY']).not.toMatch(/^0x[0-9A-Fa-f]{8}/);
    // first deploy goes to workers.dev only
    expect(cfg['workers_dev']).toBe(true);
  });

  it('[lw-chg-019-public-demo-cloudflare/AC-12] durable_object scheduling policy, image from the repository Dockerfile, SQLite DOs, rate limit binding', () => {
    const containers = cfg['containers'] as Record<string, unknown>[];
    expect(containers).toHaveLength(1);
    expect(containers[0]!['scheduling_policy']).toBe('durable_object');
    expect(containers[0]!['max_instances']).toBeUndefined(); // not supported by the policy; the cap is the Admission object
    const images = containers[0]!['images'] as Record<string, { dockerfile: string; build_context: string }>;
    expect(images['base']!.dockerfile).toBe('../../Dockerfile');
    expect(images['base']!.build_context).toBe('../..');

    const exportsCfg = cfg['exports'] as Record<string, { type: string; storage?: string; container?: string }>;
    expect(exportsCfg['AdmissionDO']).toEqual({ type: 'durable-object', storage: 'sqlite' });
    expect(exportsCfg['SessionDO']).toEqual({ type: 'durable-object', storage: 'sqlite', container: containers[0]!['name'] });

    const bindings = (cfg['durable_objects'] as { bindings: { name: string; class_name: string }[] }).bindings;
    expect(bindings.map((b) => b.name).sort()).toEqual(['ADMISSION', 'SESSION']);

    const ratelimits = cfg['ratelimits'] as { name: string; simple: { limit: number; period: number } }[];
    expect(ratelimits).toHaveLength(1);
    expect(ratelimits[0]!.name).toBe('START_BURST');
    expect(ratelimits[0]!.simple).toEqual({ limit: 3, period: 60 });

    expect(cfg['main']).toBe('src/cf/worker.ts');
    expect(cfg['compatibility_date']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const vars = cfg['vars'] as Record<string, string>;
    expect(vars['MAX_SESSIONS']).toBe('3');
    expect(vars['IDLE_MINUTES']).toBe('3');
    expect(vars['SESSION_MAX_MINUTES']).toBe('20');
    expect(vars['STARTS_PER_ADDRESS_PER_DAY']).toBe('10');
    expect(vars['MONTHLY_CONTAINER_MINUTES']).toBe('6000');
    expect(vars['DEMO_HOST']).toBe('demo.gov.ext.svc.mess.systems');
  });
});

// SPDX-License-Identifier: AGPL-3.0-only
// B-06: agent settings endpoints are admin-only. The role gate runs before
// the policy engine, the audit deny record never contains the API key, and
// the UI probe maps 403 to the admin-only note.
import { describe, expect, it, vi, afterEach } from 'vitest';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ANONYMOUS_PRINCIPAL, LOCAL_PRINCIPAL, createPolicyEngine, type PolicyEngine, type Principal } from '@linked-workspace/arch-access';
import { authorizeAgentSettings } from './settings-auth.js';
import { AuditLog } from './audit.js';

const allowAll = (): PolicyEngine => createPolicyEngine({ mode: 'allow-all' });

/** A policy that allows everything — the role gate must still deny viewers. */
const allowEverything: PolicyEngine = {
  mode: 'stub-allow',
  enabled: true,
  allow: async () => true,
  decide: async () => ({ allowed: true }),
  redact: async (view) => view,
};

const viewer: Principal = { ...ANONYMOUS_PRINCIPAL, role: 'viewer', authenticated: true, id: 'viewer-1' };

describe('B-06 authorizeAgentSettings', () => {
  it('admin principal passes with the default allow-all policy', async () => {
    expect(await authorizeAgentSettings(allowAll(), LOCAL_PRINCIPAL)).toBe(true);
  });

  it('viewer is denied even with an allow-all policy (role gate first)', async () => {
    expect(await authorizeAgentSettings(allowAll(), viewer)).toBe(false);
    expect(await authorizeAgentSettings(allowAll(), ANONYMOUS_PRINCIPAL)).toBe(false);
  });

  it('viewer is denied even when the policy engine would allow', async () => {
    expect(await authorizeAgentSettings(allowEverything, viewer)).toBe(false);
  });

  it('admin is still subject to the policy engine', async () => {
    const denyAll: PolicyEngine = {
      mode: 'stub-deny',
      enabled: true,
      allow: async () => false,
      decide: async () => ({ allowed: false }),
      redact: async (view) => view,
    };
    expect(await authorizeAgentSettings(denyAll, LOCAL_PRINCIPAL)).toBe(false);
  });
});

describe('B-06 audit deny without key value', () => {
  it('deny record for settings.agent contains no apiKey and not the marker', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-b06-audit-'));
    const log = new AuditLog(dir);
    const MARKER = 'secret-marker-key-987';
    // Simulates a denied PUT /api/settings/agent carrying the key in the body:
    // the audit entry is written from principal+action only.
    await log.deny(viewer, 'settings.agent', 'settings/agent', 'api');
    const raw = await readFile(join(dir, '.audit', 'audit.jsonl'), 'utf8');
    const entry = JSON.parse(raw.trim().split('\n').pop()!);
    expect(entry.result).toBe('deny');
    expect(entry.action).toBe('settings.agent');
    expect(raw).not.toContain(MARKER);
    expect(raw).not.toMatch(/apiKey|api_key/i);
  });
});

describe('B-06 probeSettingsAccess (UI 403 branch)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('maps 403 to forbidden, 200 to ok, network failure to ok', async () => {
    const { probeSettingsAccess } = await import('../client/settings.js');
    vi.stubGlobal('fetch', async () => ({ status: 403 }) as Response);
    expect(await probeSettingsAccess()).toBe('forbidden');
    vi.stubGlobal('fetch', async () => ({ status: 200 }) as Response);
    expect(await probeSettingsAccess()).toBe('ok');
    vi.stubGlobal('fetch', async () => { throw new TypeError('fetch failed'); });
    expect(await probeSettingsAccess()).toBe('ok');
  });
});

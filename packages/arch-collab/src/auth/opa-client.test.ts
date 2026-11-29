// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiagramSpec } from '../../schema/diagram-spec.js';
import type { Principal } from './types.js';
import { isOpaPolicyEnabled, policyAllow, redactSpecByPolicy } from './opa-client.js';

describe('redactSpecByPolicy', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.OPA_ALLOW_URL;
  });

  beforeEach(() => {
    process.env.OPA_ALLOW_URL = 'http://127.0.0.1:7766/v1/data/arch/diagram/allow';
  });

  it('redacts title/subtitle/properties when denied', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ result: false }),
    } as Response);

    const spec: DiagramSpec = {
      nodes: [
        {
          id: 'n1',
          type: 'SERVICE',
          title: 'auth',
          subtitle: 'svc',
          x: 10,
          y: 20,
          properties: {
            ip: '192.0.2.1',
          },
        },
      ],
      edges: [
        {
          id: 'e1',
          source: 'n1',
          target: 'n1',
          label: 'HTTPS',
          properties: {
            ip: '198.51.100.10',
          },
        },
      ],
    };

    const principal: Principal = {
      type: 'anonymous',
      id: 'anon',
      role: 'viewer',
      authenticated: false,
    };

    const redacted = await redactSpecByPolicy(spec, {
      action: 'read',
      principal,
      resource: { room: 'demo' },
    });

    expect(redacted.nodes[0]?.title).toBe('<redacted>');
    expect(redacted.nodes[0]?.subtitle).toBe('');
    expect(redacted.nodes[0]?.properties).toBeUndefined();
    expect(redacted.edges[0]?.properties).toBeUndefined();
  });

  it('keeps non-sensitive fields while masking denied sensitive properties', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
      const field = body?.input?.resource?.field as string | undefined;
      const allowed = field === 'title' || field === 'subtitle';
      return {
        ok: true,
        json: async () => ({ result: allowed }),
      } as Response;
    });

    const spec: DiagramSpec = {
      nodes: [
        {
          id: 'n1',
          type: 'SERVICE',
          title: 'orders',
          subtitle: 'svc',
          x: 10,
          y: 20,
          properties: {
            ip: '192.0.2.8',
            containerName: 'orders-1',
          },
        },
      ],
      edges: [
        {
          id: 'e1',
          source: 'n1',
          target: 'n1',
          label: 'HTTPS',
          properties: {
            ip: '198.51.100.10',
          },
        },
      ],
    };

    const principal: Principal = {
      type: 'human',
      id: 'eve',
      role: 'viewer',
      authenticated: true,
    };

    const redacted = await redactSpecByPolicy(spec, {
      action: 'read',
      principal,
      resource: { room: 'demo' },
    });

    expect(redacted.nodes[0]?.title).toBe('orders');
    expect(redacted.nodes[0]?.subtitle).toBe('svc');
    expect(redacted.nodes[0]?.properties).toBeUndefined();
    expect(redacted.edges[0]?.properties).toBeUndefined();
  });
});

describe('OPA disabled when OPA_ALLOW_URL unset', () => {
  afterEach(() => {
    delete process.env.OPA_ALLOW_URL;
  });

  it('allows all actions without fetching', async () => {
    delete process.env.OPA_ALLOW_URL;
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    expect(isOpaPolicyEnabled()).toBe(false);
    const allowed = await policyAllow({
      action: 'join',
      principal: { type: 'anonymous', id: 'anon', role: 'viewer', authenticated: false },
      resource: { room: 'x' },
    });
    expect(allowed).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

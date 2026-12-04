// SPDX-License-Identifier: AGPL-3.0-only
// LW-NFR-OPS-006: OTLP export is OFF by default — without OTEL_EXPORTER_OTLP_ENDPOINT
// no network call is made. service.name defaults to "linked-workspace".
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { Telemetry, loadTelemetryConfig } from './telemetry.js';

describe('LW-NFR-OPS-006 telemetry', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('disabled without endpoint — recordSave makes no fetch call', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const t = new Telemetry(loadTelemetryConfig({}));
    expect(t.enabled).toBe(false);
    expect(t.serviceName).toBe('linked-workspace');
    await t.recordSave('trace-1', 'model-1');
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('enabled with endpoint — recordSave POSTs to OTLP traces', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    const t = new Telemetry(loadTelemetryConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://collector:4318' }));
    expect(t.enabled).toBe(true);
    await t.recordSave('abc123', 'm1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://collector:4318/v1/traces');
    const body = JSON.parse(String(init.body)) as { resourceSpans: { resource: { attributes: { key: string; value: { stringValue: string } }[] } }[] };
    expect(body.resourceSpans[0]!.resource.attributes[0]!.value.stringValue).toBe('linked-workspace');
    vi.unstubAllGlobals();
  });

  it('service.name comes from OTEL_SERVICE_NAME when set', () => {
    const t = new Telemetry(loadTelemetryConfig({ OTEL_SERVICE_NAME: 'my-ws' }));
    expect(t.serviceName).toBe('my-ws');
  });

  it('fetch failure does not throw (telemetry never breaks the main path)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    const t = new Telemetry(loadTelemetryConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://x:4318' }));
    await expect(t.recordSave('t', 'm')).resolves.toBeUndefined();
    vi.unstubAllGlobals();
  });
});

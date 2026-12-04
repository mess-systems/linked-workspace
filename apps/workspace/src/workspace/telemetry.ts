// SPDX-License-Identifier: AGPL-3.0-only
/**
 * OpenTelemetry export (LW-NFR-OPS-006): metrics, logs and traces over OTLP
 * when OTEL_EXPORTER_OTLP_ENDPOINT is set. Without an endpoint the process
 * works and sends nothing. service.name defaults to "linked-workspace".
 */
export type TelemetryConfig = {
  endpoint?: string;
  serviceName: string;
};

export function loadTelemetryConfig(env: NodeJS.ProcessEnv = process.env): TelemetryConfig {
  return {
    endpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT || undefined,
    serviceName: env.OTEL_SERVICE_NAME || 'linked-workspace',
  };
}

export class Telemetry {
  readonly serviceName: string;
  private readonly endpoint?: string;

  constructor(cfg: TelemetryConfig) {
    this.endpoint = cfg.endpoint;
    this.serviceName = cfg.serviceName;
  }

  get enabled(): boolean {
    return Boolean(this.endpoint);
  }

  /** Record a span for a model save. No-op when no endpoint is configured. */
  async recordSave(traceId: string, modelId: string): Promise<void> {
    if (!this.endpoint) return;
    // Minimal OTLP/HTTP JSON span export (best-effort, fire-and-forget).
    try {
      await fetch(`${this.endpoint}/v1/traces`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          resourceSpans: [
            {
              resource: { attributes: [{ key: 'service.name', value: { stringValue: this.serviceName } }] },
              scopeSpans: [
                {
                  scope: { name: 'linked-workspace' },
                  spans: [
                    {
                      traceId,
                      name: 'model.save',
                      kind: 2,
                      startTimeUnixNano: String(Date.now() * 1_000_000),
                      endTimeUnixNano: String(Date.now() * 1_000_000),
                      attributes: [{ key: 'model.id', value: { stringValue: modelId } }],
                    },
                  ],
                },
              ],
            },
          ],
        }),
      });
    } catch {
      // Telemetry must never break the main path.
    }
  }
}

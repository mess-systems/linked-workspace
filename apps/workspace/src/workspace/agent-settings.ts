// SPDX-License-Identifier: AGPL-3.0-only
/**
 * L-08: agent connection settings stored in `settings/agent.json` (0600) inside
 * the data dir, next to archjson/ but outside archjson/, pages/, views/.
 * The API key is write-only: summaries expose hasKey/source only, the key is
 * never logged, audited or returned. Env vars (AGENT_*) win over the file.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export type AgentSettingsFile = {
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  /** Optional cap sent as max_tokens on agent completions (C-02). */
  maxOutputTokens?: number;
};

/** Normalize a configured cap: a set value is never below 1024 (reasoning models need headroom). */
export function normalizeMaxOutputTokens(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  if (!Number.isFinite(n) || n <= 0) return null;
  const rounded = Math.floor(n);
  return rounded < 1024 ? 1024 : rounded;
}

export type AgentSettingsSource = 'env' | 'settings' | 'none';

export type AgentSettingsSummary = {
  baseUrl: string | null;
  model: string | null;
  hasKey: boolean;
  maxOutputTokens: number | null;
  source: AgentSettingsSource;
  /** Per-field origin so the UI can lock env-provided fields. */
  fieldSources: { baseUrl: AgentSettingsSource; model: AgentSettingsSource; apiKey: AgentSettingsSource; maxOutputTokens: AgentSettingsSource };
};

export function settingsFilePath(archjsonDir: string): string {
  return join(dirname(archjsonDir), 'settings', 'agent.json');
}

export async function readAgentSettingsFile(archjsonDir: string): Promise<AgentSettingsFile> {
  try {
    const raw = await readFile(settingsFilePath(archjsonDir), 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: AgentSettingsFile = {};
    if (typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()) out.baseUrl = parsed.baseUrl.trim();
    if (typeof parsed.model === 'string' && parsed.model.trim()) out.model = parsed.model.trim();
    if (typeof parsed.apiKey === 'string' && parsed.apiKey) out.apiKey = parsed.apiKey;
    const mt = normalizeMaxOutputTokens(parsed.maxOutputTokens);
    if (mt !== null) out.maxOutputTokens = mt;
    return out;
  } catch {
    return {};
  }
}

/** Merge a patch into the settings file; empty apiKey keeps the stored key; deleteKey removes it. */
export async function writeAgentSettingsFile(
  archjsonDir: string,
  patch: { baseUrl?: string; model?: string; apiKey?: string; deleteKey?: boolean; maxOutputTokens?: number | string | null },
): Promise<AgentSettingsFile> {
  const file = await readAgentSettingsFile(archjsonDir);
  const next: AgentSettingsFile = { ...file };
  if (patch.baseUrl !== undefined) {
    const v = patch.baseUrl.trim();
    if (v) next.baseUrl = v;
    else delete next.baseUrl;
  }
  if (patch.model !== undefined) {
    const v = patch.model.trim();
    if (v) next.model = v;
    else delete next.model;
  }
  if (patch.deleteKey) delete next.apiKey;
  else if (patch.apiKey !== undefined && patch.apiKey.length > 0) next.apiKey = patch.apiKey;
  if (patch.maxOutputTokens !== undefined) {
    const mt = normalizeMaxOutputTokens(patch.maxOutputTokens);
    if (mt === null) delete next.maxOutputTokens;
    else next.maxOutputTokens = mt;
  }
  const path = settingsFilePath(archjsonDir);
  await mkdir(dirname(path), { recursive: true });
  // 0600: the file holds a secret.
  await writeFile(path, JSON.stringify(next, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  return next;
}

export type AgentEnvConfig = { baseUrl?: string; model?: string; apiKey?: string; maxOutputTokens?: number | string };

/** Effective config: env wins per field over the settings file. */
export function effectiveAgentConfig(env: AgentEnvConfig, file: AgentSettingsFile): {
  baseUrl: string | null;
  model: string | null;
  apiKey: string | null;
  maxOutputTokens: number | null;
  fieldSources: AgentSettingsSummary['fieldSources'];
} {
  const pick = (envVal: string | undefined, fileVal: string | undefined) =>
    envVal && envVal.trim() ? { value: envVal.trim(), source: 'env' as const } : fileVal ? { value: fileVal, source: 'settings' as const } : { value: null, source: 'none' as const };
  const baseUrl = pick(env.baseUrl, file.baseUrl);
  const model = pick(env.model, file.model);
  const apiKey = pick(env.apiKey, file.apiKey);
  const envMt = normalizeMaxOutputTokens(env.maxOutputTokens);
  const fileMt = normalizeMaxOutputTokens(file.maxOutputTokens);
  const maxOutputTokens = envMt !== null ? { value: envMt, source: 'env' as const } : fileMt !== null ? { value: fileMt, source: 'settings' as const } : { value: null, source: 'none' as const };
  return {
    baseUrl: baseUrl.value,
    model: model.value,
    apiKey: apiKey.value,
    maxOutputTokens: maxOutputTokens.value,
    fieldSources: { baseUrl: baseUrl.source, model: model.source, apiKey: apiKey.source, maxOutputTokens: maxOutputTokens.source },
  };
}

/** Public summary — never contains the key or any part of it. */
export function agentSettingsSummary(archjsonDir: string, env: AgentEnvConfig): Promise<AgentSettingsSummary> {
  return readAgentSettingsFile(archjsonDir).then((file) => {
    const eff = effectiveAgentConfig(env, file);
    return {
      baseUrl: eff.baseUrl,
      model: eff.model,
      hasKey: eff.apiKey !== null,
      maxOutputTokens: eff.maxOutputTokens,
      source: eff.fieldSources.apiKey !== 'none' || eff.fieldSources.model !== 'none' || eff.fieldSources.baseUrl !== 'none'
        ? (eff.fieldSources.model === 'env' || eff.fieldSources.baseUrl === 'env' || eff.fieldSources.apiKey === 'env' ? 'env' : 'settings')
        : 'none',
      fieldSources: eff.fieldSources,
    };
  });
}

/** Redact a provider error so no key echo can leak into responses/logs. */
export function redactProviderError(message: string, apiKey: string | null): string {
  let out = message;
  if (apiKey && apiKey.length > 0) {
    out = out.split(apiKey).join('***');
  }
  // Strip anything that looks like a bearer token.
  out = out.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer ***');
  return out;
}

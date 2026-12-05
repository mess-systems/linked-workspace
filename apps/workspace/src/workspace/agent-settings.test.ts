// SPDX-License-Identifier: AGPL-3.0-only
// L-08 unit: settings merge, env priority, write-only key (summary/redaction),
// file permissions 0600.
import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  agentSettingsSummary,
  effectiveAgentConfig,
  readAgentSettingsFile,
  redactProviderError,
  settingsFilePath,
  writeAgentSettingsFile,
} from './agent-settings.js';

async function seedDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'lw-agent-settings-'));
  return join(dir, 'archjson');
}

describe('L-08 agent settings', () => {
  it('env wins over the settings file per field', () => {
    const eff = effectiveAgentConfig(
      { model: 'env-model', apiKey: 'env-key' },
      { baseUrl: 'http://file', model: 'file-model', apiKey: 'file-key' },
    );
    expect(eff.model).toBe('env-model');
    expect(eff.apiKey).toBe('env-key');
    expect(eff.baseUrl).toBe('http://file');
    expect(eff.fieldSources.model).toBe('env');
    expect(eff.fieldSources.baseUrl).toBe('settings');
  });

  it('PUT merge: empty apiKey keeps the stored key; deleteKey removes it', async () => {
    const dir = await seedDir();
    await writeAgentSettingsFile(dir, { baseUrl: 'http://x', model: 'm', apiKey: 'secret-1' });
    const kept = await writeAgentSettingsFile(dir, { model: 'm2', apiKey: '' });
    expect(kept.apiKey).toBe('secret-1');
    expect(kept.model).toBe('m2');
    const removed = await writeAgentSettingsFile(dir, { deleteKey: true });
    expect(removed.apiKey).toBeUndefined();
  });

  it('summary never exposes the key, reports hasKey/source', async () => {
    const dir = await seedDir();
    await writeAgentSettingsFile(dir, { baseUrl: 'http://x', model: 'm', apiKey: 'marker-key-123' });
    const sum = await agentSettingsSummary(dir, {});
    expect(sum.hasKey).toBe(true);
    expect(sum.source).toBe('settings');
    expect(JSON.stringify(sum)).not.toContain('marker-key-123');
    const sumEnv = await agentSettingsSummary(dir, { model: 'env-m' });
    expect(sumEnv.model).toBe('env-m');
    expect(sumEnv.fieldSources.model).toBe('env');
    expect(JSON.stringify(sumEnv)).not.toContain('marker-key-123');
  });

  it('settings file is written with mode 0600 outside archjson/', async () => {
    const dir = await seedDir();
    await writeAgentSettingsFile(dir, { apiKey: 'k' });
    const path = settingsFilePath(dir);
    expect(path).toBe(join(dir, '..', 'settings', 'agent.json'));
    const st = await stat(path);
    expect(st.mode & 0o777).toBe(0o600);
    const raw = await readFile(path, 'utf8');
    expect(JSON.parse(raw).apiKey).toBe('k');
    // and readable back
    expect((await readAgentSettingsFile(dir)).apiKey).toBe('k');
  });

  it('redactProviderError strips the key and bearer tokens', () => {
    expect(redactProviderError('401 with key sk-abc123 leaked', 'sk-abc123')).not.toContain('sk-abc123');
    expect(redactProviderError('Authorization: Bearer abc.def', null)).toContain('***');
    expect(redactProviderError('plain error', 'k')).toBe('plain error');
  });
});

describe('C-02 maxOutputTokens (AGENT_MAX_OUTPUT_TOKENS)', () => {
  it('unset means no cap; settings value is applied; env wins; below 1024 raises to 1024', () => {
    const eff = (env: Parameters<typeof effectiveAgentConfig>[0], file: Parameters<typeof effectiveAgentConfig>[1]) =>
      effectiveAgentConfig(env, file);
    expect(eff({}, {}).maxOutputTokens).toBeNull();
    expect(eff({}, { maxOutputTokens: 2048 }).maxOutputTokens).toBe(2048);
    expect(eff({ maxOutputTokens: '4096' }, { maxOutputTokens: 2048 }).maxOutputTokens).toBe(4096);
    expect(eff({ maxOutputTokens: '4096' }, { maxOutputTokens: 2048 }).fieldSources.maxOutputTokens).toBe('env');
    expect(eff({}, { maxOutputTokens: 512 }).maxOutputTokens).toBe(1024);
    expect(eff({ maxOutputTokens: 'abc' }, { maxOutputTokens: 2048 }).maxOutputTokens).toBe(2048);
    expect(eff({ maxOutputTokens: 'abc' }, {}).maxOutputTokens).toBeNull();
  });

  it('summary exposes the numeric value and source, never the key', async () => {
    const dir = await seedDir();
    await writeAgentSettingsFile(dir, { apiKey: 'marker-key-c02', maxOutputTokens: 8192 });
    const sum = await agentSettingsSummary(dir, {});
    expect(sum.maxOutputTokens).toBe(8192);
    expect(sum.fieldSources.maxOutputTokens).toBe('settings');
    expect(JSON.stringify(sum)).not.toContain('marker-key-c02');
    const sumEnv = await agentSettingsSummary(dir, { maxOutputTokens: '16384' });
    expect(sumEnv.maxOutputTokens).toBe(16384);
    expect(sumEnv.fieldSources.maxOutputTokens).toBe('env');
  });

  it('PUT clears the cap with null and raises a small value to 1024', async () => {
    const dir = await seedDir();
    await writeAgentSettingsFile(dir, { maxOutputTokens: 2048 });
    const cleared = await writeAgentSettingsFile(dir, { maxOutputTokens: null });
    expect(cleared.maxOutputTokens).toBeUndefined();
    const raised = await writeAgentSettingsFile(dir, { maxOutputTokens: 100 });
    expect(raised.maxOutputTokens).toBe(1024);
  });
});

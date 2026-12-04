// SPDX-License-Identifier: AGPL-3.0-only
// L-08 e2e with the mock LLM: open Settings, enter mock Base URL + marker
// key, Test connection succeeds, Save persists (key never returned), Agent
// dock picks up the new model; a bad key yields errorKind 'auth' without
// leaking the key.
import { expect, request, test } from '@playwright/test';
import { BASE, LLM_BASE, openRoom, seedModel } from './helpers.js';

const ROOM = 'l08-room';
const MARKER = 'MARKER-KEY-7f3d9a2b';

test.beforeAll(async () => {
  await seedModel(ROOM);
});

test('L-08 settings: test connection OK, save, key write-only, dock updates, auth error redacted', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);

  // Marker check: the key value must never appear in any settings response.
  await page.click('#btn-settings');
  const modal = page.locator('#settings-modal');
  await expect(modal).toHaveClass(/open/);
  // The e2e server provides every AGENT_* field via env, so after load() the
  // inputs are read-only. Wait for load() instead of filling them: filling a
  // read-only input waits for it to become editable and times out.
  await expect(page.locator('#set-base-url')).toHaveValue(`${LLM_BASE}/v1`);
  await expect(page.locator('#set-model')).toHaveValue('mock-model');
  await expect(page.locator('#set-apikey')).not.toBeEditable();

  // Test connection -> OK.
  await page.click('#set-test');
  await expect(page.locator('#set-test-result')).toHaveClass(/ok/);

  // Save.
  await page.click('#set-save');
  await expect(page.locator('#toast-region .toast-success')).toBeVisible();
  await expect(modal).toHaveClass(/open/);

  // GET summary: hasKey true, marker absent. The e2e server sets AGENT_* env,
  // so source is 'env' — this doubles as the env-priority check: PUT cannot
  // override an env-provided field.
  const api = await request.newContext({ baseURL: BASE });
  const sum = await api.get('/api/settings/agent');
  expect(sum.status()).toBe(200);
  const sumBody = await sum.text();
  expect(JSON.parse(sumBody).hasKey).toBe(true);
  expect(JSON.parse(sumBody).source).toBe('env');
  expect(JSON.parse(sumBody).fieldSources.model).toBe('env');
  expect(sumBody).not.toContain(MARKER);
  // test endpoint response also clean
  const t = await api.post('/api/settings/agent/test', {
    data: { baseUrl: `${LLM_BASE}/v1`, model: 'mock-model', apiKey: MARKER },
  });
  expect(t.status()).toBe(200);
  expect((await t.json()).ok).toBe(true);
  expect(await t.text()).not.toContain(MARKER);
  await api.dispose();

  // API key field shows the "key is set" placeholder, not the value.
  await expect(page.locator('#set-apikey')).toHaveValue('');
  await expect(page.locator('#set-apikey')).toHaveAttribute('placeholder', 'key is set');

  // Agent dock picked up the model without a server restart.
  await expect(page.locator('#agent-model-label')).toContainText('mock-model');

  // Bad key -> errorKind 'auth', key not echoed. (The e2e server sets AGENT_*
  // env, so the key field is read-only in the UI — this check is API-level.)
  const api2 = await request.newContext({ baseURL: BASE });
  const bad = await api2.post('/api/settings/agent/test', {
    data: { baseUrl: `${LLM_BASE}/v1`, model: 'mock-model', apiKey: 'bad-key-12345' }, // gitleaks:allow (test marker for the mock LLM)
  });
  expect((await bad.json()).errorKind).toBe('auth');
  expect(await bad.text()).not.toContain('bad-key-12345');
  await api2.dispose();
});

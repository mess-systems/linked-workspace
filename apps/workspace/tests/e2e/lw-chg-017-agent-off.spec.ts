// SPDX-License-Identifier: AGPL-3.0-only
// [lw-chg-017-agent-docs-and-conformance/AC-3] with the agent off (no AGENT_*
// env, fresh DATA_DIR) the Agent button opens the not-configured state, which
// names the settings to provide and links to docs/agents.md. The shared e2e
// server always sets AGENT_*, so this spec runs its own instance on LW_E2E_OFF_PORT.
import { expect, test, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../../../..');
const PORT = Number(process.env.LW_E2E_OFF_PORT ?? '8199');
const BASE = `http://127.0.0.1:${PORT}`;
const ROOM = 'agent-off-room';

let server: ChildProcess | undefined;

async function waitReady(): Promise<void> {
  const deadline = Date.now() + 30_000;
  for (;;) {
    try {
      const res = await fetch(`${BASE}/ready`);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    if (Date.now() > deadline) throw new Error('agent-off server did not become ready');
    await new Promise((r) => setTimeout(r, 250));
  }
}

test.beforeAll(async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'lw-017-off-'));
  const archjsonDir = join(dataDir, 'archjson');
  mkdirSync(archjsonDir, { recursive: true });
  writeFileSync(
    join(archjsonDir, `${ROOM}.archjson`),
    JSON.stringify({
      $schema: 'https://mess.systems/schemas/linked-workspace/archjson/1.json',
      name: 'Agent off',
      elements: [{ id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' }],
      relations: [],
      views: [{ id: 'default', name: 'Default', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] }],
    }),
  );
  const env: Record<string, string | undefined> = {
    ...process.env,
    LD_LIBRARY_PATH: '/usr/lib:/lib',
    PORT: String(PORT),
    DATA_DIR: dataDir,
  };
  for (const k of ['AGENT_BASE_URL', 'AGENT_API_KEY', 'AGENT_MODEL', 'AGENT_MAX_OUTPUT_TOKENS', 'AGENT_USER_ID']) delete env[k];
  server = spawn('bun', [join(REPO_ROOT, 'apps/workspace/src/main.ts')], { env, stdio: 'ignore' });
  await waitReady();
});

test.afterAll(async () => {
  server?.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 300));
  server?.kill('SIGKILL');
});

test('[lw-chg-017-agent-docs-and-conformance/AC-3] Agent with llm off opens the not-configured state with settings names and a docs link', async ({ page }: { page: Page }) => {
  await page.goto(`${BASE}/#model/${ROOM}`);
  await page.waitForSelector('#diagram-pane:not(.hidden)', { timeout: 15_000 });
  await page.click('#btn-agent');
  const panel = page.locator('#agent-panel');
  await expect(panel).toHaveAttribute('data-agent-state', 'unconfigured', { timeout: 10_000 });
  const disabled = page.locator('[data-testid="agent-unconfigured"]');
  await expect(disabled).toBeVisible();
  const text = (await disabled.textContent()) ?? '';
  expect(text).toContain('AGENT_BASE_URL');
  expect(text).toContain('AGENT_API_KEY');
  expect(text).toContain('AGENT_MODEL');
  const link = page.locator('[data-testid="agent-docs-link"]');
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', /docs\/agents\.md$/);
});

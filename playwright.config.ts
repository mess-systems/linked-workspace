// SPDX-License-Identifier: AGPL-3.0-only
import { defineConfig } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// L-01: ports come from env so e2e never collides with a review server on 8095.
const PORT = process.env.LW_E2E_PORT ?? '8196';
const LLM_PORT = process.env.LW_E2E_LLM_PORT ?? '8197';
const BASE = `http://127.0.0.1:${PORT}`;

const dataDir = mkdtempSync(join(tmpdir(), 'lw-e2e-'));

export default defineConfig({
  testDir: 'apps/workspace/tests/e2e',
  timeout: 60_000,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: 'apps/workspace/tests/e2e/artifacts',
  use: {
    baseURL: BASE,
    viewport: { width: 1440, height: 900 },
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: [
    {
      // Mock OpenAI-compatible LLM (L-01).
      command: 'bun apps/workspace/tests/e2e/mock-llm.ts',
      url: `http://127.0.0.1:${LLM_PORT}/v1/models`,
      reuseExistingServer: false,
      timeout: 15_000,
      env: { ...process.env, LD_LIBRARY_PATH: '/usr/lib:/lib', LW_E2E_LLM_PORT: LLM_PORT },
    },
    {
      // The app under test, wired to the mock LLM.
      command: 'bun apps/workspace/src/main.ts',
      url: `${BASE}/ready`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        ...process.env,
        LD_LIBRARY_PATH: '/usr/lib:/lib',
        PORT,
        DATA_DIR: dataDir,
        AGENT_BASE_URL: `http://127.0.0.1:${LLM_PORT}/v1`,
        AGENT_API_KEY: 'test-key',
        AGENT_MODEL: 'mock-model',
      },
    },
  ],
});

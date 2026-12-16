// SPDX-License-Identifier: AGPL-3.0-only
import { defineConfig } from '@playwright/test';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// L-01: ports come from env so e2e never collides with a review server on 8095.
const PORT = process.env.LW_E2E_PORT ?? '8196';
const LLM_PORT = process.env.LW_E2E_LLM_PORT ?? '8197';
const BASE = `http://127.0.0.1:${PORT}`;
// lw-chg-019: the demo Worker runs locally via deploy/cloudflare/src/dev-server.ts.
export const DEMO_PORT = process.env.LW_E2E_DEMO_PORT ?? '8198';
// 8200, not 8199: lw-chg-017's agent-off spec runs its own instance on LW_E2E_OFF_PORT (8199).
export const DEMO_SITEVERIFY_PORT = process.env.LW_E2E_DEMO_SITEVERIFY_PORT ?? '8200';
export const DEMO_BASE = `http://127.0.0.1:${DEMO_PORT}`;

const dataDir = mkdtempSync(join(tmpdir(), 'lw-e2e-'));

// lw-chg-020: the fixture-vendor pack lives in test fixtures, not in public/.
// The server takes a single packs directory, so e2e combines the shipped packs
// with the fixture pack in a temp dir and points LW_ICON_PACKS_DIR at it. The
// demo Worker webServer below deliberately does not get this variable.
const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const e2ePacksDir = join(mkdtempSync(join(tmpdir(), 'lw-e2e-packs-')), 'packs');
cpSync(join(repoRoot, 'apps/workspace/public/icons/packs'), e2ePacksDir, { recursive: true });
cpSync(join(repoRoot, 'tools/fixtures/icon-packs/fixture-vendor'), join(e2ePacksDir, 'fixture-vendor'), { recursive: true });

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
        LW_ICON_PACKS_DIR: e2ePacksDir,
        AGENT_BASE_URL: `http://127.0.0.1:${LLM_PORT}/v1`,
        AGENT_API_KEY: 'test-key',
        AGENT_MODEL: 'mock-model',
      },
    },
    {
      // lw-chg-019: the demo Worker with the ProcessBackend (real workspace
      // server process per session, local Siteverify with the prefilled token).
      command: 'bun deploy/cloudflare/src/dev-server.ts',
      url: `${DEMO_BASE}/`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        ...process.env,
        LD_LIBRARY_PATH: '/usr/lib:/lib',
        LW_DEMO_PORT: DEMO_PORT,
        LW_DEMO_SITEVERIFY_PORT: DEMO_SITEVERIFY_PORT,
        DEMO_HOST: 'demo.example.com',
        MCP_BASE_URL: DEMO_BASE,
        // The spec starts one session per test; keep the guard rails far away.
        MAX_SESSIONS: '50',
        IDLE_MINUTES: '60',
        START_BURST_PER_MINUTE: '100',
        STARTS_PER_ADDRESS_PER_DAY: '1000',
        MONTHLY_CONTAINER_MINUTES: '100000',
      },
    },
  ],
});

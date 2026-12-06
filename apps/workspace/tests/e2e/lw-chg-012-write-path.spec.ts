// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Playwright e2e for lw-chg-012-one-write-path: AC-1 (import visible without
 * reload) and AC-8 (save, import, accept, reject work in the editor).
 */
import { expect, test } from '@playwright/test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BASE, ROOM, apiContext, openRoom, seedModel, SEED_PROJECT } from './helpers.js';

const CHANGE = 'lw-chg-012-one-write-path';
const ROOM_012 = 'lw-012-room';

const IMPORTED = {
  ...SEED_PROJECT,
  name: 'imported-ac1',
  elements: [
    { id: 'new-a', type: 'APPLICATION_COMPONENT', name: 'Imported Alpha' },
    { id: 'new-b', type: 'APPLICATION_COMPONENT', name: 'Imported Beta' },
  ],
  relations: [{ id: 'r-new', type: 'SERVING', source: 'new-a', target: 'new-b' }],
  views: [
    {
      id: 'default',
      name: 'Default View',
      viewNodes: [
        { elementId: 'new-a', x: 40, y: 40 },
        { elementId: 'new-b', x: 280, y: 40 },
      ],
      viewEdges: [{ relationId: 'r-new' }],
    },
  ],
};

test.beforeAll(async () => {
  await seedModel(ROOM_012);
  await seedModel(ROOM);
});

test(`[${CHANGE}/AC-1] import is visible in an open tab without a reload`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM_012);
  const beforeUrl = page.url();
  await page.waitForFunction(
    () => ((window as unknown as { __lw?: { collab: { ui: { spec: { nodes: unknown[] } } } } }).__lw?.collab.ui.spec.nodes.length ?? 0) >= 3,
  );

  const res = await page.request.post(`/api/models/${ROOM_012}/import`, {
    data: IMPORTED,
  });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { applied: string; revision: string };
  expect(body.applied).toBe('room');
  expect(body.revision).toMatch(/^sha256:[0-9a-f]{64}$/);

  await page.waitForFunction(
    () => {
      const nodes = (window as unknown as { __lw?: { collab: { ui: { spec: { nodes: { id: string }[] } } } } }).__lw
        ?.collab.ui.spec.nodes;
      return nodes?.some((n) => n.id === 'new-a') === true;
    },
    undefined,
    { timeout: 15_000 },
  );
  expect(page.url()).toBe(beforeUrl);
});

test(`[${CHANGE}/AC-8] save, import, accept and reject work in the editor with no extra setup`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);

  // Save from the top bar.
  await page.click('#btn-save');
  await expect(page.locator('#btn-save')).toBeVisible();

  // Import a file through the UI control.
  const dir = await mkdtemp(join(tmpdir(), 'lw-012-e2e-'));
  const filePath = join(dir, 'import.archjson');
  await writeFile(filePath, JSON.stringify(IMPORTED), 'utf8');
  try {
    await page.setInputFiles('#import-file', filePath);
    await page.waitForFunction(
      () => {
        const nodes = (window as unknown as { __lw?: { collab: { ui: { spec: { nodes: { id: string }[] } } } } }).__lw
          ?.collab.ui.spec.nodes;
        return nodes?.some((n) => n.id === 'new-a') === true;
      },
      undefined,
      { timeout: 15_000 },
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }

  // Restore a seed-like model, then propose and accept/reject through the UI.
  const ctx = await apiContext();
  await ctx.post(`/api/models/${ROOM}/save`, { data: { project: SEED_PROJECT } });
  await ctx.dispose();
  await page.reload();
  await openRoom(page, ROOM);

  const client = new Client(
    { name: 'e2e-012', version: '1.0.0' },
    { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never,
  );
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`)));
  try {
    const snap = await client.callTool({ name: 'canvas_snapshot', arguments: { modelId: ROOM } });
    const revision = (snap.structuredContent as { revision: string }).revision;
    const act = await client.callTool({
      name: 'canvas_act',
      arguments: {
        modelId: ROOM,
        baseRevision: revision,
        reason: 'ac8 proposal',
        source: { kind: 'agent' },
        operations: [{ op: 'update_element', ref: 'api', set: { name: 'API Gateway Renamed' } }],
      },
    });
    expect(act.isError).toBeFalsy();
    const proposalId = (act.structuredContent as { proposalId: string }).proposalId;

    await page.click('#btn-proposals');
    await expect(page.locator('#proposals-panel')).toHaveClass(/active/);
    await page.locator('.proposal-list-item').first().click();
    await page.getByTestId('proposal-reject').click();
    await expect(page.getByTestId('proposals-empty')).toBeVisible();

    const snap2 = await client.callTool({ name: 'canvas_snapshot', arguments: { modelId: ROOM } });
    const revision2 = (snap2.structuredContent as { revision: string }).revision;
    const act2 = await client.callTool({
      name: 'canvas_act',
      arguments: {
        modelId: ROOM,
        baseRevision: revision2,
        reason: 'ac8 accept',
        source: { kind: 'agent' },
        operations: [{ op: 'update_element', ref: 'db', set: { name: 'Catalog DB Accepted' } }],
      },
    });
    expect(act2.isError).toBeFalsy();
    await page.click('#btn-proposals');
    await page.locator('.proposal-list-item').first().click();
    await page.getByTestId('proposal-accept').click();
    await page.waitForFunction(
      () => {
        const nodes = (window as unknown as { __lw?: { collab: { ui: { spec: { nodes: { title?: string; id: string }[] } } } } })
          .__lw?.collab.ui.spec.nodes;
        return nodes?.some((n) => (n.title ?? '').includes('Accepted')) === true;
      },
      undefined,
      { timeout: 15_000 },
    );
  } finally {
    await client.close();
  }
});

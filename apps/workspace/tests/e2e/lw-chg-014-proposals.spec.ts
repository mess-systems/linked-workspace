// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Playwright e2e for lw-chg-014-new-model-and-import-proposals, panel per
 * LW-UI-024: AC-8 (import proposal shows "Import: whole model" with diff
 * counts at three viewports), AC-1 (model_create accept creates the model,
 * adds it to navigation and opens it), AC-6 (import accept updates an open
 * tab without reload). Proposals are created through the official MCP SDK
 * client against /mcp of the running e2e server.
 */
import { expect, test } from '@playwright/test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { BASE, ROOM, SEED_PROJECT, apiContext, openRoom, seedModel } from './helpers.js';
import { forEachViewport } from './viewports.js';

const CHANGE = 'lw-chg-014-new-model-and-import-proposals';

async function mcpClient(): Promise<Client> {
  const client = new Client(
    { name: 'e2e-lw-014-client', version: '1.0.0' },
    { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never,
  );
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`)));
  return client;
}

async function snapshotRevision(client: Client, room: string): Promise<string> {
  const res = await client.callTool({ name: 'canvas_snapshot', arguments: { modelId: room } });
  return (res.structuredContent as { revision: string }).revision;
}

/** The seed model plus one extra element placed in the default view. */
function importDoc(): unknown {
  return {
    ...SEED_PROJECT,
    elements: [...SEED_PROJECT.elements, { id: 'cache', type: 'SYSTEM_SOFTWARE', name: 'Cache' }],
    views: SEED_PROJECT.views.map((v) =>
      v.id === 'default' ? { ...v, viewNodes: [...v.viewNodes, { elementId: 'cache', x: 980, y: 300 }] } : v,
    ),
  };
}

/**
 * AC-8 document with a non-zero count in every bucket and unit: added,
 * changed and removed elements, relations and views (the renderer skips zero
 * rows, so every row below must be visible).
 */
function diffDoc(): unknown {
  return {
    name: 'e2e',
    elements: [
      { id: 'analyst', type: 'BUSINESS_ACTOR', name: 'Analyst' },
      { id: 'api', type: 'APPLICATION_COMPONENT', name: 'API Gateway v2' },
      { id: 'cache', type: 'SYSTEM_SOFTWARE', name: 'Cache' },
    ],
    relations: [
      { id: 'r2', type: 'ACCESS', source: 'api', target: 'cache', label: 'SQL v2' },
      { id: 'r3', type: 'SERVING', source: 'api', target: 'cache' },
    ],
    views: [
      {
        id: 'default',
        name: 'Default View',
        viewNodes: [
          { elementId: 'analyst', x: 200, y: 300 },
          { elementId: 'api', x: 460, y: 300 },
          { elementId: 'cache', x: 720, y: 300 },
        ],
        viewEdges: [{ relationId: 'r2' }, { relationId: 'r3' }],
      },
      { id: 'extra', name: 'Extra', viewNodes: [{ elementId: 'cache', x: 900, y: 300 }], viewEdges: [] },
    ],
  };
}

async function openProposalsPanel(page: import('@playwright/test').Page): Promise<void> {
  await page.click('#btn-proposals');
  await expect(page.locator('#right-dock')).toHaveClass(/open/);
  await expect(page.locator('#proposals-panel')).toHaveClass(/active/);
}

let room = ROOM;
test.beforeEach(async () => {
  room = `${ROOM}-${Math.random().toString(36).slice(2, 8)}`;
  await seedModel(room);
});

forEachViewport('[lw-chg-014-new-model-and-import-proposals/AC-8] import proposal shows "Import: whole model" with added/changed/removed counts for elements, relations and views', async ({ page }) => {
  const client = await mcpClient();
  try {
    const revision = await snapshotRevision(client, room);
    const res = await client.callTool({
      name: 'canvas_import',
      arguments: { modelId: room, baseRevision: revision, archjson: JSON.stringify(diffDoc()), reason: 'Landing zone import', source: { kind: 'import' } },
    });
    expect(res.isError).toBeFalsy();
  } finally {
    await client.close();
  }
  await openRoom(page, room);
  await expect(page.getByTestId('proposals-count')).toHaveText('1');
  await openProposalsPanel(page);
  const item = page.locator('.proposal-list-item').first();
  await expect(item.locator('.proposal-item-title')).toHaveText('Import: whole model');
  await expect(item.locator('.proposal-item-sub')).toContainText('import');
  await item.click();
  const detail = page.getByTestId('proposal-detail');
  await expect(detail).toBeVisible();
  await expect(page.getByTestId('proposal-summary')).toBeVisible();
  // Every bucket x unit row of LW-UI-024 is rendered with its count.
  const expected: [string, string][] = [
    ['added-elements', '1'],
    ['added-relations', '1'],
    ['added-views', '1'],
    ['changed-elements', '1'],
    ['changed-relations', '1'],
    ['changed-views', '1'],
    ['removed-elements', '1'],
    ['removed-relations', '1'],
    ['removed-views', '2'],
  ];
  for (const [suffix, count] of expected) {
    await expect(page.getByTestId(`proposal-summary-${suffix}`)).toContainText(count);
  }
  await expect(page.getByTestId('proposal-source-kind')).toContainText('import');
  await expect(page.getByTestId('proposal-hint')).toContainText('whole document');
  await expect(page.getByTestId('proposal-accept')).toBeEnabled();
  await expect(page.getByTestId('proposal-reject')).toBeEnabled();
});

test(`[${CHANGE}/AC-1] accepting a model_create proposal creates the model, lists it in navigation and opens it`, async ({ page }) => {
  const client = await mcpClient();
  let out: { proposalId: string; modelId: string };
  try {
    const res = await client.callTool({
      name: 'model_create',
      arguments: { name: 'E2E Shop', templateId: 'cloud-web-service', reason: 'Create a shop', source: { kind: 'agent' } },
    });
    expect(res.isError).toBeFalsy();
    out = res.structuredContent as { proposalId: string; modelId: string };
  } finally {
    await client.close();
  }
  expect(out!.modelId).toBe('cloud-web-service-e2e-shop');

  await openRoom(page, room);
  await openProposalsPanel(page);
  const item = page.locator('.proposal-list-item').first();
  await expect(item.locator('.proposal-item-title')).toHaveText('New model: E2E Shop');
  await expect(item.locator('.proposal-item-sub')).toContainText('new model');
  await item.click();
  await expect(page.getByTestId('proposal-summary-added-elements')).toBeVisible();
  await expect(page.getByTestId('proposal-hint')).toContainText('creates the model');
  await page.getByTestId('proposal-accept').click();

  // The panel opens the created model in the editor (LW-UI-024 footnote).
  await page.waitForFunction((id) => location.hash === `#model/${id}`, out!.modelId, { timeout: 15_000 });
  await page.waitForSelector('#diagram-pane:not(.hidden)', { timeout: 15_000 });

  const ctx = await apiContext();
  try {
    const list = await ctx.get('/api/models');
    const body = (await list.json()) as { models: { id: string }[] };
    expect(body.models.map((m) => m.id)).toContain(out!.modelId);
    // The created model passes the schema (the server only serves valid models).
    const model = await ctx.get(`/api/models/${out!.modelId}`);
    expect(model.ok()).toBe(true);
    const project = (await model.json()) as { name: string; elements: unknown[] };
    expect(project.name).toBe('E2E Shop');
    expect(project.elements.length).toBeGreaterThan(0);
  } finally {
    await ctx.dispose();
  }
});

test(`[${CHANGE}/AC-1] HTTP template instantiate by an agent principal returns a pending model_create proposal and creates no model`, async ({ request }) => {
  // No UI session cookie: in the no-auth e2e server this is an agent principal.
  const name = `Agent Shop ${Date.now().toString(36)}`;
  const res = await request.post('/api/templates/cloud-web-service/instantiate', {
    headers: { 'content-type': 'application/json' },
    data: { lang: 'en', name },
  });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { proposalId: string; modelId: string; kind: string; status: string };
  expect(body.kind).toBe('model_create');
  expect(body.status).toBe('pending');
  expect(body.modelId).toMatch(/^cloud-web-service-/);
  // The proposal path never creates the model directly.
  const get = await request.get(`/api/models/${encodeURIComponent(body.modelId)}`);
  expect(get.status()).toBe(404);
  // Decide the proposal so no pending model_create leaks into other specs'
  // review panels (they are listed workspace-wide).
  const api = await apiContext();
  try {
    const rej = await api.post(`/api/models/${encodeURIComponent(body.modelId)}/proposals/${body.proposalId}/reject`);
    expect(rej.ok(), `reject failed: ${rej.status()} ${await rej.text()}`).toBe(true);
  } finally {
    await api.dispose();
  }
});

test(`[${CHANGE}/AC-6] accepting an import proposal updates the open tab without a reload`, async ({ page }) => {
  await openRoom(page, room);
  const client = await mcpClient();
  let proposalId: string;
  try {
    const revision = await snapshotRevision(client, room);
    const res = await client.callTool({
      name: 'canvas_import',
      arguments: { modelId: room, baseRevision: revision, archjson: JSON.stringify(importDoc()), reason: 'add cache', source: { kind: 'import' } },
    });
    expect(res.isError).toBeFalsy();
    proposalId = (res.structuredContent as { proposalId: string }).proposalId;
  } finally {
    await client.close();
  }
  const ctx = await apiContext();
  try {
    const acc = await ctx.post(`/api/models/${room}/proposals/${proposalId!}/accept`);
    expect(acc.ok(), `accept failed: ${acc.status()} ${await acc.text()}`).toBe(true);
    const accBody = (await acc.json()) as { applied?: string };
    expect(accBody.applied).toBe('room');
  } finally {
    await ctx.dispose();
  }
  // The open tab renders the imported element without a reload.
  await page.waitForFunction(
    () => {
      const w = (window as unknown as { __lw?: { collab: { ui: { spec: { nodes: { id: string }[] } } } } }).__lw;
      return w?.collab.ui.spec.nodes.some((n) => n.id === 'cache') ?? false;
    },
    undefined,
    { timeout: 15_000 },
  );
});

// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Playwright e2e for partial accept (lw-chg-009-proposal-partial-accept,
 * LW-FR-REV-007, AC-1) in the LW-UI-022 proposal review panel: per-operation
 * checkboxes, an operation that refers to a tempId of an unselected operation
 * cannot be selected, and Accept selected applies only the chosen operations.
 * Proposals are created through the official MCP SDK client against /mcp of
 * the running review server before the page opens.
 */
import { expect, test } from '@playwright/test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { BASE, ROOM, openRoom, seedModel, apiContext } from './helpers.js';
import { forEachViewport } from './viewports.js';

const CHANGE = 'lw-chg-009-proposal-partial-accept';

async function mcpClient(): Promise<Client> {
  const client = new Client(
    { name: 'e2e-partial-client', version: '1.0.0' },
    { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never,
  );
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`)));
  return client;
}

async function createProposal(room: string, ops: unknown[], reason = 'Add cache for the catalog'): Promise<string> {
  const client = await mcpClient();
  try {
    const snap = await client.callTool({ name: 'canvas_snapshot', arguments: { modelId: room } });
    const revision = (snap.structuredContent as { revision: string }).revision;
    const res = await client.callTool({
      name: 'canvas_act',
      arguments: {
        modelId: room,
        baseRevision: revision,
        reason,
        source: { kind: 'agent' },
        operations: ops,
      },
    });
    expect(res.isError).toBeFalsy();
    return (res.structuredContent as { proposalId: string }).proposalId;
  } finally {
    await client.close();
  }
}

async function modelJson(room: string): Promise<{
  elements: { id: string; name: string; documentation?: string }[];
  relations: { id: string; source: string; target: string }[];
}> {
  const ctx = await apiContext();
  const res = await ctx.get(`/api/models/${room}`);
  expect(res.ok()).toBe(true);
  const body = await res.json();
  await ctx.dispose();
  return body;
}

async function openProposalsPanel(page: import('@playwright/test').Page): Promise<void> {
  await page.click('#btn-proposals');
  await expect(page.locator('#right-dock')).toHaveClass(/open/);
  await expect(page.locator('#proposals-panel')).toHaveClass(/active/);
}

// Ops 1 and 2 refer to the tempId of op 0, so they cannot be selected while op 0 is not.
const PARTIAL_OPS = [
  { op: 'add_element', tempId: 't1', type: 'SYSTEM_SOFTWARE', name: 'Cache' },
  { op: 'add_relation', tempId: 't2', type: 'SERVING', source: 't1', target: 'db' },
  { op: 'place', ref: 't1', x: 720, y: 460 },
];

// Each test gets its own room: proposals are files next to the model and would
// otherwise leak across tests through the shared e2e server.
let room = ROOM;
test.beforeEach(async () => {
  room = `${ROOM}-${Math.random().toString(36).slice(2, 8)}`;
  await seedModel(room);
});

forEachViewport(`[${CHANGE}/AC-1] accepting two of three operations applies only those two, state becomes partially-accepted`, async ({ page }) => {
  const proposalId = await createProposal(room, PARTIAL_OPS);
  const before = await modelJson(room);
  expect(before.elements.map((e) => e.name)).not.toContain('Cache');

  await openRoom(page, room);
  await openProposalsPanel(page);
  await page.locator('.proposal-list-item').first().click();

  // Every operation starts selected; with all selected there is no partial subset.
  const checks = [page.getByTestId('proposal-op-check-0'), page.getByTestId('proposal-op-check-1'), page.getByTestId('proposal-op-check-2')];
  for (const c of checks) await expect(c).toBeChecked();
  await expect(page.getByTestId('proposal-accept-selected')).toBeDisabled();

  // Unselecting op 0 cascades: ops 1 and 2 refer to its tempId, so they become
  // unselectable with the reason as tooltip and are dropped from the selection.
  await checks[0]!.uncheck();
  await expect(checks[1]!).toBeDisabled();
  await expect(checks[1]!).not.toBeChecked();
  await expect(checks[1]!).toHaveAttribute('title', 'Depends on an unselected operation');
  await expect(checks[2]!).toBeDisabled();
  await expect(checks[2]!).not.toBeChecked();
  await expect(page.getByTestId('proposal-accept-selected')).toBeDisabled(); // nothing selected

  // Re-select op 0 and select op 2 as well, so the reviewer accepts exactly
  // two of the three operations (0 and 2) and leaves the relation out.
  await checks[0]!.check();
  await expect(checks[1]!).toBeEnabled();
  await expect(checks[1]!).not.toBeChecked();
  await checks[2]!.check();
  await expect(page.getByTestId('proposal-accept-selected')).toBeEnabled();

  await page.getByTestId('proposal-accept-selected').click();
  await expect(page.getByTestId('proposals-empty')).toBeVisible();
  await expect(page.getByTestId('proposals-count')).toBeHidden();

  // Only the two selected operations appear in the saved file (and it parses).
  const after = await modelJson(room);
  expect(after.elements.map((e) => e.name)).toContain('Cache');
  expect(after.relations).toHaveLength(before.relations.length); // no Cache relation

  // The proposal state is partially-accepted, not accepted.
  const ctx = await apiContext();
  const list = await ctx.get(`/api/models/${room}/proposals`);
  expect(list.ok()).toBe(true);
  const { proposals } = await list.json();
  await ctx.dispose();
  expect(proposals.find((p: { id: string }) => p.id === proposalId).status).toBe('partially-accepted');

  // On the canvas too (the live room updates over the websocket).
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string; title: string }[] } } } } }).__lw;
          return w.collab.ui.spec.nodes.map((n) => n.title);
        }),
      { timeout: 10_000 },
    )
    .toContain('Cache');
});

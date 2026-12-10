// SPDX-License-Identifier: AGPL-3.0-only
// [lw-chg-024-opa-client-affordances] e2e: the server affordance snapshot
// drives per-action disabled state with a localized reason (AC-1), and the
// SSE channel refreshes the snapshot without reload after a model change
// (AC-2). Three viewports each.
import { expect, test } from '@playwright/test';
import { forEachViewport } from './viewports.js';
import { openRoom, seedModel } from './helpers.js';

const ROOM = 'lw-chg-024-room';
const CHANGE = 'lw-chg-024-opa-client-affordances';

test.beforeAll(async () => {
  await seedModel(ROOM);
});

const ALL_ALLOWED = {
  'btn-save': { allowed: true },
  'btn-add-node': { allowed: true },
  'btn-clear': { allowed: true },
  'btn-import': { allowed: true },
  'btn-agent': { allowed: true },
  'btn-view-new': { allowed: true },
  'btn-view-rename': { allowed: true },
  'btn-view-delete': { allowed: true },
  'btn-connect': { allowed: true },
  'btn-time-layer-new': { allowed: true },
  'btn-undo': { allowed: true },
  'btn-redo': { allowed: true },
  'project-badge': { allowed: true },
  'ctx:edit': { allowed: true },
  'ctx:duplicate': { allowed: true },
  'ctx:fit-frame': { allowed: true },
  'ctx:remove-group': { allowed: true },
  'ctx:collapse-frame': { allowed: true },
  'ctx:expand-frame': { allowed: true },
  'ctx:delete': { allowed: true },
};

function whoamiBody(affordances: Record<string, { allowed: boolean; reasonCode?: string }>) {
  return {
    principal: { type: 'human', id: 'e2e', role: 'editor', authenticated: true },
    session: {
      room: ROOM,
      canJoin: true,
      canWrite: true,
      mode: 'readwrite',
      writeAffordance: { allowed: true, layerKind: 'override' },
      affordances,
    },
  };
}

forEachViewport(`[${CHANGE}/AC-1] the session snapshot disables exactly the denied action with the localized reason`, async ({ page }) => {
  await page.route(`**/whoami/${ROOM}**`, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(whoamiBody({ ...ALL_ALLOWED, 'btn-save': { allowed: false, reasonCode: 'policy.write.baseAgentOnly' } })),
    }),
  );
  await openRoom(page, ROOM);
  const save = page.locator('#btn-save');
  await expect(save).toBeDisabled();
  await expect(save).toHaveAttribute('title', /the base model is writable by the diagram agent only/);
  await expect(page.locator('#btn-add-node')).toBeEnabled();
  // btn-undo stays disabled only because the undo stack is empty (local state).
  await expect(page.locator('#btn-view-new')).toBeEnabled();
});

forEachViewport(`[${CHANGE}/AC-2] a model change over SSE refreshes the affordance snapshot without reload`, async ({ page }) => {
  let saveSeen = false;
  // The save itself passes through; seeing it flips the next whoami snapshot.
  await page.route(`**/api/models/${ROOM}/save`, (route) => {
    saveSeen = true;
    return route.continue();
  });
  await page.route(`**/whoami/${ROOM}**`, (route) => {
    const denied = saveSeen; // before the model change: allowed; after: save denied
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        whoamiBody(denied ? { ...ALL_ALLOWED, 'btn-save': { allowed: false, reasonCode: 'policy.write.baseAgentOnly' } } : ALL_ALLOWED),
      ),
    });
  });
  await openRoom(page, ROOM);
  await expect(page.locator('#btn-save')).toBeEnabled();
  // A save publishes models.changed + affordances.changed on /api/events.
  await page.evaluate(() => {
    const lw = (window as unknown as { __lw: { collab: { requestPersistToDisk: () => void } } }).__lw;
    lw.collab.requestPersistToDisk();
  });
  // Without reload the save button flips to disabled with the localized reason.
  await expect(page.locator('#btn-save')).toBeDisabled({ timeout: 10_000 });
  await expect(page.locator('#btn-save')).toHaveAttribute('title', /the base model is writable by the diagram agent only/);
  await expect(page.locator('#btn-add-node')).toBeEnabled();
});

forEachViewport(`[${CHANGE}/AC-3] read-only session: every write action disabled with an accessible reason, as before`, async ({ page }) => {
  await page.goto(`/?readonly=1#model/${ROOM}`);
  await page.waitForSelector('#diagram-pane:not(.hidden)', { timeout: 15_000 });
  await page.waitForFunction(() => (window as unknown as { __lw?: unknown }).__lw !== undefined, undefined, { timeout: 15_000 });
  await expect(page.locator('#collab-readonly')).toBeVisible();
  await expect(page.locator('#btn-save')).toBeDisabled();
  await expect(page.locator('#btn-save')).toHaveAttribute('title', /Read-only: writing is not available/);
  await expect(page.locator('#btn-add-node')).toBeDisabled();
  await expect(page.locator('#btn-view-new')).toBeDisabled();
  await expect(page.locator('#btn-time-layer-new')).toBeDisabled();
});

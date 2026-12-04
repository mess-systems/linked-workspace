// SPDX-License-Identifier: AGPL-3.0-only
// A4: the Save/Saved state is shared through the room (Yjs meta), so a second
// client shows the unsaved dot as soon as the first client edits, and both
// return to Saved after a successful persist.
import { expect, test } from '@playwright/test';
import { nodeCenter, openRoom, seedModel } from './helpers.js';

const ROOM = 'a4-room';

test.beforeAll(async () => {
  await seedModel(ROOM);
});

test('A4 save state syncs across clients in one room', async ({ browser }) => {
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  await openRoom(pageA, ROOM);
  await openRoom(pageB, ROOM);

  // Both start Saved.
  await expect(pageA.locator('#save-label')).toHaveText('Saved');
  await expect(pageB.locator('#save-label')).toHaveText('Saved');
  await expect(pageA.locator('#save-dot')).toBeHidden();
  await expect(pageB.locator('#save-dot')).toBeHidden();

  // A drags a node -> unsaved. B must show the same state without reload.
  const pt = await nodeCenter(pageA, 'api');
  await pageA.mouse.move(pt.x, pt.y);
  await pageA.mouse.down();
  await pageA.mouse.move(pt.x + 40, pt.y + 30, { steps: 5 });
  await pageA.mouse.up();

  await expect(pageA.locator('#save-label')).toHaveText('Save');
  await expect(pageA.locator('#save-dot')).toBeVisible();
  await pageB.waitForFunction(
    () => document.getElementById('save-label')?.textContent === 'Save',
    undefined,
    { timeout: 10_000 },
  );
  await expect(pageB.locator('#save-dot')).toBeVisible();

  // A persists to disk; both clients return to Saved.
  await pageA.click('#btn-save');
  await pageA.waitForFunction(
    () => document.getElementById('save-label')?.textContent === 'Saved',
    undefined,
    { timeout: 10_000 },
  );
  await pageB.waitForFunction(
    () => document.getElementById('save-label')?.textContent === 'Saved',
    undefined,
    { timeout: 10_000 },
  );
  await expect(pageA.locator('#save-dot')).toBeHidden();
  await expect(pageB.locator('#save-dot')).toBeHidden();

  await ctxA.close();
  await ctxB.close();
});

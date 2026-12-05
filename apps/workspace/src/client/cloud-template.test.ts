// SPDX-License-Identifier: AGPL-3.0-only
// Item C-01: the cloud starter template loads and renders headlessly via
// `bun run render:fixture:cloud` (wired into `bun run verify` and CI).
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadArchProject } from '@linked-workspace/arch-core';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

describe('C-01 cloud template fixture', () => {
  it('en template has view "default" with 35 viewNodes and 50 viewEdges', async () => {
    const raw = await readFile(join(repoRoot, 'apps/workspace/templates/cloud-web-service/en.archjson'), 'utf8');
    const project = loadArchProject(raw);
    const view = project.views.find((v) => v.id === 'default');
    expect(view, 'view "default" exists').toBeDefined();
    expect(view!.viewNodes).toHaveLength(35);
    expect(view!.viewEdges).toHaveLength(50);
  });
});

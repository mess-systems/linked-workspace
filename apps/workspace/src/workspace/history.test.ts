// SPDX-License-Identifier: AGPL-3.0-only
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ArchProject } from '@linked-workspace/arch-core';
import { listHistory, rollbackTo } from './history.js';
import { readModel, writeModel } from './models.js';

function project(name: string, elementName: string): ArchProject {
  return {
    name,
    elements: [{ id: 'e1', type: 'APPLICATION_SERVICE', name: elementName }],
    relations: [],
    views: [{ id: 'default', name: 'Default', viewNodes: [{ elementId: 'e1', x: 0, y: 0 }], viewEdges: [] }],
  };
}

describe('save history (DAT-002)', () => {
  let dir: string;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it('records who/when/ids per save and rolls back to a schema-valid document', async () => {
    dir = mkdtempSync(join(tmpdir(), 'lw-history-'));
    await writeModel(dir, 'demo', project('first', 'Alpha'), 'alice');
    await writeModel(dir, 'demo', project('second', 'Beta'), 'bob');

    const history = await listHistory(dir, 'demo');
    expect(history).toHaveLength(2);
    expect(history[0]!.principal).toBe('alice');
    expect(history[1]!.principal).toBe('bob');
    expect(history[0]!.elementIds).toContain('e1');
    expect(Date.parse(history[0]!.time)).toBeGreaterThan(0);

    const restored = await rollbackTo(dir, 'demo', history[0]!.seq);
    expect(restored.elements[0]!.name).toBe('Alpha');
    const onDisk = await readModel(dir, 'demo');
    expect(onDisk!.elements[0]!.name).toBe('Alpha');
  });
});

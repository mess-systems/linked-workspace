// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Tests for incremental agent operations (fix for slow agent panel).
 * apply_operations lets the agent make incremental edits without
 * regenerating the full .archjson string for each change.
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArchProjectValue, stringifyArchProject } from '@linked-workspace/arch-core';
import {
  applyIncrementalOperations,
  createDiagramAgentTools,
  type DiagramAgentCapture,
} from './arch-tools.js';

describe('fix/agent-incremental-operations', () => {
  it('applyIncrementalOperations adds elements, relations, and syncs viewEdges', () => {
    const project = parseArchProjectValue({
      name: 'm',
      elements: [{ id: 'el-a', type: 'APPLICATION_COMPONENT', name: 'A' }],
      relations: [],
      views: [
        {
          id: 'default',
          name: 'Default',
          viewNodes: [{ elementId: 'el-a', x: 0, y: 0 }],
          viewEdges: [],
        },
      ],
    });

    const updated = applyIncrementalOperations(project, [
      { op: 'add_element', type: 'APPLICATION_COMPONENT', name: 'B', tempId: 'b' },
      { op: 'add_element', type: 'APPLICATION_COMPONENT', name: 'C', tempId: 'c' },
      { op: 'add_relation', type: 'SERVING', source: 'b', target: 'c' },
      { op: 'place', ref: 'b', x: 200, y: 0 },
      { op: 'place', ref: 'c', x: 400, y: 0 },
    ]);

    expect(updated.elements).toHaveLength(3);
    expect(updated.relations).toHaveLength(1);
    const view = updated.views.find((v) => v.id === 'default')!;
    expect(view.viewNodes).toHaveLength(3);
    // viewEdges synced for the new relation (both endpoints placed).
    expect(view.viewEdges).toHaveLength(1);
  });

  it('applyIncrementalOperations is idempotent for viewEdges', () => {
    const project = parseArchProjectValue({
      name: 'm',
      elements: [
        { id: 'el-a', type: 'APPLICATION_COMPONENT', name: 'A' },
        { id: 'el-b', type: 'APPLICATION_COMPONENT', name: 'B' },
      ],
      relations: [{ id: 'rel-1', type: 'SERVING', source: 'el-a', target: 'el-b' }],
      views: [
        {
          id: 'default',
          name: 'Default',
          viewNodes: [
            { elementId: 'el-a', x: 0, y: 0 },
            { elementId: 'el-b', x: 300, y: 0 },
          ],
          viewEdges: [{ relationId: 'rel-1' }],
        },
      ],
    });

    // Apply empty operations. viewEdges should not be duplicated.
    const updated = applyIncrementalOperations(project, []);
    const view = updated.views.find((v) => v.id === 'default')!;
    expect(view.viewEdges).toHaveLength(1);
  });

  it('applyIncrementalOperations does not add viewEdge when only one endpoint is placed', () => {
    const project = parseArchProjectValue({
      name: 'm',
      elements: [
        { id: 'el-a', type: 'APPLICATION_COMPONENT', name: 'A' },
        { id: 'el-b', type: 'APPLICATION_COMPONENT', name: 'B' },
      ],
      relations: [],
      views: [
        {
          id: 'default',
          name: 'Default',
          viewNodes: [{ elementId: 'el-a', x: 0, y: 0 }],
          viewEdges: [],
        },
      ],
    });

    const updated = applyIncrementalOperations(project, [
      { op: 'add_relation', type: 'SERVING', source: 'el-a', target: 'el-b' },
    ]);

    const view = updated.views.find((v) => v.id === 'default')!;
    // el-b is not placed, so no viewEdge.
    expect(view.viewEdges).toHaveLength(0);
  });

  it('applyIncrementalOperations supports update_element and remove', () => {
    const project = parseArchProjectValue({
      name: 'm',
      elements: [
        { id: 'el-a', type: 'APPLICATION_COMPONENT', name: 'A' },
        { id: 'el-b', type: 'APPLICATION_COMPONENT', name: 'B' },
      ],
      relations: [{ id: 'rel-1', type: 'SERVING', source: 'el-a', target: 'el-b' }],
      views: [
        {
          id: 'default',
          name: 'Default',
          viewNodes: [
            { elementId: 'el-a', x: 0, y: 0 },
            { elementId: 'el-b', x: 300, y: 0 },
          ],
          viewEdges: [{ relationId: 'rel-1' }],
        },
      ],
    });

    const updated = applyIncrementalOperations(project, [
      { op: 'update_element', ref: 'el-a', set: { name: 'A-updated' } },
      { op: 'remove', ref: 'el-b' },
    ]);

    expect(updated.elements).toHaveLength(1);
    expect(updated.elements[0]!.name).toBe('A-updated');
    // Removing el-b also removes its relation and viewEdge.
    expect(updated.relations).toHaveLength(0);
    const view = updated.views.find((v) => v.id === 'default')!;
    expect(view.viewNodes).toHaveLength(1);
    expect(view.viewEdges).toHaveLength(0);
  });

  it('apply_operations tool works with capture state initialized from room project', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-agent-'));
    try {
      const initialProject = parseArchProjectValue({
        name: 'm',
        elements: [{ id: 'el-a', type: 'APPLICATION_COMPONENT', name: 'A' }],
        relations: [],
        views: [
          {
            id: 'default',
            name: 'Default',
            viewNodes: [{ elementId: 'el-a', x: 0, y: 0 }],
            viewEdges: [],
          },
        ],
      });
      const capture: DiagramAgentCapture = {};
      const tools = createDiagramAgentTools(dir, capture, stringifyArchProject(initialProject));

      // Apply incremental operations. No full JSON regeneration needed.
      const result = await tools.apply_operations.execute({
        operations: [
          { op: 'add_element', type: 'APPLICATION_COMPONENT', name: 'B', tempId: 'b' },
          { op: 'add_element', type: 'APPLICATION_COMPONENT', name: 'C', tempId: 'c' },
          { op: 'add_relation', type: 'SERVING', source: 'b', target: 'c' },
          { op: 'place', ref: 'b', x: 200, y: 0 },
          { op: 'place', ref: 'c', x: 400, y: 0 },
        ],
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.elementCount).toBe(3);
        expect(result.relationCount).toBe(1);
        expect(result.appliedCount).toBe(5);
      }
      expect(capture.currentProjectJson).toBeDefined();

      // Write the current project without passing full JSON.
      const writeResult = await tools.write_current_project.execute({
        relativePath: 'out/result.archjson',
      });
      expect(writeResult.ok).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('apply_operations returns error when no current project is set', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-agent-'));
    try {
      const capture: DiagramAgentCapture = {};
      const tools = createDiagramAgentTools(dir, capture);

      const result = await tools.apply_operations.execute({
        operations: [{ op: 'add_element', type: 'APPLICATION_COMPONENT', name: 'B' }],
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain('No current project');
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('write_current_project returns error when no current project is set', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-agent-'));
    try {
      const capture: DiagramAgentCapture = {};
      const tools = createDiagramAgentTools(dir, capture);

      const result = await tools.write_current_project.execute({
        relativePath: 'out/result.archjson',
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain('No current project');
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('validate_archjson also sets currentProjectJson for subsequent incremental edits', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-agent-'));
    try {
      const capture: DiagramAgentCapture = {};
      const tools = createDiagramAgentTools(dir, capture);

      const project = parseArchProjectValue({
        name: 'm',
        elements: [{ id: 'el-a', type: 'APPLICATION_COMPONENT', name: 'A' }],
        relations: [],
        views: [
          {
            id: 'default',
            name: 'Default',
            viewNodes: [{ elementId: 'el-a', x: 0, y: 0 }],
            viewEdges: [],
          },
        ],
      });

      // Validate sets currentProjectJson.
      await tools.validate_archjson.execute({ json: stringifyArchProject(project) });
      expect(capture.currentProjectJson).toBeDefined();

      // Now apply_operations works without passing the full JSON again.
      const result = await tools.apply_operations.execute({
        operations: [{ op: 'add_element', type: 'APPLICATION_COMPONENT', name: 'B', tempId: 'b' }],
      });
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.elementCount).toBe(2);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  // -------------------------------------------------------------------------
  // fix/agent-active-view: activeViewId targets place + viewEdge sync
  // -------------------------------------------------------------------------

  it('applyIncrementalOperations targets the active view for place and viewEdge sync', () => {
    const project = parseArchProjectValue({
      name: 'm',
      elements: [{ id: 'el-a', type: 'APPLICATION_COMPONENT', name: 'A' }],
      relations: [],
      views: [
        {
          id: 'default',
          name: 'Default',
          viewNodes: [{ elementId: 'el-a', x: 0, y: 0 }],
          viewEdges: [],
        },
        {
          id: 'k8s',
          name: 'Kubernetes',
          viewNodes: [],
          viewEdges: [],
        },
      ],
    });

    // Without activeViewId: places on the default view.
    const updatedDefault = applyIncrementalOperations(project, [
      { op: 'add_element', type: 'APPLICATION_COMPONENT', name: 'B', tempId: 'b' },
      { op: 'place', ref: 'b', x: 200, y: 0 },
    ]);
    const defaultView = updatedDefault.views.find((v) => v.id === 'default')!;
    const k8sViewUntouched = updatedDefault.views.find((v) => v.id === 'k8s')!;
    expect(defaultView.viewNodes).toHaveLength(2);
    expect(k8sViewUntouched.viewNodes).toHaveLength(0);

    // With activeViewId='k8s': places on the k8s view, not default.
    const updatedK8s = applyIncrementalOperations(
      project,
      [
        { op: 'add_element', type: 'APPLICATION_COMPONENT', name: 'B', tempId: 'b' },
        { op: 'add_element', type: 'APPLICATION_COMPONENT', name: 'C', tempId: 'c' },
        { op: 'add_relation', type: 'SERVING', source: 'b', target: 'c' },
        { op: 'place', ref: 'b', x: 200, y: 0 },
        { op: 'place', ref: 'c', x: 400, y: 0 },
      ],
      'k8s',
    );
    const k8sView = updatedK8s.views.find((v) => v.id === 'k8s')!;
    const defaultViewUntouched = updatedK8s.views.find((v) => v.id === 'default')!;
    // Nodes placed on k8s, not default.
    expect(k8sView.viewNodes).toHaveLength(2);
    expect(defaultViewUntouched.viewNodes).toHaveLength(1); // only el-a from seed
    // viewEdges synced on k8s.
    expect(k8sView.viewEdges).toHaveLength(1);
    expect(defaultViewUntouched.viewEdges).toHaveLength(0);
  });

  it('apply_operations tool passes activeViewId through to applyIncrementalOperations', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-agent-'));
    try {
      const initialProject = parseArchProjectValue({
        name: 'm',
        elements: [{ id: 'el-a', type: 'APPLICATION_COMPONENT', name: 'A' }],
        relations: [],
        views: [
          {
            id: 'default',
            name: 'Default',
            viewNodes: [{ elementId: 'el-a', x: 0, y: 0 }],
            viewEdges: [],
          },
          {
            id: 'k8s',
            name: 'Kubernetes',
            viewNodes: [],
            viewEdges: [],
          },
        ],
      });
      const capture: DiagramAgentCapture = {};
      const tools = createDiagramAgentTools(dir, capture, stringifyArchProject(initialProject), 'k8s');

      const result = await tools.apply_operations.execute({
        operations: [
          { op: 'add_element', type: 'APPLICATION_COMPONENT', name: 'Pod', tempId: 'pod' },
          { op: 'place', ref: 'pod', x: 100, y: 100 },
        ],
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.activeViewId).toBe('k8s');
      }

      // Verify the saved project has the node on the k8s view.
      const saved = parseArchProjectValue(JSON.parse(capture.currentProjectJson!));
      const k8sView = saved.views.find((v) => v.id === 'k8s')!;
      const defaultView = saved.views.find((v) => v.id === 'default')!;
      expect(k8sView.viewNodes).toHaveLength(1);
      expect(k8sView.viewNodes[0]!.elementId).toBe('el-pod');
      expect(defaultView.viewNodes).toHaveLength(1); // only el-a
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

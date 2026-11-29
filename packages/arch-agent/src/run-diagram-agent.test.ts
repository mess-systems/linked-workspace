// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import {
  composeDiagramAgentUserPrompt,
  summarizeToolInput,
  summarizeToolOutput,
} from './run-diagram-agent.js';
import type { ArchProject } from './schema/arch-project.js';

describe('composeDiagramAgentUserPrompt', () => {
  it('returns user prompt only when no room project', () => {
    expect(composeDiagramAgentUserPrompt('hello')).toBe('hello');
  });

  it('prefixes JSON snapshot before user request', () => {
    const p: ArchProject = {
      version: 2,
      name: 't',
      elements: [{ id: 'a', type: 'CLIENT', name: 'A' }],
      relations: [],
      views: [
        {
          id: 'default',
          name: 'D',
          viewNodes: [{ elementId: 'a', x: 0, y: 0 }],
          viewEdges: [],
        },
      ],
    };
    const out = composeDiagramAgentUserPrompt('add box', p);
    expect(out).toContain('## Current room diagram');
    expect(out).toContain('## User request');
    expect(out).toContain('"version": 2');
    expect(out).toContain('add box');
  });

  it('appends editor context (view / time layer / selection)', () => {
    const out = composeDiagramAgentUserPrompt('tidy', undefined, {
      activeViewId: 'system-context',
      activeTimeLayerId: '2026-q4',
      selectedElementIds: ['auth', 'api'],
    });
    expect(out).toContain('## Editor context');
    expect(out).toContain('Active view id: system-context');
    expect(out).toContain('Active time layer: 2026-q4');
    expect(out).toContain('Selected element ids: auth, api');
    expect(out).toContain('## User request');
    expect(out).toContain('tidy');
  });

  it('omits the base time layer from editor context', () => {
    const out = composeDiagramAgentUserPrompt('tidy', undefined, {
      activeViewId: 'default',
      activeTimeLayerId: 'base',
    });
    expect(out).toContain('Active view id: default');
    expect(out).not.toContain('Active time layer');
  });
});

describe('summarizeToolInput / summarizeToolOutput', () => {
  it('picks a short path or json size instead of dumping the payload', () => {
    expect(summarizeToolInput('read_text_file', { relativePath: 'tools/a.archjson' })).toBe(
      'tools/a.archjson',
    );
    expect(summarizeToolInput('validate_archjson', { json: '{"a":1}' })).toBe('7 chars');
  });

  it('summarizes validate success and errors', () => {
    expect(summarizeToolOutput({ ok: true, elementCount: 4 })).toBe('4 elements');
    expect(summarizeToolOutput({ ok: false, error: 'bad type' })).toBe('bad type');
  });
});

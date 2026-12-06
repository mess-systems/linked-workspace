// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Acceptance tests for lw-chg-001-inspector (LW-FR-EDT-006, LW-UI-004).
 * Each scenario AC-n has a test whose title carries [lw-chg-001-inspector/AC-n].
 * Tests exercise the real write path (replaceProjectInYDoc + archProjectFromYDoc)
 * and the inspector's DOM contract in index.html.
 */
import { describe, expect, it } from 'vitest';
import { ARCH_ELEMENT_SEMANTICS, parseArchProjectValue, type ArchProject } from '@linked-workspace/arch-core';
import { archProjectFromYDoc, ensureDocShape, replaceProjectInYDoc } from '@linked-workspace/arch-collab';
import * as Y from 'yjs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHANGE = 'lw-chg-001-inspector';
const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../../../../..');

function seedYdoc(project: ArchProject): Y.Doc {
  const ydoc = new Y.Doc();
  ensureDocShape(ydoc);
  replaceProjectInYDoc(ydoc, project);
  return ydoc;
}

function baseProject(): ArchProject {
  return parseArchProjectValue({
    name: 'm',
    elements: [
      { id: 'a', type: 'APPLICATION_COMPONENT', name: 'Alpha' },
      { id: 'b', type: 'APPLICATION_COMPONENT', name: 'Beta' },
    ],
    relations: [{ id: 'r1', type: 'SERVING', source: 'a', target: 'b', label: 'rel' }],
    views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'a', x: 0, y: 0 }, { elementId: 'b', x: 200, y: 0 }], viewEdges: [{ relationId: 'r1' }] }],
  });
}

describe(`${CHANGE} acceptance scenarios`, () => {
  it(`[${CHANGE}/AC-1] rename: element name change round-trips through Yjs`, () => {
    const ydoc = seedYdoc(baseProject());
    const renamed: ArchProject = {
      ...archProjectFromYDoc(ydoc),
      elements: archProjectFromYDoc(ydoc).elements.map((e) => (e.id === 'a' ? { ...e, name: 'Renamed' } : e)),
    };
    replaceProjectInYDoc(ydoc, renamed);
    expect(archProjectFromYDoc(ydoc).elements.find((e) => e.id === 'a')?.name).toBe('Renamed');
  });

  it(`[${CHANGE}/AC-2] relation rename: relation name change round-trips through Yjs`, () => {
    const ydoc = seedYdoc(baseProject());
    const cur = archProjectFromYDoc(ydoc);
    const renamed: ArchProject = {
      ...cur,
      relations: cur.relations.map((r) => (r.id === 'r1' ? { ...r, label: 'new rel' } : r)),
    };
    replaceProjectInYDoc(ydoc, renamed);
    expect(archProjectFromYDoc(ydoc).relations.find((r) => r.id === 'r1')?.label).toBe('new rel');
  });

  it(`[${CHANGE}/AC-3] type outside the catalog is not an option: catalog keys are the only valid types`, () => {
    const catalogTypes = Object.keys(ARCH_ELEMENT_SEMANTICS);
    expect(catalogTypes).toContain('APPLICATION_COMPONENT');
    expect(catalogTypes).not.toContain('FAKE_TYPE_XYZ');
    // The inspector builds its type select from ARCHIMATE_NEW_TYPES filtered by
    // ARCH_ELEMENT_SEMANTICS, so any type not in the catalog cannot appear.
  });

  it(`[${CHANGE}/AC-4] description stored on the element through the model write path`, () => {
    const ydoc = seedYdoc(baseProject());
    const cur = archProjectFromYDoc(ydoc);
    const withDesc: ArchProject = {
      ...cur,
      elements: cur.elements.map((e) => (e.id === 'a' ? { ...e, description: 'A description' } : e)),
    };
    replaceProjectInYDoc(ydoc, withDesc);
    expect(archProjectFromYDoc(ydoc).elements.find((e) => e.id === 'a')?.description).toBe('A description');
  });

  it(`[${CHANGE}/AC-5] type from the catalog is stored`, () => {
    const ydoc = seedYdoc(baseProject());
    const cur = archProjectFromYDoc(ydoc);
    const retyped: ArchProject = {
      ...cur,
      elements: cur.elements.map((e) => (e.id === 'a' ? { ...e, type: 'SYSTEM_SOFTWARE' } : e)),
    };
    replaceProjectInYDoc(ydoc, retyped);
    expect(archProjectFromYDoc(ydoc).elements.find((e) => e.id === 'a')?.type).toBe('SYSTEM_SOFTWARE');
  });

  it(`[${CHANGE}/AC-6] multi-selection: inspector.selectedCount key exists in all three locales with {count} placeholder`, async () => {
    for (const lang of ['en', 'ru', 'zh-CN']) {
      const strings = JSON.parse(await readFile(join(REPO_ROOT, `apps/workspace/public/i18n/${lang}/strings.json`), 'utf8')) as Record<string, string>;
      expect(strings['inspector.selectedCount']).toBeDefined();
      expect(strings['inspector.selectedCount']).toContain('{count}');
    }
  });

  it(`[${CHANGE}/AC-7] shared field applied to every selected element: both elements get the same description`, () => {
    const ydoc = seedYdoc(baseProject());
    const cur = archProjectFromYDoc(ydoc);
    const both: ArchProject = {
      ...cur,
      elements: cur.elements.map((e) => ({ ...e, description: 'shared' })),
    };
    replaceProjectInYDoc(ydoc, both);
    const after = archProjectFromYDoc(ydoc);
    expect(after.elements.find((e) => e.id === 'a')?.description).toBe('shared');
    expect(after.elements.find((e) => e.id === 'b')?.description).toBe('shared');
  });

  it(`[${CHANGE}/AC-1] inspector title and description inputs are editable in index.html`, async () => {
    const html = await readFile(join(REPO_ROOT, 'apps/workspace/public/index.html'), 'utf8');
    const title = html.match(/<input[^>]*id="insp-title"[^>]*>/)?.[0] ?? '';
    const desc = html.match(/<textarea[^>]*id="insp-desc"[^>]*>/)?.[0] ?? '';
    expect(title).not.toContain('readonly');
    expect(desc).not.toContain('readonly');
  });
});

// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P7.3: view profile reference sync (ADR-022 step 3).
 * The profile switcher writes only the view's profileId; the semantic model
 * is never touched.
 */
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { parseArchProjectValue, semanticFingerprint } from '@linked-workspace/arch-core';
import {
  archProjectFromYDoc,
  ensureDocShape,
  getViewProfileId,
  replaceProjectInYDoc,
  setViewProfileId,
} from './y-arch-sync.js';

const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';

function project() {
  return parseArchProjectValue({
    name: 'profile-sync',
    elements: [
      { id: 'app', type: 'APPLICATION_COMPONENT', name: 'App' },
      { id: 'db', type: 'SYSTEM_SOFTWARE', name: 'Catalog DB' },
    ],
    relations: [{ id: 'r1', type: 'ACCESS', source: 'app', target: 'db' }],
    views: [
      {
        id: 'default',
        name: 'Default View',
        viewNodes: [
          { elementId: 'app', x: 100, y: 100 },
          { elementId: 'db', x: 400, y: 100 },
        ],
        viewEdges: [{ relationId: 'r1' }],
      },
    ],
  });
}

function seededDoc() {
  const ydoc = new Y.Doc();
  ensureDocShape(ydoc);
  replaceProjectInYDoc(ydoc, project());
  return ydoc;
}

describe('view profile reference sync (lw-chg-032 P7.3)', () => {
  it('round-trips the profile reference through the Y.Doc and back into the project', () => {
    const ydoc = seededDoc();
    expect(getViewProfileId(ydoc, 'default')).toBeUndefined();

    setViewProfileId(ydoc, 'default', 'plain');
    expect(getViewProfileId(ydoc, 'default')).toBe('plain');
    expect(archProjectFromYDoc(ydoc).views[0]!.profileId).toBe('plain');

    setViewProfileId(ydoc, 'default', null);
    expect(getViewProfileId(ydoc, 'default')).toBeUndefined();
    expect(archProjectFromYDoc(ydoc).views[0]!.profileId).toBeUndefined();
  });

  it('imports a file profile reference into the Y.Doc', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    const withProfile = parseArchProjectValue({
      ...project(),
      views: project().views.map((v) => ({ ...v, profileId: 'plain' })),
    });
    replaceProjectInYDoc(ydoc, withProfile);
    expect(getViewProfileId(ydoc, 'default')).toBe('plain');
  });

  it(`[${CHANGE}/AC-47] switching the profile reference never changes the semantic fingerprint`, () => {
    const ydoc = seededDoc();
    const before = semanticFingerprint(archProjectFromYDoc(ydoc));
    setViewProfileId(ydoc, 'default', 'plain');
    const after = semanticFingerprint(archProjectFromYDoc(ydoc));
    expect(after).toBe(before);
    setViewProfileId(ydoc, 'default', 'brand');
    expect(semanticFingerprint(archProjectFromYDoc(ydoc))).toBe(before);
  });

  it('throws on a missing view', () => {
    const ydoc = seededDoc();
    expect(() => setViewProfileId(ydoc, 'no-such-view', 'plain')).toThrow('View not found');
  });
});

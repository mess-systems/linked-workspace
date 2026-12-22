// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P7.2 (ADR-022 step 2): presentation profile schema, built-in
 * profiles and the resolver cascade. Covers AC-47 (profile switch preserves
 * semantics) and the cascade order of design.md G.1.
 */
import { describe, expect, it } from 'vitest';
import { parseArchProjectValue, stringifyArchProject, type ArchProject } from '../arch-project.js';
import { semanticFingerprint } from '../schema/semantic-fingerprint.js';
import {
  BUILT_IN_PROFILES,
  DEFAULT_PROFILE_ID,
  LIGHT_CANVAS_THEME,
  profileEdgeRule,
  resolveCanvasTheme,
  resolveNodeStyle,
  resolveProfile,
  type PresentationProfile,
} from './profiles.js';

const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';

function fixtureProject(): ArchProject {
  return parseArchProjectValue({
    name: 'profile-fixture',
    elements: [
      { id: 'app', type: 'APPLICATION_COMPONENT', name: 'App' },
      { id: 'db', type: 'SYSTEM_SOFTWARE', name: 'Catalog DB' },
    ],
    relations: [{ id: 'r1', type: 'ACCESS', source: 'app', target: 'db', label: 'SQL' }],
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

describe('presentation profile (lw-chg-032 P7.2)', () => {
  it(`[${CHANGE}/AC-47] switching the view profile preserves semantics and changes only the profile reference`, () => {
    const project = fixtureProject();
    const brand = parseArchProjectValue({
      ...project,
      views: project.views.map((v) => ({ ...v, profileId: 'brand' })),
    });
    const plain = parseArchProjectValue({
      ...project,
      views: project.views.map((v) => ({ ...v, profileId: 'plain' })),
    });

    // Every element keeps its type, name, id and relations: the L0 fingerprint is byte-equal.
    expect(semanticFingerprint(plain)).toBe(semanticFingerprint(brand));
    expect(semanticFingerprint(plain)).toBe(semanticFingerprint(project));

    // The saved model differs only in the profile reference.
    const brandLines = stringifyArchProject(brand).split('\n');
    const plainLines = stringifyArchProject(plain).split('\n');
    expect(plainLines.length).toBe(brandLines.length);
    const diffs = brandLines
      .map((line, i) => (line === plainLines[i] ? null : { brand: line, plain: plainLines[i] }))
      .filter((d): d is { brand: string; plain: string } => d !== null);
    expect(diffs).toHaveLength(1);
    expect(diffs[0]!.brand).toContain('"profileId": "brand"');
    expect(diffs[0]!.plain).toContain('"profileId": "plain"');
  });

  it('resolves the built-in default profile when the view references none or an unknown id', () => {
    expect(resolveProfile(undefined, undefined).id).toBe(DEFAULT_PROFILE_ID);
    expect(resolveProfile(undefined, 'no-such-profile').id).toBe(DEFAULT_PROFILE_ID);
    expect(resolveProfile(undefined, 'plain').id).toBe('plain');
  });

  it('prefers a file profile over a built-in with the same id', () => {
    const custom: PresentationProfile = { id: 'brand', name: 'Custom brand', nodes: { default: { stroke: '#000000' } } };
    expect(resolveProfile([custom], 'brand').name).toBe('Custom brand');
    expect(BUILT_IN_PROFILES.map((p) => p.id)).toEqual(['brand', 'plain']);
  });

  it('applies the cascade: viewNode > view > project > aspect > profile type > aspect > default > built-in', () => {
    const profile: PresentationProfile = {
      id: 'p',
      name: 'P',
      nodes: {
        types: { APPLICATION_COMPONENT: { fill: '#111111' } },
        aspects: { application: { fill: '#222222', stroke: '#333333' } },
        default: { fill: '#444444', stroke: '#555555', kind: 'cylinder' },
      },
    };
    const base = {
      elementType: 'APPLICATION_COMPONENT',
      aspect: 'application' as const,
      profile,
    };

    // Profile type rule beats aspect rule beats default rule (per field).
    expect(resolveNodeStyle(base)).toMatchObject({ fill: '#111111', stroke: '#333333', kind: 'cylinder' });

    // Project aspect layer beats the profile rule.
    expect(resolveNodeStyle({ ...base, aspectDefaults: { fill: '#666666' } })).toMatchObject({ fill: '#666666' });

    // Project defaults beat the aspect layer.
    expect(
      resolveNodeStyle({ ...base, projectDefaults: { fill: '#777777' }, aspectDefaults: { fill: '#666666' } }),
    ).toMatchObject({ fill: '#777777' });

    // View defaults beat project defaults.
    expect(
      resolveNodeStyle({
        ...base,
        viewDefaults: { fill: '#888888' },
        projectDefaults: { fill: '#777777' },
      }),
    ).toMatchObject({ fill: '#888888' });

    // The per-viewNode override beats everything.
    expect(
      resolveNodeStyle({
        ...base,
        viewNode: { fill: '#999999' },
        viewDefaults: { fill: '#888888' },
      }),
    ).toMatchObject({ fill: '#999999' });
  });

  it('falls back to the built-in aspect defaults when no layer sets a field', () => {
    const style = resolveNodeStyle({
      elementType: 'SYSTEM_SOFTWARE',
      aspect: 'technology',
      profile: resolveProfile(undefined, undefined),
    });
    expect(style.kind).toBe('rect');
    expect(style.stroke).toBe('#2E7D5B');
    expect(style.fill).toBe('#FFFFFF');
    expect(style.icon).toBeNull();
  });

  it('treats an explicit null icon override as "no icon" at every layer', () => {
    const profile: PresentationProfile = {
      id: 'p',
      name: 'P',
      nodes: { types: { APPLICATION_COMPONENT: { icon: 'cloud' } } },
    };
    const base = { elementType: 'APPLICATION_COMPONENT', aspect: 'application' as const, profile };
    expect(resolveNodeStyle(base).icon).toBe('cloud');
    expect(resolveNodeStyle({ ...base, viewNode: { icon: null } }).icon).toBeNull();
    expect(resolveNodeStyle({ ...base, aspectDefaults: { icon: null } }).icon).toBeNull();
  });

  it('resolves the plain built-in profile to a monochrome look without icons', () => {
    const plain = resolveProfile(undefined, 'plain');
    const style = resolveNodeStyle({
      elementType: 'BUSINESS_ACTOR',
      aspect: 'business',
      profile: plain,
    });
    expect(style).toMatchObject({ kind: 'rect', fill: '#FFFFFF', stroke: '#424A53', icon: null });
  });

  it(`[${CHANGE}/AC-49] theme and edge-style changes write nothing semantic`, () => {
    const base = fixtureProject();
    // A file profile that changes theme tokens and edge flow styles only.
    const restyled = parseArchProjectValue({
      ...base,
      presentationProfiles: [
        {
          id: 'night',
          name: 'Night',
          theme: {
            bgCanvas: '#111418',
            flow: { read: { color: '#FF7A5C', dash: [4, 4], width: 2 } },
          },
          edges: {
            flows: { read: { color: '#123456' } },
            default: { width: 2.5 },
          },
        },
      ],
      views: base.views.map((v) => ({ ...v, profileId: 'night' })),
    });

    // No element or relation is written: the L0 fingerprint is byte-equal.
    expect(semanticFingerprint(restyled)).toBe(semanticFingerprint(base));
    expect(restyled.elements).toEqual(base.elements);
    expect(restyled.relations).toEqual(base.relations);

    // The presentation really changed: the profile carries the tokens and the
    // resolver applies them over the built-in light defaults.
    const profile = resolveProfile(restyled.presentationProfiles, 'night');
    const theme = resolveCanvasTheme(profile);
    expect(theme.bgCanvas).toBe('#111418');
    expect(theme.flow.read).toEqual({ color: '#FF7A5C', dash: [4, 4], width: 2 });
    // Untouched tokens fall back to the built-in light defaults.
    expect(theme.bgSurface).toBe(LIGHT_CANVAS_THEME.bgSurface);
    expect(theme.layer.application).toEqual(LIGHT_CANVAS_THEME.layer.application);
    // Edge style rules resolve keyed by flow (P7.5).
    expect(profileEdgeRule(profile, undefined, 'read').color).toBe('#123456');
    expect(profileEdgeRule(profile, undefined, 'read').width).toBe(2.5);
  });

  it('resolves theme tokens with precedence: light defaults <- profile theme <- caller theme', () => {
    const profile: PresentationProfile = {
      id: 'p',
      name: 'P',
      theme: {
        bgCanvas: '#000000',
        layer: { application: { stroke: '#111111' } },
      },
    };
    const fromProfile = resolveCanvasTheme(profile);
    expect(fromProfile.bgCanvas).toBe('#000000');
    expect(fromProfile.layer.application.stroke).toBe('#111111');
    // Untouched tokens keep the built-in light defaults.
    expect(fromProfile.layer.application.fill).toBe(LIGHT_CANVAS_THEME.layer.application.fill);
    expect(fromProfile.flow.read).toEqual(LIGHT_CANVAS_THEME.flow.read);

    // A caller-supplied full theme wins per field over the profile tokens.
    const callerTheme = { ...LIGHT_CANVAS_THEME, bgCanvas: '#222222' };
    const withCaller = resolveCanvasTheme(profile, callerTheme);
    expect(withCaller.bgCanvas).toBe('#222222');
    expect(withCaller.layer.application.stroke).toBe(LIGHT_CANVAS_THEME.layer.application.stroke);

    // No profile and no caller: the built-in light defaults.
    expect(resolveCanvasTheme()).toEqual(LIGHT_CANVAS_THEME);
    // The built-in brand profile reproduces the light default look exactly.
    expect(resolveCanvasTheme(resolveProfile(undefined, 'brand'))).toEqual(LIGHT_CANVAS_THEME);
  });
});

describe('presentation profile edge router selector (lw-chg-032 P8.6)', () => {
  it(`[${CHANGE}/AC-52] the profile schema carries the edge router selector through the file round-trip`, () => {
    const project = parseArchProjectValue({
      ...fixtureProject(),
      presentationProfiles: [
        { id: 'routed', name: 'Routed', edges: { router: 'grid' } },
        { id: 'custom-router', name: 'Custom', edges: { router: 'my-router' } },
      ],
      views: fixtureProject().views.map((v) => ({ ...v, profileId: 'custom-router' })),
    });
    // The selector resolves through the profile reference.
    expect(resolveProfile(project.presentationProfiles, 'custom-router').edges?.router).toBe('my-router');
    expect(resolveProfile(project.presentationProfiles, 'routed').edges?.router).toBe('grid');
    // Profiles without the selector keep it absent (the renderer default applies).
    expect(resolveProfile(project.presentationProfiles, 'brand').edges?.router).toBeUndefined();
    // The selector survives the .archjson round-trip (it is presentation, L2).
    const reparsed = parseArchProjectValue(JSON.parse(stringifyArchProject(project)));
    expect(reparsed.presentationProfiles?.[1]?.edges?.router).toBe('my-router');
    // And it never touches the semantic fingerprint.
    expect(semanticFingerprint(reparsed)).toBe(semanticFingerprint(fixtureProject()));
  });
});

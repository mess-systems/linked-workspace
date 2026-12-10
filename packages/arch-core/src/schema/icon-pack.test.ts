// SPDX-License-Identifier: AGPL-3.0-only
// lw-chg-020-canvas-type-icons: pack manifest schema (AC-1, AC-5) and
// provider+kind/type resolution (AC-2). Tests carry
// [lw-chg-020-canvas-type-icons/AC-n] in the title.
import { describe, expect, it } from 'vitest';
import { iconPackManifestSchema, resolvePackIcon, type LoadedIconPack } from './icon-pack.js';

const CHANGE = 'lw-chg-020-canvas-type-icons';

const VALID = {
  id: 'fixture-vendor',
  name: 'Fixture Vendor Icons',
  license: 'CC0-1.0',
  source: 'https://example.com/fixture-vendor-icons',
  entries: [{ provider: 'fixturecloud', kind: 'compute', asset: 'compute.svg' }],
};

function pack(manifest: unknown, assets: Record<string, string> = { 'compute.svg': '<svg/>' }): LoadedIconPack {
  return { manifest: manifest as LoadedIconPack['manifest'], assets };
}

describe(`${CHANGE} icon-pack schema`, () => {
  it(`[${CHANGE}/AC-1] a valid manifest parses`, () => {
    expect(iconPackManifestSchema.safeParse(VALID).success).toBe(true);
  });

  it(`[${CHANGE}/AC-5] missing license or source URL is rejected`, () => {
    const { license: _l, ...noLicense } = VALID;
    expect(iconPackManifestSchema.safeParse(noLicense).success).toBe(false);
    const { source: _s, ...noSource } = VALID;
    expect(iconPackManifestSchema.safeParse(noSource).success).toBe(false);
    expect(iconPackManifestSchema.safeParse({ ...VALID, source: 'not-a-url' }).success).toBe(false);
  });

  it(`[${CHANGE}/AC-1] an entry without kind/type or with a bad asset name is rejected`, () => {
    expect(
      iconPackManifestSchema.safeParse({ ...VALID, entries: [{ provider: 'x', asset: 'a.svg' }] }).success,
    ).toBe(false);
    expect(
      iconPackManifestSchema.safeParse({ ...VALID, entries: [{ provider: 'x', kind: 'k', asset: '../evil.svg' }] }).success,
    ).toBe(false);
  });
});

describe(`${CHANGE} resolvePackIcon`, () => {
  const packs = [
    pack(VALID),
    pack({
      ...VALID,
      id: 'other',
      entries: [
        { provider: 'fixturecloud', type: 'SYSTEM_SOFTWARE', asset: 'compute.svg' },
        { provider: 'othercloud', kind: 'db', asset: 'compute.svg' },
      ],
    }),
  ];

  it(`[${CHANGE}/AC-2] matches by provider+kind (case-insensitive provider)`, () => {
    const hit = resolvePackIcon({ provider: 'FixtureCloud', kind: 'compute' }, 'NODE', packs);
    expect(hit).not.toBeNull();
    expect(hit!.pack.manifest.id).toBe('fixture-vendor');
    expect(hit!.imageKey).toBe('fixture-vendor/compute.svg');
  });

  it(`[${CHANGE}/AC-2] matches by provider+type`, () => {
    const hit = resolvePackIcon({ provider: 'fixturecloud' }, 'SYSTEM_SOFTWARE', packs);
    expect(hit).not.toBeNull();
    expect(hit!.pack.manifest.id).toBe('other');
  });

  it(`[${CHANGE}/AC-3] no provider or no match returns null (fallback path)`, () => {
    expect(resolvePackIcon({}, 'NODE', packs)).toBeNull();
    expect(resolvePackIcon(undefined, 'NODE', packs)).toBeNull();
    expect(resolvePackIcon({ provider: 'unknowncloud', kind: 'compute' }, 'NODE', packs)).toBeNull();
    expect(resolvePackIcon({ provider: 'fixturecloud', kind: 'db' }, 'NODE', packs)).toBeNull();
    expect(resolvePackIcon({ provider: 'fixturecloud', kind: 'compute' }, 'NODE', [])).toBeNull();
  });
});

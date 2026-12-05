// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { validateRenderView } from '@linked-workspace/arch-core';
import { loadArchProject } from '@linked-workspace/arch-core';
import { resolveRenderModel } from './editor/render-view.js';
import { addEdge, addNode, removeNode } from './editor/state.js';
import { screenToWorld, worldToScreen } from './editor/viewport.js';
import { renderArchJsonFileToPngBuffer } from './headless/render.js';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '../../..');
const fixturePath = join(repoRoot, 'tools/fixtures/arch-diagram/sample.archjson');
const goldenDir = join(repoRoot, 'tools/fixtures/arch-diagram/png-golden');

async function rgbaFromPng(buf: Buffer): Promise<{ w: number; h: number; data: Uint8ClampedArray }> {
  const img = await loadImage(buf);
  const c = createCanvas(img.width, img.height);
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Could not get 2d context for PNG golden compare');
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, img.width, img.height);
  return { w: img.width, h: img.height, data };
}

/**
 * lw-chg-003: golden PNGs render with the repository fonts only (private
 * aliases registered from apps/workspace/public/fonts via fontsDir below), so
 * they do not depend on system fonts and CI installs no fonts. Skia can still
 * differ slightly (anti-alias). We require identical dimensions, then allow a
 * small per-channel tolerance on most pixels plus a cap on strongly divergent
 * pixels, and a low mean squared error on RGB so large layout/visual
 * regressions still fail.
 */
async function assertGoldenPngMatches(rendered: Buffer, golden: Buffer): Promise<void> {
  const a = await rgbaFromPng(rendered);
  const b = await rgbaFromPng(golden);
  expect(a.w, 'width').toBe(b.w);
  expect(a.h, 'height').toBe(b.h);
  expect(a.data.length).toBe(b.data.length);

  const n = a.data.length / 4;
  const softTol = 18;
  const hardTol = 55;
  let softMiss = 0;
  let hardMiss = 0;
  let mseRgb = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    let maxD = 0;
    for (let c = 0; c < 3; c++) {
      const d = a.data[i + c]! - b.data[i + c]!;
      maxD = Math.max(maxD, Math.abs(d));
      mseRgb += d * d;
    }
    maxD = Math.max(maxD, Math.abs(a.data[i + 3]! - b.data[i + 3]!));
    if (maxD > softTol) softMiss++;
    if (maxD > hardTol) hardMiss++;
  }
  mseRgb /= n * 3;

  expect(
    hardMiss / n,
    `golden PNG: ${hardMiss} pixels (${((100 * hardMiss) / n).toFixed(4)}%) differ by more than ${hardTol} (fixtures/png-golden)`,
  ).toBeLessThanOrEqual(0.00015);
  expect(
    softMiss / n,
    `golden PNG: too many pixels differ (>${softTol} channel delta): ${(100 * (softMiss / n)).toFixed(2)}%`,
  ).toBeLessThanOrEqual(0.035);
  expect(mseRgb, 'golden PNG: mean squared RGB error too high').toBeLessThanOrEqual(220);
}

describe('diagram schema', () => {
  it('parses fixture as ArchProject and resolves render model', async () => {
    const raw = await readFile(fixturePath, 'utf8');
    const project = loadArchProject(raw);
    const spec = resolveRenderModel(project);
    expect(spec.nodes).toHaveLength(10);
    expect(spec.edges).toHaveLength(10);
    const client = spec.nodes.find((n) => n.id === 'client');
    expect(client?.properties?.region).toBe('eu');
    expect(spec.edges.find((e) => e.id === 'e1')?.properties?.protocol).toBe('TLS1.3');
  });

  it('assigns edge ids when missing', () => {
    const spec = validateRenderView({
      nodes: [{ id: 'a', type: 'APPLICATION_SERVICE', title: 't', subtitle: 's', x: 0, y: 0 }],
      edges: [{ source: 'a', target: 'a', label: 'loop' }],
    });
    expect(spec.edges[0].id).toMatch(/^e_import_/);
  });

  it('rejects missing edge endpoint', () => {
    expect(() =>
      validateRenderView({
        nodes: [{ id: 'a', type: 'APPLICATION_SERVICE', title: 't', subtitle: 's', x: 0, y: 0 }],
        edges: [{ id: 'e1', source: 'a', target: 'missing', label: 'x' }],
      }),
    ).toThrow(/missing target node/);
  });
});

describe('state reducers', () => {
  it('addNode and removeNode', () => {
    let spec = validateRenderView({
      nodes: [],
      edges: [],
    });
    spec = addNode(spec, 'APPLICATION_SERVICE', 100, 100);
    expect(spec.nodes).toHaveLength(1);
    const id = spec.nodes[0].id;
    spec = removeNode(spec, id);
    expect(spec.nodes).toHaveLength(0);
  });

  it('addEdge', () => {
    let spec = validateRenderView({
      nodes: [
        { id: 'a', type: 'APPLICATION_SERVICE', title: 'A', subtitle: '', x: 0, y: 0 },
        { id: 'b', type: 'APPLICATION_SERVICE', title: 'B', subtitle: '', x: 200, y: 0 },
      ],
      edges: [],
    });
    spec = addEdge(spec, 'a', 'b', 'HTTP', { auth: 'mTLS' });
    expect(spec.edges).toHaveLength(1);
    expect(spec.edges[0].label).toBe('HTTP');
    expect(spec.edges[0].properties).toEqual({ auth: 'mTLS' });
  });

  it('addEdge throws when source or target node is missing', () => {
    const spec = validateRenderView({
      nodes: [{ id: 'a', type: 'APPLICATION_SERVICE', title: 'A', subtitle: '', x: 0, y: 0 }],
      edges: [],
    });
    expect(() => addEdge(spec, 'a', 'ghost', 'x')).toThrow(/target node/);
    expect(() => addEdge(spec, 'ghost', 'a', 'x')).toThrow(/source node/);
  });
});

describe('viewport', () => {
  it('worldToScreen / screenToWorld round-trip', () => {
    const viewport = { offsetX: 50, offsetY: 40, scale: 2 };
    const w = worldToScreen(viewport, 10, 20);
    expect(w).toEqual({ x: 70, y: 80 });
    const back = screenToWorld(viewport, w.x, w.y);
    expect(back.x).toBeCloseTo(10);
    expect(back.y).toBeCloseTo(20);
  });
});

describe('diagram properties', () => {
  it('parses nodes and edges with string map properties', () => {
    const spec = validateRenderView({
      nodes: [
        { id: 'n1', type: 'APPLICATION_SERVICE', title: 'A', subtitle: '', x: 0, y: 0, properties: { k: 'v', x: 'y' } },
      ],
      edges: [{ id: 'e1', source: 'n1', target: 'n1', label: 'loop', properties: { proto: 'gRPC' } }],
    });
    expect(spec.nodes[0].properties).toEqual({ k: 'v', x: 'y' });
    expect(spec.edges[0].properties).toEqual({ proto: 'gRPC' });
  });

  it('rejects more than 100 properties on a node', () => {
    const props: Record<string, string> = {};
    for (let i = 0; i < 101; i++) props[`k${i}`] = 'v';
    expect(() =>
      validateRenderView({
        nodes: [{ id: 'a', type: 'APPLICATION_SERVICE', title: 't', subtitle: 's', x: 0, y: 0, properties: props }],
        edges: [],
      }),
    ).toThrow(/100/);
  });

  it('rejects empty property key', () => {
    expect(() =>
      validateRenderView({
        nodes: [{ id: 'a', type: 'APPLICATION_SERVICE', title: 't', subtitle: 's', x: 0, y: 0, properties: { '': 'bad' } }],
        edges: [],
      }),
    ).toThrow();
  });

  it('rejects edge id colliding with node id', () => {
    expect(() =>
      validateRenderView({
        nodes: [{ id: 'e1', type: 'APPLICATION_SERVICE', title: 'a', subtitle: '', x: 0, y: 0 }],
        edges: [{ id: 'e1', source: 'e1', target: 'e1', label: 'loop' }],
      }),
    ).toThrow(/collides/);
  });
});

describe('headless PNG', () => {
  it('renders fixture to non-empty PNG', async () => {
    const buf = await renderArchJsonFileToPngBuffer(fixturePath, { fontsDir: join(repoRoot, 'apps/workspace/public/fonts') });
    expect(buf.length).toBeGreaterThan(2000);
    expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  });

  it('sample.archjson PNG matches golden (regression lock)', async () => {
    const buf = await renderArchJsonFileToPngBuffer(fixturePath, { fontsDir: join(repoRoot, 'apps/workspace/public/fonts') });
    const golden = await readFile(join(goldenDir, 'sample.archjson.png'));
    await assertGoldenPngMatches(buf, golden);
  });

});

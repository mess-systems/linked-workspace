// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Golden PNG comparison shared by the render tests (lw-chg-003 thresholds,
 * reused by lw-chg-017 for the conformance fixture): identical dimensions,
 * then a small per-channel tolerance on most pixels, a cap on strongly
 * divergent pixels, and a low mean squared error on RGB so large layout or
 * visual regressions still fail. Throws on violation; no test-framework deps.
 */
import { createCanvas, loadImage } from '@napi-rs/canvas';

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
export async function assertGoldenPngMatches(rendered: Buffer, golden: Buffer): Promise<void> {
  const a = await rgbaFromPng(rendered);
  const b = await rgbaFromPng(golden);
  if (a.w !== b.w || a.h !== b.h || a.data.length !== b.data.length) {
    throw new Error(`golden PNG: dimensions differ (rendered ${a.w}x${a.h}, golden ${b.w}x${b.h})`);
  }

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

  if (hardMiss / n > 0.00015) {
    throw new Error(`golden PNG: ${hardMiss} pixels (${((100 * hardMiss) / n).toFixed(4)}%) differ by more than ${hardTol}`);
  }
  if (softMiss / n > 0.035) {
    throw new Error(`golden PNG: too many pixels differ (>${softTol} channel delta): ${(100 * (softMiss / n)).toFixed(2)}%`);
  }
  if (mseRgb > 220) {
    throw new Error(`golden PNG: mean squared RGB error too high (${mseRgb.toFixed(1)})`);
  }
}


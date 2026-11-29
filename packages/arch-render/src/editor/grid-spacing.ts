// SPDX-License-Identifier: AGPL-3.0-only
/** Screen-space gap between grid dots. Returns null when zoomed out too far to bother drawing. */
export function gridScreenSpacing(scale: number, worldStep = 24, minScreen = 10): number | null {
  if (!Number.isFinite(scale) || scale <= 0) return null;
  let world = worldStep;
  let screen = world * scale;
  while (screen < minScreen && world < worldStep * 64) {
    world *= 2;
    screen = world * scale;
  }
  if (screen < 5) return null;
  return screen;
}

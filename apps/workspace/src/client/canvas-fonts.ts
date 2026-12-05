// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-003 (LW-FR-I18N-004 / AC-11..AC-13): load the brand font faces the
 * active view actually needs and redraw when they finish, so no canvas text
 * stays in a fallback font. Cyrillic needs the Plex Cyrillic faces; CJK needs
 * the Noto Sans SC slices, which the browser fetches on demand thanks to
 * unicode-range (a view without Chinese text requests none of them).
 */
import type { RenderView } from '@linked-workspace/arch-core';

const CYRILLIC = /[\u0400-\u04FF]/u;
const CJK = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/u;

/** Faces always needed (Latin UI text on the canvas). */
const BASE_FACES: { spec: string; sample: string }[] = [
  { spec: '400 16px "lw-plex-sans"', sample: 'AaBbCc 0123' },
  { spec: '600 16px "lw-plex-sans"', sample: 'AaBbCc 0123' },
  { spec: '400 16px "lw-plex-mono"', sample: 'props: 12' },
];
const CYRILLIC_FACES: { spec: string; sample: string }[] = [
  { spec: '400 16px "lw-plex-sans"', sample: 'Привет мир' },
  { spec: '600 16px "lw-plex-sans"', sample: 'Привет мир' },
  { spec: '400 16px "lw-plex-mono"', sample: 'свойства: 3' },
];
const CJK_FACES: { spec: string; sample: string }[] = [
  { spec: '400 16px "lw-noto-sc"', sample: '云计算 网络' },
  { spec: '700 16px "lw-noto-sc"', sample: '云计算 网络' },
];

function viewText(spec: RenderView): string {
  let out = '';
  for (const n of spec.nodes ?? []) out += `${n.title ?? ''} ${n.subtitle ?? ' '}`;
  for (const e of spec.edges ?? []) out += ` ${e.label ?? ''}`;
  return out;
}

/**
 * Scan `spec` for Cyrillic / CJK, `document.fonts.load()` the faces those
 * scripts need, and call `onSettled` when loading finishes so the caller can
 * redraw. Also redraws on `loadingdone` (covers a label edited to Chinese
 * after mount). Returns a cleanup function.
 */
export function installCanvasFontLoading(
  getSpec: () => RenderView,
  onSettled: () => void,
): () => void {
  const fonts = document.fonts;
  let requested = '';

  const ensure = (): void => {
    const text = viewText(getSpec());
    const faces = [...BASE_FACES];
    if (CYRILLIC.test(text)) faces.push(...CYRILLIC_FACES);
    if (CJK.test(text)) faces.push(...CJK_FACES);
    const key = faces.map((f) => f.spec).join('|');
    if (key === requested) return;
    requested = key;
    void Promise.all(
      faces.map((f) => fonts.load(f.spec, f.sample).catch(() => null as unknown as FontFace[])),
    ).then(() => onSettled());
  };

  const onLoadingDone = (): void => onSettled();
  fonts.addEventListener('loadingdone', onLoadingDone);
  ensure();
  const timer = setInterval(ensure, 1000);
  return () => {
    clearInterval(timer);
    fonts.removeEventListener('loadingdone', onLoadingDone);
  };
}

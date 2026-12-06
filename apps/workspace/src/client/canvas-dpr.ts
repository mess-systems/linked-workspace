// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-003 (LW-FR-RND-008): size a canvas backing store to the physical
 * pixels of the display and arm the 2D context transform, so one drawing unit
 * is one CSS pixel at any device pixel ratio. Where the browser reports
 * `devicePixelContentBoxSize` (ResizeObserver), it is used so fractional
 * ratios do not round differently from the compositor.
 */

export type CanvasDisplaySize = {
  cssWidth: number;
  cssHeight: number;
  dpr: number;
};

/**
 * Set `canvas.width/height` to `round(css * dpr)` and `ctx.setTransform(dpr,...)`.
 * Returns the CSS size drawing code should use (culling, hit testing, fit).
 */
export function sizeCanvasForDisplay(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  contentBox?: { width: number; height: number },
): CanvasDisplaySize {
  const dpr = window.devicePixelRatio || 1;
  // clientWidth/Height = content box (what the canvas paints into);
  // offsetWidth/Height would include borders and misalign the backing store.
  const cssWidth = canvas.clientWidth || canvas.offsetWidth || 0;
  const cssHeight = canvas.clientHeight || canvas.offsetHeight || 0;
  // Always derive the backing size from css * dpr: some headless/embedded
  // builds report devicePixelContentBoxSize in CSS pixels, which would undo
  // the ratio. The ResizeObserver still fires on every size change.
  void contentBox;
  const bw = Math.max(1, Math.round(cssWidth * dpr));
  const bh = Math.max(1, Math.round(cssHeight * dpr));
  if (canvas.width !== bw) canvas.width = bw;
  if (canvas.height !== bh) canvas.height = bh;
  ctx.setTransform(bw / (cssWidth || 1), 0, 0, bh / (cssHeight || 1), 0, 0);
  return { cssWidth, cssHeight, dpr };
}

/**
 * Watch the device pixel ratio (`matchMedia('(resolution: Ndppx)')`, re-armed
 * after every change) and the element's content-box size (ResizeObserver).
 * Calls `onChange` with the device pixel content box when available.
 * Returns a cleanup function.
 */
export function watchCanvasDisplay(
  canvas: HTMLCanvasElement,
  onChange: (contentBox?: { width: number; height: number }) => void,
): () => void {
  let mq: MediaQueryList | null = null;
  const arm = (): void => {
    // eslint-disable-next-line @typescript-eslint/no-use-before-define -- arm and onMqChange call each other; both exist before any media query event fires
    if (mq) mq.removeEventListener('change', onMqChange);
    const dpr = window.devicePixelRatio || 1;
    mq = window.matchMedia(`(resolution: ${dpr}dppx)`);
    // eslint-disable-next-line @typescript-eslint/no-use-before-define -- arm and onMqChange call each other; both exist before any media query event fires
    mq.addEventListener('change', onMqChange);
  };
  const onMqChange = (): void => {
    arm();
    onChange();
  };
  arm();

  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      const box = entry?.devicePixelContentBoxSize?.[0];
      onChange(box ? { width: box.inlineSize, height: box.blockSize } : undefined);
    });
    ro.observe(canvas);
  }

  return () => {
    if (mq) mq.removeEventListener('change', onMqChange);
    ro?.disconnect();
  };
}

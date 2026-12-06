---
name: e2e-browser-testing
description: Writes reliable browser end-to-end tests, especially for canvas rendering. Use when a task adds or changes Playwright or headless Chromium tests, test hooks, device pixel ratio (DPR) checks, canvas backing size, sharpness metrics, or when e2e tests time out waiting for the page. Covers hook readiness, DPR in headless Chromium, the backing size check, sharpness thresholds, and keeping hooks out of production.
---

# Browser end-to-end tests

These rules come from real runs (see the lessons log of the factory). Verify the browser behaviour notes against the Chromium version your tests use before you rely on them.

## 1. Test hooks and readiness

A test hook is a global such as `window.__app` that exists only in a test build.

- Expose one readiness signal that is set after mounting has finished, for example `window.__appReady = true` and `document.documentElement.dataset.ready = '1'`. Tests wait for that single signal, not for several hook members.
- Wait with a clear failure message. A bare 30 second timeout on `waitForFunction` tells nothing. Wrap it so the error says which signal was missing and whether the hook exists at all:

  ```ts
  await page.waitForFunction(() => (window as any).__appReady === true, undefined, { timeout: 10_000 })
    .catch(async (err) => {
      const state = await page.evaluate(() => ({ hook: typeof (window as any).__app, ready: (window as any).__appReady }));
      throw new Error(`test hook not ready: ${JSON.stringify(state)}; was the test build made with the hook flag? ${err.message}`);
    });
  ```
- A hook timeout has three usual causes: the app crashed during mount (read the page errors first: `page.on('pageerror', ...)`), the bundle was built without the hook flag, or a stale server from an earlier run answers on the port. Check these before changing any timeout.
- Capture `pageerror` and `console` errors in every test and fail on them. An initialisation error such as a `ReferenceError` during mount shows up here first.
- The production bundle must not contain the hook. After a production build, search the bundle for the hook prefix and fail when it is found. Allow only a hook that production code needs by design.

## 2. Device pixel ratio in headless Chromium

Observed in the lw-chg-003 batch (verify on your version):

- `devicePixelContentBoxSize` from `ResizeObserver` reported CSS pixels in headless Chromium. Compute the canvas backing size as `Math.round(cssSize * window.devicePixelRatio)` instead of trusting it.
- A `matchMedia('(resolution: ...)')` watcher did not fire when the ratio was changed with a CDP override (`Emulation.setDeviceMetricsOverride`). A test that changes the ratio mid-run must trigger the app's resize path explicitly, or the app needs a per-frame ratio check. If the app gets such a check only to satisfy the test, say so in the pull request: in a real browser it is extra work per frame, and the reviewer decides whether to keep it.
- Set the ratio per browser context with Playwright's `deviceScaleFactor` option for tests that start at a given ratio. Use a CDP session only for changes while the page is open. See [references/dpr-harness.ts](references/dpr-harness.ts).

## 3. Backing size check

For every canvas, at ratios 1, 1.5 and 2:

`canvas.width === Math.round(canvas.clientWidth * dpr)` and the same for height.

Run it for the main canvas and for secondary canvases (a minimap that is hidden at load needs its size recomputed when it is first shown).

## 4. Sharpness metric

Variance of the Laplacian of a screenshot of the canvas element is a usable sharpness measure. Compare the value at ratio 2 with the value at ratio 1 on the same fixture and zoom.

- Use fixtures with fonts and images that come from the repository only. A system font can change the metric between machines.
- The starting threshold comes from the spec and carries the marker `// @threshold min`. Do not change it to make a run green. Calibrate it once, in its own commit, after a green run, with `Threshold-Evidence:` (see `implement-change`, section Thresholds).
- When a sharpness test is red, find out why the backing store does not match the ratio. A canvas that is half as sharp as expected at ratio 2 is usually still drawn at CSS size and stretched.

## 5. Test data

Fixtures are English and use documentation values only (`example.com`, RFC 5737 address ranges). `bun run check:forbidden` fails on Cyrillic or other scripts outside localisation paths and on private addresses.

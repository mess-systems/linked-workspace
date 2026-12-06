---
name: e2e-browser-testing
description: Writes reliable browser end-to-end tests, especially for canvas rendering. Use when a task adds or changes Playwright or headless Chromium tests, test hooks, device pixel ratio (DPR) checks, canvas backing size, sharpness metrics, or when e2e tests time out waiting for the page, or when a test starts a server or another process. Covers hook readiness, DPR in headless Chromium, the backing size check, sharpness thresholds, keeping hooks out of production, and stopping the servers a test starts.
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

## 6. Servers and other processes started by a test

A test that starts a server must stop all of it, also when the test fails.

- Do not stop a server by killing the pid of the process you spawned. `bun run`, `npm start` and shell scripts are launchers: they can start the real server as a child. Killing the launcher ends the launcher and leaves the server running, and every run adds one more.
- Spawn with `detached: true`: on Linux and macOS the child becomes the leader of a new process group ([Node.js child_process, option `detached`](https://nodejs.org/api/child_process.html#optionsdetached)). Stop it with a signal to the negative pid, which reaches every process of the group ([kill(2)](https://man7.org/linux/man-pages/man2/kill.2.html)). Send SIGTERM, wait for the group to disappear, then SIGKILL after a grace time.
- Await the exit. A test that returns before the server is gone leaves a race with the next test and with the next run.
- Read stdout and stderr for the whole life of the server. A pipe that nobody reads fills up and blocks the server.
- Let the server pick its port (`PORT=0`) and report it through its output or a file in a temporary directory. A free port found beforehand can be taken before the server binds it.
- Put the start and the stop in one helper that every test uses, and run the stop in `finally`. The reference `references/server-harness.ts` does this (`withServer`).
- `bun tools/pipeline-checks/bin/pipeline-checks.ts logged <name> -- <command>` fails a run that leaves a process behind and kills it. CI runs the unit tests and the end-to-end tests through it. Locally, count before and after: a test run must not change the number of server processes.

## 7. State of the server under test

A run starts from an empty state and shares nothing with another run.

- Find every directory the server writes to: data files, a session or persistence cache, uploads, logs. Read the server's configuration code for defaults. A default that points inside the repository (a hidden folder next to the sources, for example) is shared by every run and by a developer's local preview.
- Give each of them a fresh temporary directory per run, outside the repository, and pass it through the environment of the server. `references/isolated-state.ts` creates them (`createRunState`) and removes them (`cleanup`).
- Set all of them, not only the obvious one. A test that isolates the data directory and leaves the persistence cache on its default still reads the old cache.
- Symptoms of shared state: a test fails once and passes on retry, passes alone and fails in the suite, or fails only after a run that was interrupted. Check the state directories before you add a retry or a wait.
- A stale server from an earlier run can also answer on the port. Section 6 covers stopping servers and choosing the port.

## 8. Where tests write

A test run changes nothing that is tracked.

- Screenshots, traces, videos and reports go to an ignored folder (for example `artifacts/` or the runner's own output folder, listed in `.gitignore`). Never write into `docs/`, `src/` or another tracked folder from a test. A run that rewrites a tracked screenshot changes reviewed content, and the diff shows up in the next commit by accident.
- Pictures for documentation come from an explicit script that a person runs on purpose (for example `bun run docs:screenshots`), writes to the documentation folder, and says so in its name. The script is not part of `bun run test` or `bun run test:e2e`.
- A stored golden image is compared in a test and rewritten only with the runner's explicit update flag, in its own commit.
- `bun run check:clean-tree` after the tests fails when a run changed a tracked file, deleted one, or left a new file that is not ignored. CI runs it after the tests. Run it locally before you commit.

// Reference helpers for DPR tests with Playwright. Copy into the project's e2e helpers and adapt.
// API names: Playwright BrowserContext option `deviceScaleFactor`, CDP method Emulation.setDeviceMetricsOverride.
import type { BrowserContext, Page } from '@playwright/test';

/** New context at a fixed device pixel ratio. */
export async function pageAtDpr(newContext: (o: { deviceScaleFactor: number; viewport: { width: number; height: number } }) => Promise<BrowserContext>, dpr: number, width = 1280, height = 720): Promise<Page> {
  const ctx = await newContext({ deviceScaleFactor: dpr, viewport: { width, height } });
  return ctx.newPage();
}

/** Change the ratio while the page is open. matchMedia watchers may not fire under this override. */
export async function setDprLive(page: Page, dpr: number, width: number, height: number): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: false });
}

/** Expected backing size for a CSS size at a ratio. */
export const backingSize = (css: number, dpr: number): number => Math.round(css * dpr);

/** Assert that a canvas backing store matches its CSS size times the ratio. */
export async function expectBackingMatches(page: Page, selector: string): Promise<{ w: number; h: number; ew: number; eh: number }> {
  return page.evaluate((sel) => {
    const c = document.querySelector(sel) as HTMLCanvasElement;
    const dpr = window.devicePixelRatio;
    return { w: c.width, h: c.height, ew: Math.round(c.clientWidth * dpr), eh: Math.round(c.clientHeight * dpr) };
  }, selector);
}

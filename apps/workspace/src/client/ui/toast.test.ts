// SPDX-License-Identifier: AGPL-3.0-only
// L-02 unit tests: toast queue (max 3, auto-close for info/success, errors
// persist) with a minimal DOM stub, and humanizeError.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { humanizeError } from './dialogs.js';

/* Minimal DOM stub sufficient for ui/toast.ts. */
type FakeEl = {
  id: string;
  children: FakeEl[];
  className: string;
  textContent: string;
  attrs: Record<string, string>;
  listeners: Record<string, ((e?: unknown) => void)[]>;
  classList: { add(k: string): void };
  removed: boolean;
  setAttribute(k: string, v: string): void;
  appendChild(c: FakeEl): void;
  remove(): void;
  addEventListener(t: string, fn: (e?: unknown) => void): void;
  click(): void;
};

function makeEl(id = ''): FakeEl {
  const el: FakeEl = {
    id,
    children: [],
    className: '',
    textContent: '',
    attrs: {},
    listeners: {},
    classList: { add() {} },
    removed: false,
    setAttribute(k, v) {
      el.attrs[k] = v;
    },
    appendChild(c) {
      el.children.push(c);
    },
    remove() {
      el.removed = true;
    },
    addEventListener(t, fn) {
      (el.listeners[t] ??= []).push(fn);
    },
    click() {
      for (const fn of el.listeners['click'] ?? []) fn();
    },
  };
  return el;
}

let region: FakeEl;
let body: FakeEl;

beforeEach(() => {
  vi.useFakeTimers();
  region = makeEl('toast-region');
  body = makeEl('body');
  body.appendChild(region);
  vi.stubGlobal('document', {
    getElementById: (id: string) => (id === 'toast-region' ? region : null),
    createElement: () => makeEl(),
    createElementNS: () => makeEl(),
    body,
  });
  vi.stubGlobal('window', {
    setTimeout: (...a: Parameters<typeof setTimeout>) => setTimeout(...a),
    clearTimeout: (...a: Parameters<typeof clearTimeout>) => clearTimeout(...a),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('toast queue (L-02)', () => {
  it('keeps at most 3 toasts, oldest dismissed first', async () => {
    const { toastApi, clearToasts } = await import('./toast.js');
    clearToasts();
    toastApi.info('one');
    toastApi.info('two');
    toastApi.success('three');
    expect(region.children.filter((c) => !c.removed)).toHaveLength(3);
    toastApi.error('four');
    const alive = region.children.filter((c) => !c.removed);
    expect(alive).toHaveLength(3);
    expect(alive[0]!.children[0]!.textContent).toBe('two'); // "one" was evicted
    clearToasts();
  });

  it('info auto-closes after 5s, error persists until close button', async () => {
    const { toastApi, clearToasts } = await import('./toast.js');
    clearToasts();
    toastApi.info('temp');
    toastApi.error('stays');
    expect(region.children.filter((c) => !c.removed)).toHaveLength(2);
    vi.advanceTimersByTime(5000);
    const alive = region.children.filter((c) => !c.removed);
    expect(alive).toHaveLength(1);
    expect(alive[0]!.children[0]!.textContent).toBe('stays');
    // close button dismisses the error
    alive[0]!.children[1]!.click();
    expect(region.children.filter((c) => !c.removed)).toHaveLength(0);
    clearToasts();
  });

  it('region is aria-live polite for info, assertive for error', async () => {
    const { toastApi, clearToasts } = await import('./toast.js');
    clearToasts();
    toastApi.info('x');
    expect(region.attrs['aria-live']).toBe('polite');
    toastApi.error('y');
    expect(region.attrs['aria-live']).toBe('assertive');
    clearToasts();
  });
});

describe('humanizeError (L-02)', () => {
  it('strips stack lines and keeps the first human phrase', () => {
    const err = new Error('Time layer not found: base\n    at foo (x.ts:1:1)\n    at bar (y.ts:2:2)');
    expect(humanizeError(err)).toBe('Time layer not found: base');
  });

  it('stringifies non-Error values', () => {
    expect(humanizeError('plain failure')).toBe('plain failure');
    expect(humanizeError(42)).toBe('42');
  });
});

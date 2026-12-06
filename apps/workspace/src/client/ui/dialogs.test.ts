// SPDX-License-Identifier: AGPL-3.0-only
// B-05: humanizeError maps stable error codes / HTTP statuses / zod-shaped
// messages to localized i18n keys instead of raw server text. In unit tests
// no catalog is loaded, so tr() falls back to the key itself.
import { describe, expect, it } from 'vitest';
import { humanizeError } from './dialogs.js';

describe('B-05 humanizeError', () => {
  it('maps a coded error to its i18n key', () => {
    const e = new Error('Invalid arch project: name: Expected string, received number') as Error & { code: string };
    e.code = 'invalid_arch_project';
    expect(humanizeError(e)).toBe('error.invalidArchProject');
  });

  it('maps server codes: FORBIDDEN / MODEL_NOT_FOUND / VALIDATION_FAILED / INTERNAL', () => {
    const withCode = (code: string): Error & { code: string } => {
      const e = new Error('raw') as Error & { code: string };
      e.code = code;
      return e;
    };
    expect(humanizeError(withCode('FORBIDDEN'))).toBe('error.forbidden');
    expect(humanizeError(withCode('MODEL_NOT_FOUND'))).toBe('error.notFound');
    expect(humanizeError(withCode('VALIDATION_FAILED'))).toBe('error.validation');
    expect(humanizeError(withCode('INTERNAL'))).toBe('error.server');
  });

  it('maps HTTP status without a code', () => {
    const e403 = new Error('Forbidden') as Error & { status: number };
    e403.status = 403;
    expect(humanizeError(e403)).toBe('error.forbidden');
    const e404 = new Error('nope') as Error & { status: number };
    e404.status = 404;
    expect(humanizeError(e404)).toBe('error.notFound');
    const e500 = new Error('boom') as Error & { status: number };
    e500.status = 500;
    expect(humanizeError(e500)).toBe('error.server');
  });

  it('maps zod-shaped validation text without leaking field paths', () => {
    const e = new Error('Invalid arch project: elements: Required; name: Expected string, received number');
    const out = humanizeError(e);
    expect(out).toBe('error.invalidArchProject');
    expect(out).not.toContain('elements');
    expect(out).not.toContain('Expected');
  });

  it('maps raw zod issue text to the generic validation phrase', () => {
    expect(humanizeError(new Error('name: Expected string, received number'))).toBe('error.validation');
    expect(humanizeError(new Error('views: Required'))).toBe('error.validation');
  });

  it('maps invalid JSON text', () => {
    expect(humanizeError(new Error('Invalid JSON in .archjson'))).toBe('error.invalidJson');
  });

  it('strips stack traces and keeps a plain first line', () => {
    const e = new Error('Something broke\n    at foo (bar.ts:1:1)\n    at baz (qux.ts:2:2)');
    expect(humanizeError(e)).toBe('Something broke');
  });

  it('maps fetch TypeError to the network phrase', () => {
    expect(humanizeError(new TypeError('fetch failed'))).toBe('error.network');
  });
});

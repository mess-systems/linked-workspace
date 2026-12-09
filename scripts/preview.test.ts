// SPDX-License-Identifier: AGPL-3.0-only
import { createServer } from 'node:net';
import { describe, expect, it } from 'vitest';
import { busyPortMessage, DEFAULT_PREVIEW_PORT, isPortFree, parsePreviewArgs } from './preview-lib.js';

describe('preview options', () => {
  it('defaults to 8180 with a build and no mock agent', () => {
    expect(parsePreviewArgs([], {})).toEqual({ port: 8180, mockPort: 8181, mockAgent: false, build: true, keepData: false });
    expect(DEFAULT_PREVIEW_PORT).toBe(8180);
  });

  it('takes PORT from the environment and --port over it', () => {
    expect(parsePreviewArgs([], { PORT: '8200' }).port).toBe(8200);
    expect(parsePreviewArgs(['--', '--port', '8300'], { PORT: '8200' }).port).toBe(8300);
  });

  it('reads flags', () => {
    const o = parsePreviewArgs(['--mock-agent', '--no-build'], {});
    expect(o.mockAgent).toBe(true);
    expect(o.build).toBe(false);
  });

  it('rejects bad ports and unknown options', () => {
    expect(() => parsePreviewArgs([], { PORT: 'abc' })).toThrow(/PORT/);
    expect(() => parsePreviewArgs(['--port', '70000'], {})).toThrow(/--port/);
    expect(() => parsePreviewArgs(['--port'], {})).toThrow(/needs a value/);
    expect(() => parsePreviewArgs(['--nope'], {})).toThrow(/unknown option/);
  });

  it('names the port and a free alternative when busy', () => {
    const msg = busyPortMessage(8180);
    expect(msg).toContain('8180');
    expect(msg).toContain('PORT=8181 bun run preview');
  });
});

describe('isPortFree', () => {
  it('reports a busy port as not free, and a released port as free', async () => {
    const srv = createServer();
    const port = await new Promise<number>((resolve) => {
      srv.listen(0, '0.0.0.0', () => resolve((srv.address() as { port: number }).port));
    });
    expect(await isPortFree(port)).toBe(false);
    await new Promise<void>((resolve) => srv.close(() => resolve()));
    expect(await isPortFree(port)).toBe(true);
  });
});

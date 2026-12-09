// SPDX-License-Identifier: AGPL-3.0-only
import { createServer } from 'node:net';

export const DEFAULT_PREVIEW_PORT = 8180;

export interface PreviewOptions {
  port: number;
  /** Port of the mock model server, only used with --mock-agent. */
  mockPort: number;
  mockAgent: boolean;
  build: boolean;
  /** lw-chg-021 AC-11: preserve the throwaway data copy on stop. */
  keepData: boolean;
}

function toPort(value: string, label: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 65535) {
    throw new Error(`${label} must be a port number from 1 to 65535 (got "${value}")`);
  }
  return n;
}

/** Options come from argv first, then PORT, then the default. */
export function parsePreviewArgs(argv: string[], env: Record<string, string | undefined>): PreviewOptions {
  let port = env.PORT ? toPort(env.PORT, 'PORT') : DEFAULT_PREVIEW_PORT;
  let mockAgent = false;
  let build = true;
  let keepData = false;
  const args = argv[0] === '--' ? argv.slice(1) : argv;
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i]!;
    if (a === '--port') {
      const v = args[i + 1];
      if (!v) throw new Error('--port needs a value');
      port = toPort(v, '--port');
      i += 1;
    } else if (a === '--mock-agent') {
      mockAgent = true;
    } else if (a === '--no-build') {
      build = false;
    } else if (a === '--keep-data') {
      keepData = true;
    } else {
      throw new Error(`unknown option ${a}. Options: --port <n>, --mock-agent, --no-build, --keep-data`);
    }
  }
  const mockPort = port + 1 <= 65535 ? port + 1 : port - 1;
  return { port, mockPort, mockAgent, build, keepData };
}

/** True when nothing listens on the port on any interface (the server binds all interfaces). */
export function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') resolve(false);
      else reject(err);
    });
    srv.listen(port, '0.0.0.0', () => {
      srv.close(() => resolve(true));
    });
  });
}

export function busyPortMessage(port: number): string {
  return [
    `Port ${port} is already in use, so the review stand was not started.`,
    `Stop the process that uses it, or choose another port:`,
    `  PORT=${port + 1} bun run preview`,
  ].join('\n');
}

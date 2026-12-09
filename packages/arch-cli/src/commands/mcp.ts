// SPDX-License-Identifier: AGPL-3.0-only
/**
 * `mess-arch mcp --workspace <dir>`: serve the canvas MCP server over stdio
 * (lw-chg-004-mcp-canvas-snapshot-act, LW-FR-AGT-010). The workspace directory
 * is the only data root: models live in <dir>/archjson, proposals in
 * <dir>/archjson/.proposals/<modelId>/.
 */
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAuthProvider, createPolicyEngine } from '@linked-workspace/arch-access';
import { AuditLog } from '@linked-workspace/workspace-app/audit';
import { loadServerConfig } from '@linked-workspace/workspace-app/config';
import { serveMcpStdio } from '@linked-workspace/workspace-app/mcp';

const USAGE = 'Usage: mess-arch mcp -- --workspace <dir>';

function workspaceArg(argv: string[]): string {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--workspace') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--')) throw new Error('Missing value for --workspace');
      return isAbsolute(v) ? v : resolve(v);
    }
  }
  throw new Error(`Missing --workspace <dir>\n${USAGE}`);
}

async function main(): Promise<void> {
  const dir = workspaceArg(process.argv.slice(2));
  const config = loadServerConfig();
  // lw-chg-017: render_png renders with the repository fonts only.
  const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
  const deps = {
    archjsonDir: join(dir, 'archjson'),
    pagesDir: join(dir, 'pages'),
    auth: createAuthProvider(config.auth),
    policy: createPolicyEngine(config.policy),
    audit: new AuditLog(dir),
    fontsDir: join(repoRoot, 'apps/workspace/public/fonts'),
  };
  await serveMcpStdio(deps);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

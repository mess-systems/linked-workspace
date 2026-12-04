// SPDX-License-Identifier: AGPL-3.0-only
// LW-FR-AGT-001: no default provider address literal in arch-* packages.
// The agent is off unless AGENT_BASE_URL + AGENT_API_KEY + AGENT_MODEL are set;
// there must be no hardcoded URL in the package sources.
import { describe, expect, it } from 'vitest';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = join(here, '..');

async function collectSources(dir: string, acc: string[]): Promise<void> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === 'dist') continue;
      await collectSources(full, acc);
    } else if (e.isFile() && e.name.endsWith('.ts') && !e.name.endsWith('.test.ts')) {
      acc.push(full);
    }
  }
}

describe('LW-FR-AGT-001 no default provider URL in arch-agent', () => {
  it('no hardcoded http(s) provider address in non-test sources', async () => {
    const files: string[] = [];
    await collectSources(join(pkgRoot, 'src'), files);
    const forbidden = /(https?:\/\/[a-z0-9.-]*(openai|anthropic|googleapis|gateway\.ai|api\.)[a-z0-9./-]*)/i;
    for (const f of files) {
      const content = await readFile(f, 'utf8');
      const m = content.match(forbidden);
      expect(m, `${f} contains a hardcoded provider URL: ${m?.[0]}`).toBeNull();
    }
  });

  it('buildProvider throws when baseURL is empty', async () => {
    const { runDiagramAgent } = await import('./run-diagram-agent.js');
    await expect(
      runDiagramAgent({ cwd: '/tmp', prompt: 'x', modelId: 'm', baseURL: '', apiKey: '' }),
    ).rejects.toThrow(/baseURL/);
  });
});

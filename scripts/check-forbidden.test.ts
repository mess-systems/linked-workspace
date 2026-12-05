// SPDX-License-Identifier: AGPL-3.0-only
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const script = join(repoRoot, 'scripts', 'check-forbidden.sh');

function run(args: string[]): { status: number; out: string } {
  const res = spawnSync('bash', [script, ...args], { encoding: 'utf8' });
  return { status: res.status ?? -1, out: `${res.stdout}\n${res.stderr}` };
}

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'lw-forbidden-'));
}

// Forbidden samples are assembled from fragments so this test source never
// contains a verbatim forbidden literal (the scanner scans its own repo too).
function forbiddenSample(): string {
  const privateHost = 'https://' + 'secret.corp' + '.internal/';
  return [
    '<!-- ' + 'saved from ' + 'url=(0001)' + privateHost + ' -->',
    'registry: ' + 'https://' + 'nora.service' + '.' + 'lab/npm/',
    'path: ' + '/home/' + 'testuser/project',
    'addr: ' + '192.' + '168.1.1',
    'product: ' + 'net' + 'bird',
    privateHost,
  ].join('\n');
}

describe('check-forbidden.sh', () => {
  it('fails on a fixture with forbidden lines', () => {
    const dir = tempDir();
    try {
      writeFileSync(join(dir, 'sample.txt'), forbiddenSample());
      const { status, out } = run([dir]);
      expect(status).toBe(1);
      expect(out).toContain('FORBIDDEN');
      expect(out).toContain('saved-from-url');
      expect(out).toContain('url-host-not-allowlisted');
      expect(out).toContain('home-paths');
      expect(out).toContain('net' + 'bird-product');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('passes on a clean directory', () => {
    const dir = tempDir();
    try {
      writeFileSync(join(dir, 'ok.txt'), 'nothing to see here\n');
      const { status } = run([dir]);
      expect(status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('allows only allowlisted URL hosts', () => {
    const dir = tempDir();
    try {
      const ok = [
        'https://github.com/mess-systems/brand',
        'https://registry.npmjs.org/zod',
        'http://127.0.0.1:8080/',
        'http://localhost:8080/',
        'https://gateway.ai.corp.svc.mess.systems/v1',
        'https://www.w3.org/2000/svg',
        'https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=37-436',
        'http://internal-service:8181/',
      ].join('\n');
      writeFileSync(join(dir, 'ok.txt'), ok);
      expect(run([dir]).status).toBe(0);

      writeFileSync(join(dir, 'bad.txt'), 'https://' + 'private.corp' + '.internal/x');
      const { status, out } = run([dir]);
      expect(status).toBe(1);
      expect(out).toContain('url-host-not-allowlisted');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('--history detects a forbidden commit', () => {
    const dir = tempDir();
    try {
      const env = {
        ...process.env,
        GIT_AUTHOR_NAME: 'test',
        GIT_AUTHOR_EMAIL: 'test@example.com',
        GIT_COMMITTER_NAME: 'test',
        GIT_COMMITTER_EMAIL: 'test@example.com',
      };
      spawnSync('git', ['init', '-q'], { cwd: dir, env });
      writeFileSync(join(dir, 'leak.txt'), 'https://' + 'secret.corp' + '.internal/');
      spawnSync('git', ['add', '.'], { cwd: dir, env });
      spawnSync('git', ['commit', '-qm', 'leak'], { cwd: dir, env });
      const { status, out } = run(['--history', dir]);
      expect(status).toBe(1);
      expect(out).toContain('url-host-not-allowlisted');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

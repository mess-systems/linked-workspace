// SPDX-License-Identifier: AGPL-3.0-only
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

// bun needs a clean library path when spawned from a node process.
const SPAWN_ENV = { ...process.env, LD_LIBRARY_PATH: '/usr/lib:/lib' };

function run(cmd: string, args: string[], cwd: string, env: Record<string, string> = {}) {
  const res = spawnSync(cmd, args, { cwd, encoding: 'utf8', env: { ...SPAWN_ENV, ...env } });
  return { status: res.status ?? -1, out: `${res.stdout}\n${res.stderr}` };
}

function git(cwd: string, args: string[]): string {
  const res = run('git', args, cwd);
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.out}`);
  return res.out.trim();
}

// A throwaway git repo with deploy/cloudflare/deploy.sh copied in, so the
// script's repo root resolves to the temp repo, not this one.
function tempRepo(): { dir: string; deploy: string } {
  const dir = mkdtempSync(join(tmpdir(), 'lw-ac16-'));
  git(dir, ['init', '-q', '-b', 'main', '.']);
  mkdirSync(join(dir, 'deploy', 'cloudflare'), { recursive: true });
  cpSync(join(repoRoot, 'deploy', 'cloudflare', 'deploy.sh'), join(dir, 'deploy', 'cloudflare', 'deploy.sh'));
  const deploy = join('deploy', 'cloudflare', 'deploy.sh');
  return { dir, deploy };
}

function commitAll(dir: string, message: string): string {
  git(dir, ['add', '-A']);
  git(dir, ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', message]);
  return git(dir, ['rev-parse', 'HEAD']);
}

describe('lw-chg-019-public-demo-cloudflare', () => {
  it('[lw-chg-019-public-demo-cloudflare/AC-16] deploy.sh refuses a dirty tree, a missing origin/main and an off-main HEAD, and deploys with SOURCE_REF from a clean published commit', () => {
    // Dirty tree: stops before any build.
    {
      const { dir, deploy } = tempRepo();
      try {
        commitAll(dir, 'init');
        writeFileSync(join(dir, 'dirty.txt'), 'x');
        const res = run('bash', [deploy], dir, { WRANGLER_CMD: 'echo DEPLOY-CALLED' });
        expect(res.status).toBe(1);
        expect(res.out).toContain('uncommitted changes');
        expect(res.out).not.toContain('DEPLOY-CALLED');
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
    // No origin/main locally: stops before any build.
    {
      const { dir, deploy } = tempRepo();
      try {
        commitAll(dir, 'init');
        const res = run('bash', [deploy], dir, { WRANGLER_CMD: 'echo DEPLOY-CALLED' });
        expect(res.status).toBe(1);
        expect(res.out).toContain('no origin/main');
        expect(res.out).not.toContain('DEPLOY-CALLED');
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
    // HEAD not on origin/main: stops before any build.
    {
      const { dir, deploy } = tempRepo();
      try {
        const base = commitAll(dir, 'base');
        git(dir, ['update-ref', 'refs/remotes/origin/main', base]);
        commitAll(dir, 'unpublished work');
        const res = run('bash', [deploy], dir, { WRANGLER_CMD: 'echo DEPLOY-CALLED' });
        expect(res.status).toBe(1);
        expect(res.out).toContain('not on origin/main');
        expect(res.out).not.toContain('DEPLOY-CALLED');
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
    // Clean tree, HEAD on origin/main: build runs and SOURCE_REF is the HEAD commit.
    {
      const { dir, deploy } = tempRepo();
      try {
        const head = commitAll(dir, 'published');
        git(dir, ['update-ref', 'refs/remotes/origin/main', head]);
        const res = run('bash', [deploy], dir, { WRANGLER_CMD: 'echo DEPLOY-CALLED' });
        expect(res.status).toBe(0);
        expect(res.out).toContain('DEPLOY-CALLED');
        expect(res.out).toContain(`--var SOURCE_REF:${head}`);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('[lw-chg-019-public-demo-cloudflare/AC-17] the README names the internal demo at demo.gov.ext.svc.mess.systems with temporary data, agent off and no sign-in, keeps the self-run warning and drops the "no hosted service" lines', () => {
    const readme = readFileSync(join(repoRoot, 'README.md'), 'utf8');
    expect(readme).toContain('demo.gov.ext.svc.mess.systems');
    expect(readme).toMatch(/no sign-in/i);
    expect(readme).toMatch(/temporary/i);
    expect(readme).toMatch(/agent is off/i);
    for (const old of ['no mess.systems-hosted service', 'Not a hosted service', 'There is no public hosted instance']) {
      expect(readme).not.toContain(old);
    }
    expect(readme).toContain('Do not publish an instance to the internet');
    const security = readFileSync(join(repoRoot, 'SECURITY.md'), 'utf8');
    expect(security).toContain('Do not publish an instance to the internet');
    expect(security).toContain('demo.gov.ext.svc.mess.systems');
    const roadmap = readFileSync(join(repoRoot, 'ROADMAP.md'), 'utf8');
    expect(roadmap).toContain('demo.gov.ext.svc.mess.systems');
    expect(roadmap).not.toMatch(/no public hosted instance/i);
    expect(roadmap).not.toContain('There is no public hosted instance');
  });

  it('[lw-chg-019-public-demo-cloudflare/AC-18] no tracked file contains the former internal gateway example and every https agent-address example is https://llm.example.com/v1', () => {
    const files = git(repoRoot, ['ls-files']).split('\n').filter(Boolean);
    // The former internal gateway is caught by its internal service suffix, so
    // this test file never embeds the hostname itself.
    const internalServiceSuffix = /https:\/\/[A-Za-z0-9.-]*\.svc\.[A-Za-z0-9.-]+/;
    const exampleAddress = 'https://llm.example.com/v1';
    const addressPattern = /(?:AGENT_BASE_URL|OPENAI_BASE_URL)\s*[:=]\s*["'`]?(https:\/\/[^\s"'`]+)/g;
    const offenders: string[] = [];
    for (const file of files) {
      let text: string;
      try {
        text = readFileSync(join(repoRoot, file), 'utf8');
      } catch {
        continue; // binary or unreadable
      }
      if (internalServiceSuffix.test(text)) offenders.push(`${file}: internal service address`);
      for (const match of text.matchAll(addressPattern)) {
        if (match[1] !== exampleAddress) offenders.push(`${file}: ${match[1]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('[lw-chg-019-public-demo-cloudflare/AC-19] the sample workspace is the English-only AWS serverless web app: 7 elements, 6 labelled relations, 3 views, and it passes the model CLI validation', () => {
    const fixtureDir = join(repoRoot, 'tools', 'fixtures', 'demo-workspace');
    const model = JSON.parse(readFileSync(join(fixtureDir, 'archjson', 'serverless-web-app.archjson'), 'utf8'));
    expect(model.name).toBe('Serverless web app');
    const expectedElements: Array<[string, string, string]> = [
      ['web-user', 'BUSINESS_ACTOR', 'Web user'],
      ['cloudfront', 'SERVICE', 'Amazon CloudFront'],
      ['api-gateway', 'TECHNOLOGY_INTERFACE', 'Amazon API Gateway'],
      ['lambda', 'NODE', 'AWS Lambda'],
      ['s3', 'SERVICE', 'Amazon S3'],
      ['dynamodb', 'SYSTEM_SOFTWARE', 'Amazon DynamoDB'],
      ['orders-api', 'ARTIFACT', 'orders-api.zip'],
    ];
    const byId = (a: [string, string, string], b: [string, string, string]) => a[0].localeCompare(b[0]);
    const elements = model.elements
      .map((e: { id: string; type: string; name: string }) => [e.id, e.type, e.name] as [string, string, string])
      .sort(byId);
    expect(elements).toEqual([...expectedElements].sort(byId));
    expect(model.relations).toHaveLength(6);
    const elementIds = new Set(model.elements.map((e: { id: string }) => e.id));
    for (const relation of model.relations) {
      expect(relation.label ?? relation.name).toBeTruthy();
      expect(elementIds.has(relation.source)).toBe(true);
      expect(elementIds.has(relation.target)).toBe(true);
    }
    expect(model.views.length).toBeGreaterThanOrEqual(3);
    // English-only: no Cyrillic, no CJK anywhere in names, labels or pages.
    const nonLatin = /[\u0400-\u04FF\u4E00-\u9FFF]/;
    const modelText = JSON.stringify(model);
    expect(nonLatin.test(modelText)).toBe(false);
    for (const page of ['index.md', 'overview.md']) {
      const text = readFileSync(join(fixtureDir, 'pages', page), 'utf8');
      expect(nonLatin.test(text)).toBe(false);
      expect(text.length).toBeGreaterThan(0);
    }
    // The model passes the validation of the model CLI.
    const res = run(
      'bun',
      [join('packages', 'arch-cli', 'src', 'cli.ts'), 'validate:archjson', join('tools', 'fixtures', 'demo-workspace', 'archjson', 'serverless-web-app.archjson')],
      repoRoot,
    );
    expect(res.status).toBe(0);
  });
});

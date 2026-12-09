// SPDX-License-Identifier: AGPL-3.0-only
/**
 * [lw-chg-017-agent-docs-and-conformance/AC-6] `--json` output of
 * validate:archjson, render:fixture, export:markdown and export:diagram-doc:
 * exactly one JSON object on stdout per run, `ok` plus the documented
 * command-specific fields on success, `{ ok: false, errors: [...] }` on
 * failure; the exit code still signals failure.
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const CHANGE = 'lw-chg-017-agent-docs-and-conformance';

type Run = { code: number; stdout: string; stderr: string };

function run(script: string, args: string[]): Run {
  // vitest workers run on node, so spawn bun explicitly (the CLI is bun-only).
  const r = spawnSync('bun', [join(REPO_ROOT, 'packages/arch-cli/src/commands', script), ...args], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, LD_LIBRARY_PATH: '' },
  });
  return { code: r.status ?? 1, stdout: r.stdout, stderr: r.stderr };
}

/** One JSON object per run: stdout is a single line that parses. */
function parseOneJson(stdout: string): Record<string, unknown> {
  const lines = stdout.trim().split('\n');
  expect(lines, 'stdout must be exactly one line').toHaveLength(1);
  return JSON.parse(lines[0]!) as Record<string, unknown>;
}

describe(`${CHANGE} --json output`, () => {
  it(`[${CHANGE}/AC-6] validate:archjson --json prints one JSON object with ok and path; a broken document fails with the error shape`, async () => {
    const okRun = run('validate-archjson.ts', ['--json', 'tools/fixtures/conformance/conformance.archjson']);
    expect(okRun.code).toBe(0);
    const okJson = parseOneJson(okRun.stdout);
    expect(okJson.ok).toBe(true);
    expect(String(okJson.path)).toContain('tools/fixtures/conformance/conformance.archjson');

    const badRun = run('validate-archjson.ts', ['--json', 'tools/fixtures/arch-diagram/broken-link.archjson']);
    expect(badRun.code).toBe(1);
    const badJson = parseOneJson(badRun.stdout);
    expect(badJson.ok).toBe(false);
    const errors = badJson.errors as { code: string; message: string }[];
    expect(errors).toHaveLength(1);
    expect(errors[0]!.code).toBe('INVALID_ARCH_PROJECT');
    expect(errors[0]!.message.length).toBeGreaterThan(0);
  });

  it(`[${CHANGE}/AC-6] render:fixture --json prints ok, input, out, viewId, bytes and sha256 and writes the PNG`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-017-json-'));
    const out = join(dir, 'view.png');
    const r = run('render-fixture.ts', ['--json', '--input', 'tools/fixtures/arch-diagram/minimal.archjson', '--out', out, '--view', 'default']);
    expect(r.code).toBe(0);
    const j = parseOneJson(r.stdout);
    expect(j.ok).toBe(true);
    expect(String(j.input)).toContain('minimal.archjson');
    expect(j.out).toBe(out);
    expect(j.viewId).toBe('default');
    expect(typeof j.bytes).toBe('number');
    expect(j.bytes as number).toBeGreaterThan(8);
    expect(String(j.sha256)).toMatch(/^sha256:[0-9a-f]{64}$/);
    const written = await stat(out);
    expect(written.size).toBe(j.bytes);
  });

  it(`[${CHANGE}/AC-6] export:markdown --json prints ok, input, out, bytes and png with --with-png`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-017-json-'));
    const out = join(dir, 'doc.md');
    const r = run('export-markdown.ts', ['--json', '--input', 'tools/fixtures/arch-diagram/minimal.archjson', '--out', out, '--with-png']);
    expect(r.code).toBe(0);
    const j = parseOneJson(r.stdout);
    expect(j.ok).toBe(true);
    expect(String(j.input)).toContain('minimal.archjson');
    expect(j.out).toBe(out);
    expect(j.bytes as number).toBeGreaterThan(0);
    expect(String(j.png)).toBe(join(dir, 'doc.png'));
    await stat(j.png as string);
    const md = await readFile(out, 'utf8');
    expect(md.length).toBe(j.bytes);
  });

  it(`[${CHANGE}/AC-6] export:diagram-doc --json prints ok, input, out, png and bytes`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-017-json-'));
    const out = join(dir, 'doc.md');
    const png = join(dir, 'doc.png');
    const r = run('export-diagram-doc.ts', ['--json', '--input', 'tools/fixtures/arch-diagram/minimal.archjson', '--out', out, '--png', png]);
    expect(r.code).toBe(0);
    const j = parseOneJson(r.stdout);
    expect(j.ok).toBe(true);
    expect(j.out).toBe(out);
    expect(j.png).toBe(png);
    expect(j.bytes as number).toBeGreaterThan(0);
    await stat(out);
    await stat(png);
  });
});

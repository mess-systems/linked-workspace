#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Draft release notes for a milestone, grouped by requirement id.
 *
 * Usage:
 *   bun run release:notes -- --milestone v0.2.0 [--out RELEASE-NOTES-v0.2.0.md]
 *   bun run release:notes -- --milestone v0.2.0 --input prs.json   # offline, same shape as gh output
 *
 * Reads merged pull requests with the GitHub CLI (`gh`, signed in). Prints to stdout unless --out is given.
 * The output is a draft for a person; publishing the GitHub Release is a manual step.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { renderReleaseNotes, type PullRequest } from './release-notes-lib.js';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const milestone = arg('--milestone');
if (!milestone) {
  console.error('release-notes: --milestone <name> is required, for example --milestone v0.2.0');
  process.exit(2);
}

let prs: PullRequest[];
const input = arg('--input');
if (input) {
  prs = JSON.parse(readFileSync(input, 'utf8')) as PullRequest[];
} else {
  const repo = arg('--repo');
  const res = spawnSync(
    'gh',
    [
      'pr', 'list',
      ...(repo ? ['--repo', repo] : []),
      '--state', 'merged',
      '--search', `milestone:"${milestone}"`,
      '--limit', '500',
      '--json', 'number,title,url,body,labels',
    ],
    { encoding: 'utf8' },
  );
  if (res.status !== 0) {
    console.error(`release-notes: gh failed: ${res.stderr.trim() || 'no output'}`);
    process.exit(1);
  }
  prs = JSON.parse(res.stdout) as PullRequest[];
}

const text = renderReleaseNotes(milestone, prs);
const out = arg('--out');
if (out) {
  writeFileSync(out, text);
  console.log(`release-notes: wrote ${out} (${prs.length} pull requests)`);
} else {
  process.stdout.write(text);
}

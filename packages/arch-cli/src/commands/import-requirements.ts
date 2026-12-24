// SPDX-License-Identifier: AGPL-3.0-only
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { readRequirements } from '@linked-workspace/arch-import';
import { submit } from './submit.js';

async function main() {
  const options = { type: 'string' } as const;
  const { values: { root, profile, bind, adoption, server, model, ref } } = parseArgs({
    args: process.argv.slice(2).filter(arg => arg !== '--'),
    options: { root: options, profile: options, bind: options, adoption: options, server: options, model: options, ref: options },
  });
  if (!root || !profile || !bind || !server || !model) throw new Error('Expected --root --profile --bind --server --model');
  const files = new Map<string, string>();
  for (const pattern of ['catalog/*/T-*.md', 'profiles/sets/*.yaml', 'profiles/classes/*.yaml']) {
    for await (const path of new Bun.Glob(pattern).scan({ cwd: root, onlyFiles: true })) {
      files.set(path, await readFile(join(root, path), 'utf8'));
    }
  }
  const input = readRequirements(files, profile, bind.split(','), adoption ? await readFile(adoption, 'utf8') : undefined, ref);
  await submit(server, model, 'Import requirement module ' + profile, input);
}

main().catch(error => {
  console.error(error instanceof Error && error.name === 'Error' ? error.message : 'Invalid requirements package or server response');
  process.exitCode = 1;
});

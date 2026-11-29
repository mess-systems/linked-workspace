// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';
import { loadArchProject } from '@linked-workspace/arch-core';
import { extractTarget, resolveTargetInput } from '../target.js';

const USAGE =
  'Usage: bun packages/arch-cli/src/commands/validate-archjson.ts [--target <name>] <file.archjson>';

try {
  const { target, rest } = extractTarget(process.argv.slice(2));
  const path = rest[0];
  if (!path) {
    console.error(USAGE);
    process.exit(1);
  }
  const resolved = resolveTargetInput(path, target);
  loadArchProject(readFileSync(resolved, 'utf8'));
  console.log('OK:', resolved);
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}

// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';
import { loadArchProject } from '@linked-workspace/arch-core';
import { extractTarget, resolveTargetInput } from '../target.js';
import { emitJson, jsonFailure, takeJsonFlag } from './cli-json.js';

const USAGE =
  'Usage: bun packages/arch-cli/src/commands/validate-archjson.ts [--target <name>] [--json] <file.archjson>';

const { json, rest: argv } = takeJsonFlag(process.argv.slice(2));

try {
  const { target, rest } = extractTarget(argv);
  const path = rest[0];
  if (!path) {
    if (json) jsonFailure(Object.assign(new Error(USAGE), { code: 'VALIDATION_FAILED' }));
    console.error(USAGE);
    process.exit(1);
  }
  const resolved = resolveTargetInput(path, target);
  let raw: string;
  try {
    raw = readFileSync(resolved, 'utf8');
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    throw Object.assign(new Error(`Cannot read ${resolved}: ${err.message}`), { code: err.code === 'ENOENT' ? 'NOT_FOUND' : 'VALIDATION_FAILED' });
  }
  loadArchProject(raw);
  if (json) {
    emitJson({ ok: true, path: resolved });
  } else {
    console.log('OK:', resolved);
  }
} catch (e) {
  if (json) jsonFailure(e);
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}

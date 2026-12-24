// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-034 Pillar 3 (AC-9): mess-arch ingest CLI entrypoint.
 *
 * Usage: mess-arch ingest -- --adapter <compose|k8s|lineage> --input <path>
 *   [--model <file>] --out <proposal.json> | --model <id> --server <url>
 *
 * Reads an infrastructure/lineage artifact via the named IngestAdapter,
 * computes a delta against the target model (if provided), and writes a
 * Proposal JSON payload. Read-only with respect to the canonical model.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { loadArchProject } from '@linked-workspace/arch-core';
import { getAdapter, listAdapters } from '../ingest/registry.js';
import { submit } from './submit.js';
import { computeDelta, mergeIngest } from '../ingest/runner.js';

function parseArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--') continue;
    if (argv[i]!.startsWith('--')) {
      const key = argv[i]!.slice(2);
      const val = argv[i + 1];
      if (val && !val.startsWith('--')) {
        args[key] = val;
        i++;
      } else {
        args[key] = 'true';
      }
    }
  }
  return args;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const adapterName = args.adapter;
  const input = args.input;
  const out = args.out;
  const modelPath = args.model;

  if (!adapterName || !input || (!out && !args.server) || (args.server && !modelPath)) {
    console.error('Usage: mess-arch ingest -- --adapter <compose|k8s|lineage> --input <path> [--model <file>] --out <proposal.json> | --model <id> --server <url>');
    console.error(`Available adapters: ${listAdapters().join(', ')}`);
    process.exit(1);
  }

  const adapter = getAdapter(adapterName);
  if (!adapter) {
    console.error(`Unknown adapter: ${adapterName}. Available: ${listAdapters().join(', ')}`);
    process.exit(1);
  }

  const result = await adapter.read(resolve(input));

  if (args.server) {
    // Remote proposals must never carry the local absolute path.
    for (const el of result.elements) {
      for (const ref of el.externalRefs) {
        if (ref.url.startsWith('file:')) ref.url = 'file:' + encodeURIComponent(basename(input));
      }
      for (const entry of el.evidence) entry.artifact = basename(entry.artifact);
    }
    await submit(args.server, modelPath, 'Ingest ' + adapterName, project => mergeIngest(project, result));
    return;
  }
  let existing = null;
  if (modelPath) {
    try {
      existing = loadArchProject(await readFile(resolve(modelPath), 'utf8'));
    } catch {
      console.error(`Warning: could not read model at ${modelPath}; treating as initial build.`);
    }
  }

  const delta = computeDelta(result, existing);

  const proposal = {
    kind: 'ingest',
    adapter: adapterName,
    input,
    generatedAt: new Date().toISOString(),
    delta: {
      addedElements: delta.addedElements.length,
      updatedElements: delta.updatedElements.length,
      addedRelations: delta.addedRelations.length,
      unchangedCount: delta.unchangedCount,
    },
    elements: delta.addedElements,
    updatedElements: delta.updatedElements,
    relations: delta.addedRelations,
  };

  await writeFile(resolve(out), JSON.stringify(proposal, null, 2) + '\n', 'utf8');
  console.log(`Ingest proposal written to ${out}`);
  console.log(`  added: ${delta.addedElements.length} elements, ${delta.addedRelations.length} relations`);
  console.log(`  updated: ${delta.updatedElements.length} elements`);
  console.log(`  unchanged: ${delta.unchangedCount}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

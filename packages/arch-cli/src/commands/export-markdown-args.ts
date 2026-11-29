// SPDX-License-Identifier: AGPL-3.0-only
import { resolve } from 'node:path';

const USAGE =
  'Usage: bun run export:markdown -- [--target <name>] --input <file.archjson> --out <file.md> [--with-png] [--view <id>] (or: --input <file.archjson> <file.md>)';

export type MarkdownExportArgsOptions = {
  /** Resolve the input path (e.g. against a target's archjsonDir). Defaults to `resolve`. */
  resolveInput?: (path: string) => string;
  /** Resolve the output path (e.g. against a target's outDir). Defaults to `resolve`. */
  resolveOut?: (path: string) => string;
  /** Default output path derived from the resolved input when no output is given. */
  defaultOutFor?: (resolvedInput: string) => string;
};

/**
 * Parses argv for the markdown export CLI.
 * Output may be `--out <path>` or a single positional argument (e.g. after `--input`).
 * `--view` limits export to one diagram view; omit on multi-view projects to emit every view.
 */
export function parseMarkdownExportArgs(
  argv: string[],
  opts: MarkdownExportArgsOptions = {},
): {
  input: string;
  out: string;
  withPng: boolean;
  viewId?: string;
} {
  let input: string | undefined;
  let out: string | undefined;
  let withPng = false;
  let viewId: string | undefined;
  const positional: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--view') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--') || v === '-') {
        throw new Error(`${USAGE}\nMissing value for --view.`);
      }
      viewId = argv[++i];
      continue;
    }
    if (a === '--with-png') {
      withPng = true;
      continue;
    }
    if (a === '--input') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--') || v === '-') {
        throw new Error(`${USAGE}\nMissing value for --input.`);
      }
      input = argv[++i];
      continue;
    }
    if (a === '--out') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--') || v === '-') {
        throw new Error(`${USAGE}\nMissing value for --out.`);
      }
      out = argv[++i];
      continue;
    }
    if (a.startsWith('-')) {
      throw new Error(`Unknown flag: ${a}. ${USAGE}`);
    }
    positional.push(a);
  }

  if (!input) {
    throw new Error(USAGE);
  }

  const resolveInput = opts.resolveInput ?? resolve;
  const resolveOut = opts.resolveOut ?? resolve;
  const resolvedInput = resolveInput(input);

  if (!out) {
    if (positional.length === 1) {
      out = positional[0];
    } else if (positional.length === 0 && opts.defaultOutFor) {
      return { input: resolvedInput, out: opts.defaultOutFor(resolvedInput), withPng, viewId };
    } else if (positional.length === 0) {
      throw new Error(`${USAGE}\nProvide --out <file.md> or one positional output path.`);
    } else {
      throw new Error(
        'Too many positional arguments; use --out <file.md> for the output path.',
      );
    }
  } else if (positional.length > 0) {
    throw new Error(`Unexpected extra argument(s): ${positional.join(' ')}`);
  }

  return { input: resolvedInput, out: resolveOut(out!), withPng, viewId };
}

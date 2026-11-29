// SPDX-License-Identifier: AGPL-3.0-only
import { dirname, relative, resolve } from 'node:path';

/**
 * Markdown-safe relative href from the output `.md` file to the PNG file.
 * Uses forward slashes so links work on Windows viewers too.
 */
export function markdownRelativeImageHref(outMdAbsolutePath: string, pngAbsolutePath: string): string {
  const resolvedOut = resolve(outMdAbsolutePath);
  const resolvedPng = resolve(pngAbsolutePath);
  if (resolvedPng === resolvedOut) {
    throw new Error('PNG path resolves to the same file path as the Markdown output');
  }
  const rel = relative(dirname(resolvedOut), resolvedPng).split('\\').join('/');
  if (rel === '') {
    throw new Error('PNG path resolves to the same file path as the Markdown output');
  }
  return rel;
}

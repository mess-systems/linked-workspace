// SPDX-License-Identifier: AGPL-3.0-only
/** Insert diagram image after the leading H1 and blank line, before the rest of `renderDiagramMarkdown` output. */
export function prependDiagramImageAfterTitle(fullMarkdown: string, imageHref: string): string {
  const m = fullMarkdown.match(/^(#\s+[^\n]+)\n\n([\s\S]*)$/);
  if (m) {
    return `${m[1]}\n\n![Architecture diagram](${imageHref})\n\n---\n\n${m[2]}`;
  }
  return `![Architecture diagram](${imageHref})\n\n---\n\n${fullMarkdown}`;
}

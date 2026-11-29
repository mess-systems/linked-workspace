// SPDX-License-Identifier: AGPL-3.0-only
/** Lightpanda may exit 0 while dumping this pseudo-markdown on navigation failure. */
export function markdownLooksLikeLightpandaNavigationFailure(text: string): boolean {
  const t = text.trimStart();
  return (
    t.startsWith('# Navigation failed') ||
    t.includes('OperationTimedOut') ||
    t.includes('OperationTimedout')
  );
}

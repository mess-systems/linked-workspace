// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Format check for acceptance scenarios in OpenSpec delta specs.
 *
 * Rules, per change under openspec/changes/<name>/specs/<capability>/spec.md:
 * - every scenario heading is "#### Scenario: AC-<n> <title>" with a unique n inside the change;
 * - every scenario has at least one WHEN bullet and one THEN bullet;
 * - a change has at least one scenario.
 */

export interface Scenario {
  heading: string;
  /** AC number, or null when the heading carries no id. */
  id: number | null;
  hasWhen: boolean;
  hasThen: boolean;
}

export function parseScenarios(markdown: string): Scenario[] {
  const lines = markdown.split('\n');
  const out: Scenario[] = [];
  let current: Scenario | null = null;
  for (const line of lines) {
    const h = /^####\s+Scenario:\s*(.*)$/.exec(line);
    if (h) {
      const idMatch = /^AC-(\d+)\s+\S/.exec(h[1]!.trim());
      current = { heading: h[1]!.trim(), id: idMatch ? Number(idMatch[1]) : null, hasWhen: false, hasThen: false };
      out.push(current);
      continue;
    }
    if (/^#{1,4}\s/.test(line)) {
      current = null;
      continue;
    }
    if (!current) continue;
    if (/^\s*[-*]\s+\*\*WHEN\*\*/.test(line)) current.hasWhen = true;
    if (/^\s*[-*]\s+\*\*THEN\*\*/.test(line)) current.hasThen = true;
  }
  return out;
}

export function checkChange(name: string, specs: Record<string, string>): string[] {
  const problems: string[] = [];
  const seen = new Map<number, string>();
  let total = 0;
  for (const [file, text] of Object.entries(specs)) {
    for (const s of parseScenarios(text)) {
      total += 1;
      const where = `${name} (${file}) "${s.heading}"`;
      if (s.id === null) {
        problems.push(`${where}: heading must start with "AC-<n> " (stable acceptance id)`);
      } else if (seen.has(s.id)) {
        problems.push(`${where}: AC-${s.id} is already used by "${seen.get(s.id)}"`);
      } else {
        seen.set(s.id, s.heading);
      }
      if (!s.hasWhen) problems.push(`${where}: missing a "- **WHEN** ..." bullet`);
      if (!s.hasThen) problems.push(`${where}: missing a "- **THEN** ..." bullet`);
    }
  }
  if (total === 0) problems.push(`${name}: no scenarios`);
  return problems;
}

/**
 * Proposal-only drafts (Status: proposed, no spec deltas, no tasks.md) are
 * skipped by check:acceptance. Status comes from proposal.md Traceability
 * (same source as plan-next). Specs and tasks arrive after approval (ADR-016).
 */
export function isProposalOnlyExempt(
  status: string | null | undefined,
  hasSpecDeltas: boolean,
  hasTasks: boolean,
): boolean {
  return status === 'proposed' && !hasSpecDeltas && !hasTasks;
}

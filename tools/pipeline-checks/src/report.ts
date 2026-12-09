/**
 * Structure check for the coding agent's final report (AGENT-REPORT-<change>.md, the pull request body).
 * It checks that the report is complete and honest in form: sections present, template hints removed,
 * scenario checkboxes left to the reviewer, every item has a status, a stale todo cannot hide in the table, and the
 * friction log (the detours of the run) is filled or says "none".
 */
import { readFileSync } from 'node:fs';

const REQUIRED_HEADINGS = ['## Change', '## How to verify', '### Acceptance scenarios', '## Checks run', '## Deviations from the spec', '## Known limitations and follow-ups', '## Friction log', '## Implementation items'];
const STATUSES = new Set(['done', 'partial', 'blocked']);

export function checkReport(text: string): string[] {
  const problems: string[] = [];
  for (const h of REQUIRED_HEADINGS) if (!text.includes(`\n${h}`) && !text.startsWith(h)) problems.push(`missing section "${h}"`);
  if (/<!--/.test(text)) problems.push('template comments (<!-- ... -->) must be removed');
  if (/\bAC-n\b|<change-name>|<branch>/.test(text)) problems.push('template placeholders are still present (AC-n, <change-name> or <branch>)');

  const scenarios = text.split(/^### Acceptance scenarios\s*$/m)[1]?.split(/^## /m)[0] ?? '';
  if (/^\s*-\s*\[[xX]\]/m.test(scenarios)) problems.push('scenario checkboxes must stay unticked: the reviewer ticks them');
  if (!/^\s*-\s*\[ \]\s*\*\*[^*]+\/AC-\d+\*\*/m.test(scenarios)) problems.push('no acceptance scenario entry found (expected "- [ ] **<change>/AC-1** ...")');

  const friction = text.split(/^## Friction log\s*$/m)[1]?.split(/^## /m)[0];
  if (friction !== undefined) {
    const frictionRows = friction.split('\n').filter((l) => /^\|/.test(l) && !/^\|\s*-/.test(l) && !/^\|\s*Detour\b/i.test(l));
    if (frictionRows.length === 0 && !/^\s*none\b/im.test(friction)) problems.push('Friction log is empty: list each detour in the table, or write "none"');
    for (const row of frictionRows) {
      const cells = row.split('|').slice(1, -1).map((c) => c.trim());
      if (cells.length < 4 || cells.slice(0, 4).some((c) => c === '')) problems.push(`Friction log row "${cells[0] ?? '?'}": give what broke, the time lost, the cause and the guardrail that would prevent it`);
    }
  }

  const checks = text.split(/^## Checks run\s*$/m)[1]?.split(/^## /m)[0];
  if (checks !== undefined) {
    if (!/check:all/i.test(checks)) {
      problems.push('Checks run must list check:all (the full gate), not a subset of checks');
    } else if (!/check:all[^\n]*(exit\s*=?\s*0|=\s*0|\bpass\b|\bok\b|\bgreen\b)/i.test(checks)) {
      problems.push('Checks run: the check:all line needs its result (exit 0 / pass), a subset claimed green is not acceptance');
    }
  }

  const items = text.split(/^## Implementation items\s*$/m)[1] ?? '';
  const rows = items.split('\n').filter((l) => /^\|/.test(l) && !/^\|\s*-/.test(l) && !/^\|\s*Item\s*\|/i.test(l));
  if (rows.length === 0) problems.push('the implementation items table has no rows');
  for (const row of rows) {
    const cells = row.split('|').slice(1, -1).map((c) => c.trim());
    const status = (cells[3] ?? '').toLowerCase();
    if (!STATUSES.has(status)) problems.push(`item "${cells[0] ?? '?'}": status must be done, partial or blocked (is "${cells[3] ?? ''}")`);
    if ((status === 'partial' || status === 'blocked') && (cells[4] ?? '') === '') problems.push(`item "${cells[0] ?? '?'}": ${status} needs a reason in Notes`);
  }
  return problems;
}

export function runReport(path: string): string[] {
  return checkReport(readFileSync(path, 'utf8'));
}

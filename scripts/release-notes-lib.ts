// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Draft release notes for a milestone: merged pull requests grouped by requirement id.
 *
 * A pull request names its requirements in the body ("Requirements: LW-FR-EDT-009") and carries one
 * type label. The categories below must match .github/release.yml (a test checks that).
 */

export interface PullRequest {
  number: number;
  title: string;
  url: string;
  body: string;
  labels: Array<{ name: string }>;
}

export interface Category {
  title: string;
  labels: string[];
}

/** Order matters: the first matching category wins. Labels also appear in .github/release.yml. */
export const CATEGORIES: readonly Category[] = [
  { title: 'Breaking changes', labels: ['breaking'] },
  { title: 'Features', labels: ['feature', 'enhancement'] },
  { title: 'Fixes', labels: ['fix', 'bug'] },
  { title: 'Documentation', labels: ['docs', 'documentation'] },
  { title: 'CI and maintenance', labels: ['ci', 'chore', 'dependencies'] },
];

export const OTHER_TITLE = 'Other changes';
export const SKIP_LABEL = 'skip-release-notes';

const REQUIREMENT_ID = /\bLW-(?:FR|NFR)-[A-Z]+-\d{3}\b/g;

/** Requirement ids named in a pull request body. HTML comments (template hints) are ignored. */
export function requirementIds(body: string): string[] {
  const text = body.replace(/<!--[\s\S]*?-->/g, '');
  return [...new Set(text.match(REQUIREMENT_ID) ?? [])].sort();
}

export function categoryOf(pr: PullRequest): string {
  const names = new Set(pr.labels.map((l) => l.name));
  for (const c of CATEGORIES) if (c.labels.some((l) => names.has(l))) return c.title;
  return OTHER_TITLE;
}

function line(pr: PullRequest): string {
  return `- ${pr.title} ([#${pr.number}](${pr.url}))`;
}

export function renderReleaseNotes(milestone: string, prs: PullRequest[]): string {
  const included = prs.filter((p) => !p.labels.some((l) => l.name === SKIP_LABEL)).sort((a, b) => a.number - b.number);
  const byRequirement = new Map<string, PullRequest[]>();
  const withoutRequirement: PullRequest[] = [];
  for (const pr of included) {
    const ids = requirementIds(pr.body);
    if (ids.length === 0) withoutRequirement.push(pr);
    for (const id of ids) byRequirement.set(id, [...(byRequirement.get(id) ?? []), pr]);
  }

  const out: string[] = [];
  out.push(`# Release notes ${milestone} (draft)`, '');
  out.push(
    `Generated from ${included.length} merged pull request${included.length === 1 ? '' : 's'} in milestone ${milestone}. Edit before you publish the GitHub Release.`,
    '',
  );

  out.push('## By requirement', '');
  if (byRequirement.size === 0) out.push('No pull request names a requirement id.', '');
  for (const id of [...byRequirement.keys()].sort()) {
    out.push(`### ${id}`, '');
    for (const pr of byRequirement.get(id)!) out.push(`${line(pr)} (${categoryOf(pr)})`);
    out.push('');
  }

  out.push('## Without a requirement id', '');
  if (withoutRequirement.length === 0) out.push('None.', '');
  else {
    const titles = [...CATEGORIES.map((c) => c.title), OTHER_TITLE];
    for (const title of titles) {
      const group = withoutRequirement.filter((p) => categoryOf(p) === title);
      if (group.length === 0) continue;
      out.push(`### ${title}`, '');
      for (const pr of group) out.push(line(pr));
      out.push('');
    }
  }

  const unlabelled = included.filter((p) => categoryOf(p) === OTHER_TITLE);
  if (unlabelled.length > 0) {
    out.push('## To check before publishing', '');
    out.push(`Pull requests without a type label: ${unlabelled.map((p) => `#${p.number}`).join(', ')}.`, '');
  }
  return `${out.join('\n').trimEnd()}\n`;
}

// SPDX-License-Identifier: AGPL-3.0-only
/**
 * C-05: live CIDR highlight on the canvas. Pure selection -> related-ids
 * logic, reusing cloud-rules.ts. Given the selected arch element that carries
 * `properties["cloud.cidr"]`:
 *  - a subnet highlights itself, its enclosing network (nearest composition
 *    ancestor with a CIDR, possibly through zones) and the sibling subnets of
 *    that network (all CIDR elements contained in the network CIDR);
 *  - a network highlights itself and its subnets (contained CIDR elements);
 *  - any overlapping pair is flagged `overlap` (rendered with the danger
 *    token instead of the selection token); a subnet not contained in its
 *    network flags the parent.
 */
import type { ArchProject } from '@linked-workspace/arch-core';
import { cidrContains, cidrOverlaps, parseCidr, type Cidr } from './cloud-rules.js';

export type CidrHighlightTarget = {
  elementId: string;
  kind: 'self' | 'parent' | 'sibling' | 'child';
  overlap: boolean;
};

export type CidrHighlight = {
  selectedId: string;
  cidr: string;
  targets: CidrHighlightTarget[];
  overlap: boolean;
};

function cidrOf(project: ArchProject, id: string): string | undefined {
  const raw = project.elements.find((e) => e.id === id)?.properties?.['cloud.cidr'];
  return typeof raw === 'string' ? raw : undefined;
}

function tryParse(raw: string | undefined): Cidr | null {
  if (!raw) return null;
  try {
    return parseCidr(raw);
  } catch {
    return null;
  }
}

/** Nearest composition ancestor (walking up through zones etc.) that has a CIDR. */
function cidrAncestor(project: ArchProject, id: string): string | undefined {
  const seen = new Set<string>([id]);
  let frontier = [id];
  while (frontier.length) {
    const next: string[] = [];
    for (const cur of frontier) {
      for (const rel of project.relations) {
        if (rel.type === 'COMPOSITION' && rel.target === cur && !seen.has(rel.source)) {
          seen.add(rel.source);
          if (cidrOf(project, rel.source) !== undefined) return rel.source;
          next.push(rel.source);
        }
      }
    }
    frontier = next;
  }
  return undefined;
}

/** Related grouping frames for the selected element, or null if it has no CIDR. */
export function cidrHighlightFor(
  project: ArchProject,
  selectedArchId: string | null | undefined,
): CidrHighlight | null {
  if (!selectedArchId) return null;
  const cidr = cidrOf(project, selectedArchId);
  const self = tryParse(cidr);
  if (!cidr || !self) return null;

  const targets: CidrHighlightTarget[] = [{ elementId: selectedArchId, kind: 'self', overlap: false }];
  let overlap = false;

  const parentId = cidrAncestor(project, selectedArchId);
  const parent = parentId ? tryParse(cidrOf(project, parentId)) : null;

  // All other CIDR elements inside the enclosing network are sibling subnets;
  // all CIDR elements inside the selected CIDR are its subnets.
  const anchor = parent && parentId ? { id: parentId, cidr: parent } : { id: selectedArchId, cidr: self };
  const related = project.elements
    .filter((e) => e.id !== selectedArchId && cidrOf(project, e.id) !== undefined)
    .map((e) => ({ id: e.id, cidr: tryParse(cidrOf(project, e.id)) }))
    .filter((e): e is { id: string; cidr: Cidr } => e.cidr !== null);

  if (parent && parentId) {
    const outside = !cidrContains(parent, self);
    if (outside) overlap = true;
    targets.push({ elementId: parentId, kind: 'parent', overlap: outside });
    for (const e of related) {
      if (e.id === parentId) continue; // the network itself is not a sibling
      if (!cidrContains(parent, e.cidr)) continue;
      const ov = cidrOverlaps(self, e.cidr);
      if (ov) overlap = true;
      targets.push({ elementId: e.id, kind: 'sibling', overlap: ov });
    }
  } else {
    // Selected is a network (or a root CIDR): highlight contained subnets.
    const children = related.filter((e) => cidrContains(self, e.cidr));
    children.forEach((e, i) => {
      const ov = children.some((o, j) => j !== i && cidrOverlaps(e.cidr, o.cidr));
      if (ov) overlap = true;
      targets.push({ elementId: e.id, kind: 'child', overlap: ov });
    });
  }

  return { selectedId: selectedArchId, cidr, targets, overlap };
}

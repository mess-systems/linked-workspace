// SPDX-License-Identifier: AGPL-3.0-only
/**
 * L-10: neutral-cloud architecture rules. Pure functions, no UI — unit-tested.
 *
 * Rules:
 *  - nesting: a subnet may only be composed into a network, a VM only into a
 *    subnet, a zone only into a region;
 *  - the Internet Gateway must be ASSIGNMENT-attached to a network (not a subnet);
 *  - sibling subnets of the same network must not have overlapping CIDRs;
 *  - every subnet CIDR must be contained in its parent network CIDR.
 */
import type { ArchProject } from '@linked-workspace/arch-core';

export type CloudRuleViolation = {
  code: 'nesting' | 'igw-assignment' | 'cidr-overlap' | 'cidr-outside-network' | 'cidr-invalid';
  elementId: string;
  message: string;
};

export type Cidr = { network: number; prefix: number };

/** Parse "10.0.0.0/16" into numeric network + prefix. Throws on invalid input. */
export function parseCidr(cidr: string): Cidr {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.exec(cidr.trim());
  if (!m) throw new Error(`Invalid CIDR: ${cidr}`);
  const octets = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  const prefix = Number(m[5]);
  if (octets.some((o) => o > 255) || prefix > 32) throw new Error(`Invalid CIDR: ${cidr}`);
  const network =
    ((octets[0]! << 24) | (octets[1]! << 16) | (octets[2]! << 8) | octets[3]!) >>> 0;
  return { network: network & maskOf(prefix), prefix };
}

function maskOf(prefix: number): number {
  return prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
}

export function cidrContains(outer: Cidr, inner: Cidr): boolean {
  if (inner.prefix < outer.prefix) return false;
  const outerMask = maskOf(outer.prefix);
  return (inner.network & outerMask) === outer.network;
}

export function cidrOverlaps(a: Cidr, b: Cidr): boolean {
  const prefix = Math.min(a.prefix, b.prefix);
  const mask = maskOf(prefix);
  return (a.network & mask) === (b.network & mask);
}

function cloudKind(project: ArchProject, id: string): string | undefined {
  const el = project.elements.find((e) => e.id === id);
  const kind = el?.properties?.['cloud.kind'];
  return typeof kind === 'string' ? kind : undefined;
}

/** Parent of an element via COMPOSITION (container --COMPOSITION--> child). */
function compositionParents(project: ArchProject): Map<string, string[]> {
  const parents = new Map<string, string[]>();
  for (const rel of project.relations) {
    if (rel.type !== 'COMPOSITION') continue;
    const arr = parents.get(rel.target) ?? [];
    arr.push(rel.source);
    parents.set(rel.target, arr);
  }
  return parents;
}

export function validateCloudProject(project: ArchProject): CloudRuleViolation[] {
  const violations: CloudRuleViolation[] = [];
  const parents = compositionParents(project);

  // Nesting rules (transitive: a subnet inside a zone inside a network counts
  // as "in a network").
  const NESTING: Record<string, string> = {
    subnet: 'network',
    vm: 'subnet',
    zone: 'region',
  };
  const hasAncestorOfKind = (id: string, kind: string, seen = new Set<string>()): boolean => {
    if (seen.has(id)) return false;
    seen.add(id);
    for (const p of parents.get(id) ?? []) {
      if (cloudKind(project, p) === kind) return true;
      if (hasAncestorOfKind(p, kind, seen)) return true;
    }
    return false;
  };
  for (const el of project.elements) {
    const kind = typeof el.properties?.['cloud.kind'] === 'string' ? (el.properties['cloud.kind'] as string) : undefined;
    const required = kind ? NESTING[kind] : undefined;
    if (!required) continue;
    if (!hasAncestorOfKind(el.id, required)) {
      violations.push({
        code: 'nesting',
        elementId: el.id,
        message: `${kind} "${el.id}" must be composed into a ${required}`,
      });
    }
  }

  // IGW must be assigned to a network.
  for (const el of project.elements) {
    const kind = typeof el.properties?.['cloud.kind'] === 'string' ? (el.properties['cloud.kind'] as string) : undefined;
    if (kind !== 'internet-gateway') continue;
    const ok = project.relations.some(
      (r) => r.type === 'ASSIGNMENT' && r.source === el.id && cloudKind(project, r.target) === 'network',
    );
    if (!ok) {
      violations.push({
        code: 'igw-assignment',
        elementId: el.id,
        message: `internet gateway "${el.id}" must be assigned to a network`,
      });
    }
  }

  // CIDR rules per network.
  const elementsById = new Map(project.elements.map((e) => [e.id, e]));
  for (const el of project.elements) {
    if (cloudKind(project, el.id) !== 'network') continue;
    const netCidrRaw = el.properties?.['cloud.cidr'];
    if (typeof netCidrRaw !== 'string') continue;
    let netCidr: Cidr;
    try {
      netCidr = parseCidr(netCidrRaw);
    } catch {
      violations.push({ code: 'cidr-invalid', elementId: el.id, message: `network "${el.id}" has invalid CIDR "${netCidrRaw}"` });
      continue;
    }
    const subnets = project.relations
      .filter((r) => r.type === 'COMPOSITION' && r.source === el.id)
      .map((r) => elementsById.get(r.target))
      .filter((p): p is NonNullable<typeof p> => !!p && cloudKind(project, p.id) === 'subnet');
    const parsed: { id: string; cidr: Cidr }[] = [];
    for (const sn of subnets) {
      const raw = sn.properties?.['cloud.cidr'];
      if (typeof raw !== 'string') continue;
      let c: Cidr;
      try {
        c = parseCidr(raw);
      } catch {
        violations.push({ code: 'cidr-invalid', elementId: sn.id, message: `subnet "${sn.id}" has invalid CIDR "${raw}"` });
        continue;
      }
      if (!cidrContains(netCidr, c)) {
        violations.push({
          code: 'cidr-outside-network',
          elementId: sn.id,
          message: `subnet "${sn.id}" CIDR ${raw} is outside network "${el.id}" ${netCidrRaw}`,
        });
      }
      parsed.push({ id: sn.id, cidr: c });
    }
    for (let i = 0; i < parsed.length; i++) {
      for (let j = i + 1; j < parsed.length; j++) {
        if (cidrOverlaps(parsed[i]!.cidr, parsed[j]!.cidr)) {
          violations.push({
            code: 'cidr-overlap',
            elementId: parsed[j]!.id,
            message: `subnets "${parsed[i]!.id}" and "${parsed[j]!.id}" have overlapping CIDRs`,
          });
        }
      }
    }
  }

  return violations;
}

// SPDX-License-Identifier: AGPL-3.0-only
// C-05 unit: cidrHighlightFor related-ids + overlap flags on a small project
// shaped like the cloud template (network -> zones -> subnets).
import { describe, expect, it } from 'vitest';
import type { ArchProject } from '@linked-workspace/arch-core';
import { cidrHighlightFor } from './cidr-highlight.js';

type Spec = { net?: string; zones?: string[]; subnets: Record<string, string> };

function projectWith(spec: Spec): ArchProject {
  // network (192.0.2.0/24, RFC 5737 TEST-NET-1) -> zone-a/zone-b -> subnets.
  const elements: Record<string, unknown>[] = [
    { id: 'net', name: 'VPC', type: 'CLOUD_NETWORK', properties: { 'cloud.cidr': spec.net ?? '192.0.2.0/24', 'cloud.kind': 'network' } },
  ];
  const relations: Record<string, unknown>[] = [];
  const zones = spec.zones ?? ['zone-a', 'zone-b'];
  for (const z of zones) {
    elements.push({ id: z, name: z, type: 'CLOUD_ZONE', properties: { 'cloud.kind': 'zone' } });
    relations.push({ id: `c-${z}`, type: 'COMPOSITION', source: 'net', target: z });
  }
  const zoneOf = (subnetId: string): string => (subnetId.includes('a') ? zones[0]! : zones[zones.length - 1]!);
  for (const [id, cidr] of Object.entries(spec.subnets)) {
    elements.push({ id, name: id, type: 'CLOUD_SUBNET', properties: { 'cloud.cidr': cidr, 'cloud.kind': 'subnet' } });
    relations.push({ id: `c-${id}`, type: 'COMPOSITION', source: zoneOf(id), target: id });
  }
  return { id: 'p', name: 'p', elements, relations } as unknown as ArchProject;
}

const TEMPLATE_LIKE = {
  subnets: {
    'subnet-a-public': '192.0.2.0/26',
    'subnet-a-private': '192.0.2.64/26',
    'subnet-b-public': '192.0.2.128/26',
  },
};

describe('C-05 cidrHighlightFor', () => {
  it('selecting a subnet returns itself, the parent network and all sibling subnets, no overlap', () => {
    const h = cidrHighlightFor(projectWith(TEMPLATE_LIKE), 'subnet-a-public');
    expect(h).not.toBeNull();
    expect(h!.selectedId).toBe('subnet-a-public');
    expect(h!.cidr).toBe('192.0.2.0/26');
    expect(h!.overlap).toBe(false);
    const byId = new Map(h!.targets.map((t) => [t.elementId, t]));
    expect(byId.get('subnet-a-public')?.kind).toBe('self');
    expect(byId.get('net')?.kind).toBe('parent');
    expect(byId.get('net')?.overlap).toBe(false);
    expect(byId.get('subnet-a-private')?.kind).toBe('sibling');
    expect(byId.get('subnet-b-public')?.kind).toBe('sibling');
    expect(byId.get('subnet-b-public')?.overlap).toBe(false);
    expect(h!.targets).toHaveLength(4);
  });

  it('overlapping sibling subnets are flagged with overlap', () => {
    const p = projectWith({ subnets: { 'subnet-a-public': '192.0.2.0/25', 'subnet-a-private': '192.0.2.64/26' } });
    const h = cidrHighlightFor(p, 'subnet-a-public');
    expect(h!.overlap).toBe(true);
    expect(h!.targets.find((t) => t.elementId === 'subnet-a-private')?.overlap).toBe(true);
    expect(h!.targets.find((t) => t.elementId === 'subnet-a-public')?.overlap).toBe(false);
  });

  it('selecting a network returns its subnets; overlapping children flagged', () => {
    const h = cidrHighlightFor(projectWith(TEMPLATE_LIKE), 'net');
    expect(h).not.toBeNull();
    expect(h!.overlap).toBe(false);
    const kinds = h!.targets.map((t) => `${t.elementId}:${t.kind}`).sort();
    expect(kinds).toEqual([
      'net:self',
      'subnet-a-private:child',
      'subnet-a-public:child',
      'subnet-b-public:child',
    ]);

    const p2 = projectWith({ subnets: { 'subnet-a-public': '192.0.2.0/25', 'subnet-a-private': '192.0.2.0/26' } });
    expect(cidrHighlightFor(p2, 'net')!.overlap).toBe(true);
  });

  it('returns null for elements without a CIDR, invalid CIDR, or no selection', () => {
    const p = projectWith(TEMPLATE_LIKE);
    expect(cidrHighlightFor(p, 'zone-a')).toBeNull();
    expect(cidrHighlightFor(p, 'missing')).toBeNull();
    expect(cidrHighlightFor(projectWith({ subnets: { 'subnet-a-public': 'nope' } }), 'subnet-a-public')).toBeNull();
    expect(cidrHighlightFor(p, null)).toBeNull();
  });

  it('subnet outside the parent network flags the parent as overlap', () => {
    const p = projectWith({ subnets: { 'subnet-a-public': '198.51.100.0/24' } });
    const h = cidrHighlightFor(p, 'subnet-a-public');
    expect(h!.overlap).toBe(true);
    expect(h!.targets.find((t) => t.elementId === 'net')?.overlap).toBe(true);
  });
});

// SPDX-License-Identifier: AGPL-3.0-only
// L-10 unit tests: CIDR math, cloud rules, and the shipped template passing
// schema + rules with stable ids across locales.
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadArchProject, type ArchProject } from '@linked-workspace/arch-core';
import { cidrContains, cidrOverlaps, parseCidr, validateCloudProject } from './cloud-rules.js';

const here = dirname(fileURLToPath(import.meta.url));
const templateDir = join(here, '../../templates/cloud-web-service');

async function loadTemplate(lang: string): Promise<ArchProject> {
  const raw = await readFile(join(templateDir, `${lang}.archjson`), 'utf8');
  return loadArchProject(raw);
}

describe('L-10 parseCidr / CIDR math', () => {
  it('parses and masks correctly', () => {
    expect(parseCidr('10.0.0.0/16')).toEqual({ network: 0x0a000000, prefix: 16 });
    expect(() => parseCidr('10.0.0.0/33')).toThrow();
    expect(() => parseCidr('10.0.0/16')).toThrow();
    expect(() => parseCidr('300.0.0.0/8')).toThrow();
  });

  it('contains and overlap', () => {
    const net = parseCidr('10.0.0.0/16');
    expect(cidrContains(net, parseCidr('10.0.1.0/24'))).toBe(true);
    expect(cidrContains(net, parseCidr('10.1.0.0/24'))).toBe(false);
    expect(cidrContains(parseCidr('10.0.1.0/24'), net)).toBe(false);
    expect(cidrOverlaps(parseCidr('10.0.1.0/24'), parseCidr('10.0.1.128/25'))).toBe(true);
    expect(cidrOverlaps(parseCidr('10.0.1.0/24'), parseCidr('10.0.2.0/24'))).toBe(false);
  });
});

describe('L-10 validateCloudProject rules', () => {
  const base: ArchProject = {
    name: 't',
    elements: [
      { id: 'region', type: 'GROUPING', name: 'r', properties: { 'cloud.kind': 'region' } },
      { id: 'net', type: 'GROUPING', name: 'n', properties: { 'cloud.kind': 'network', 'cloud.cidr': '10.0.0.0/16' } },
      { id: 'sn1', type: 'GROUPING', name: 's1', properties: { 'cloud.kind': 'subnet', 'cloud.cidr': '10.0.1.0/24' } },
      { id: 'sn2', type: 'GROUPING', name: 's2', properties: { 'cloud.kind': 'subnet', 'cloud.cidr': '10.0.2.0/24' } },
      { id: 'vm1', type: 'NODE', name: 'v', properties: { 'cloud.kind': 'vm' } },
      { id: 'igw', type: 'TECHNOLOGY_SERVICE', name: 'g', properties: { 'cloud.kind': 'internet-gateway' } },
    ],
    relations: [
      { id: 'c1', type: 'COMPOSITION', source: 'region', target: 'net' },
      { id: 'c2', type: 'COMPOSITION', source: 'net', target: 'sn1' },
      { id: 'c3', type: 'COMPOSITION', source: 'net', target: 'sn2' },
      { id: 'c4', type: 'COMPOSITION', source: 'sn1', target: 'vm1' },
      { id: 'a1', type: 'ASSIGNMENT', source: 'igw', target: 'net' },
    ],
    views: [{ id: 'default', name: 'Default', viewNodes: [], viewEdges: [] }],
  };

  it('accepts a valid cloud layout', () => {
    expect(validateCloudProject(base)).toEqual([]);
  });

  it('flags a subnet outside any network', () => {
    const bad: ArchProject = {
      ...base,
      relations: base.relations.filter((r) => r.id !== 'c3'),
    };
    const v = validateCloudProject(bad);
    expect(v.some((x) => x.code === 'nesting' && x.elementId === 'sn2')).toBe(true);
  });

  it('flags a VM not composed into a subnet', () => {
    const bad: ArchProject = {
      ...base,
      relations: base.relations.filter((r) => r.id !== 'c4'),
    };
    const v = validateCloudProject(bad);
    expect(v.some((x) => x.code === 'nesting' && x.elementId === 'vm1')).toBe(true);
  });

  it('flags an IGW assigned to a subnet instead of a network', () => {
    const bad: ArchProject = {
      ...base,
      relations: [...base.relations.filter((r) => r.id !== 'a1'), { id: 'a9', type: 'ASSIGNMENT', source: 'igw', target: 'sn1' }],
    };
    const v = validateCloudProject(bad);
    expect(v.some((x) => x.code === 'igw-assignment' && x.elementId === 'igw')).toBe(true);
  });

  it('flags overlapping sibling subnets and subnet outside network CIDR', () => {
    const bad: ArchProject = {
      ...base,
      elements: base.elements.map((e) =>
        e.id === 'sn2' ? { ...e, properties: { 'cloud.kind': 'subnet', 'cloud.cidr': '10.0.1.128/25' } } : e,
      ),
    };
    const v = validateCloudProject(bad);
    expect(v.some((x) => x.code === 'cidr-overlap' && x.elementId === 'sn2')).toBe(true);

    const outside: ArchProject = {
      ...base,
      elements: base.elements.map((e) =>
        e.id === 'sn2' ? { ...e, properties: { 'cloud.kind': 'subnet', 'cloud.cidr': '192.168.0.0/24' } } : e,
      ),
    };
    const v2 = validateCloudProject(outside);
    expect(v2.some((x) => x.code === 'cidr-outside-network' && x.elementId === 'sn2')).toBe(true);
  });
});

describe('L-10 shipped cloud-web-service template', () => {
  it('passes loadArchProject (schema) in all three locales', async () => {
    for (const lang of ['en', 'ru', 'zh-CN']) {
      const p = await loadTemplate(lang);
      expect(p.elements.length).toBeGreaterThanOrEqual(35);
      expect(p.elements.length).toBeLessThanOrEqual(45);
    }
  });

  it('passes all cloud rules without violations', async () => {
    for (const lang of ['en', 'ru', 'zh-CN']) {
      expect(validateCloudProject(await loadTemplate(lang))).toEqual([]);
    }
  });

  it('has stable ids across locales and localized names', async () => {
    const en = await loadTemplate('en');
    const ru = await loadTemplate('ru');
    const zh = await loadTemplate('zh-CN');
    const ids = (p: ArchProject) => p.elements.map((e) => e.id).sort().join(',');
    expect(ids(ru)).toBe(ids(en));
    expect(ids(zh)).toBe(ids(en));
    const relIds = (p: ArchProject) => p.relations.map((r) => r.id).sort().join(',');
    expect(relIds(ru)).toBe(relIds(en));
    // Names actually differ per locale.
    const nameOf = (p: ArchProject, id: string) => p.elements.find((e) => e.id === id)?.name;
    expect(nameOf(ru, 'lb')).not.toBe(nameOf(en, 'lb'));
    expect(nameOf(zh, 'lb')).not.toBe(nameOf(en, 'lb'));
    // Structure expectations: 1 region, 1 network, 2 zones, 6 subnets.
    const kind = (p: ArchProject, id: string) => p.elements.find((e) => e.id === id)?.properties?.['cloud.kind'];
    expect(en.elements.filter((e) => e.properties?.['cloud.kind'] === 'zone')).toHaveLength(2);
    expect(en.elements.filter((e) => e.properties?.['cloud.kind'] === 'subnet')).toHaveLength(6);
    expect(kind(en, 'region')).toBe('region');
    expect(kind(en, 'network')).toBe('network');
  });
});

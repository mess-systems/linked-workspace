// SPDX-License-Identifier: AGPL-3.0-only
/**
 * L-10: neutral cloud element presets for the Library dock. Each preset maps
 * to an existing element type + tags/properties (see templates README);
 * display names are localized via `cloud.preset.<id>`.
 */
import type { ArchElementType } from '@linked-workspace/arch-core';

export type CloudPreset = {
  id: string;
  type: ArchElementType;
  tags?: string[];
  properties?: Record<string, string>;
};

export const CLOUD_PRESETS: CloudPreset[] = [
  { id: 'subnet', type: 'GROUPING', properties: { 'cloud.kind': 'subnet', 'cloud.tier': 'public' } },
  { id: 'loadBalancer', type: 'TECHNOLOGY_SERVICE', properties: { 'cloud.kind': 'load-balancer' } },
  { id: 'vm', type: 'NODE', properties: { 'cloud.kind': 'vm' } },
  { id: 'database', type: 'SYSTEM_SOFTWARE', properties: { 'cloud.kind': 'database' } },
  { id: 'natGateway', type: 'TECHNOLOGY_SERVICE', properties: { 'cloud.kind': 'nat-gateway' } },
  { id: 'internetGateway', type: 'TECHNOLOGY_SERVICE', properties: { 'cloud.kind': 'internet-gateway' } },
  { id: 'securityGroup', type: 'TECHNOLOGY_SERVICE', tags: ['cloud:security'], properties: { 'cloud.kind': 'security-group' } },
];

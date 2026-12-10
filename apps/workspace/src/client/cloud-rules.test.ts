// SPDX-License-Identifier: AGPL-3.0-only
// L-10 unit tests: CIDR math. The graph rules themselves moved to Rego
// (deploy/opa/graph_test.rego, lw-chg-022 AC-1); this file keeps the pure
// math that cidr-highlight.ts uses to paint invalid CIDRs.
import { describe, expect, it } from 'vitest';
import { cidrContains, cidrOverlaps, parseCidr } from './cloud-rules.js';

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

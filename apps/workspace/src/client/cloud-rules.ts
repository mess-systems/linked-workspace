// SPDX-License-Identifier: AGPL-3.0-only
/**
 * L-10: neutral-cloud CIDR math. Pure functions, no UI — unit-tested.
 *
 * The graph rules themselves (nesting, gateway assignment, CIDR overlap and
 * containment, catalog relations) are policy now: they live in Rego under
 * deploy/opa/graph.rego and are evaluated server-side (lw-chg-022); the
 * canvas highlight below only uses this math to paint invalid CIDRs.
 */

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

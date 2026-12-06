/**
 * Lockfile hygiene for bun.lock (text format).
 *
 * Rules:
 * - every non-workspace package either has no tarball URL (Bun's way to say "default registry") or resolves
 *   from the public registry (default https://registry.npmjs.org/) with a tarball path that matches the
 *   package name and version;
 * - every non-workspace package carries a sha512 integrity string;
 * - no other host appears anywhere in the file;
 * - against a base lockfile: the same name@version must keep the same tarball URL and the
 *   same integrity (a changed integrity for an unchanged version means a different artifact).
 */

export const PUBLIC_REGISTRY = 'https://registry.npmjs.org/';

export interface LockPackage {
  /** Key in the packages map (the install path, for example "@scope/name" or "parent/child"). */
  key: string;
  /** name@version, or name@workspace:path for workspace members. */
  ident: string;
  resolved: string | null;
  integrity: string | null;
  workspace: boolean;
}

/** Remove trailing commas outside strings, so the JSONC-like bun.lock parses as JSON. */
export function stripTrailingCommas(text: string): string {
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (ch === '\\') {
        i += 1;
        out += text[i] ?? '';
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === ',') {
      let j = i + 1;
      while (j < text.length && /\s/.test(text[j]!)) j += 1;
      if (text[j] === '}' || text[j] === ']') continue;
    }
    out += ch;
  }
  return out;
}

export function parseLockfile(text: string): LockPackage[] {
  const doc = JSON.parse(stripTrailingCommas(text)) as { packages?: Record<string, unknown[]> };
  const packages = doc.packages ?? {};
  return Object.entries(packages).map(([key, entry]) => {
    const ident = String(entry[0] ?? '');
    const workspace = ident.includes('@workspace:');
    const resolved = typeof entry[1] === 'string' && entry[1] !== '' ? entry[1] : null;
    const last = entry[entry.length - 1];
    const integrity = typeof last === 'string' && last.startsWith('sha') ? last : null;
    return { key, ident, resolved, integrity, workspace };
  });
}

function splitIdent(ident: string): { name: string; version: string } | null {
  const at = ident.lastIndexOf('@');
  if (at <= 0) return null;
  return { name: ident.slice(0, at), version: ident.slice(at + 1) };
}

/** Expected tarball URL for an npm package on the public registry. */
export function expectedTarball(name: string, version: string, registry = PUBLIC_REGISTRY): string {
  const base = name.startsWith('@') ? name.split('/')[1]! : name;
  return `${registry}${name}/-/${base}-${version}.tgz`;
}

export function findForeignHosts(text: string, registry = PUBLIC_REGISTRY): string[] {
  const allowed = registry.replace(/\/$/, '');
  const hosts = new Set<string>();
  for (const m of text.matchAll(/https?:\/\/[A-Za-z0-9.-]+/g)) {
    if (m[0] !== allowed) hosts.add(m[0]);
  }
  return [...hosts].sort();
}

export function checkPackages(packages: LockPackage[], registry = PUBLIC_REGISTRY, requireTarballUrl = false): string[] {
  const problems: string[] = [];
  for (const p of packages) {
    if (p.workspace) continue;
    const id = splitIdent(p.ident);
    if (!id) {
      problems.push(`${p.key}: cannot read name and version from "${p.ident}"`);
      continue;
    }
    // Bun writes an empty tarball URL for a package from the default registry (observed with Bun 1.4.4), and the
    // full URL when another registry is configured. An empty URL is therefore fine; any other host is not.
    if (!p.resolved) {
      if (requireTarballUrl) problems.push(`${p.ident}: no tarball URL`);
    } else if (p.resolved !== expectedTarball(id.name, id.version, registry)) {
      problems.push(`${p.ident}: tarball is ${p.resolved}, expected ${expectedTarball(id.name, id.version, registry)}`);
    }
    if (!p.integrity || !/^sha512-[A-Za-z0-9+/]+={0,2}$/.test(p.integrity)) {
      problems.push(`${p.ident}: missing or malformed sha512 integrity`);
    }
  }
  return problems;
}

export interface LockDiff {
  added: string[];
  removed: string[];
  /** Same name@version with a different tarball URL or integrity. This is always a problem. */
  drifted: string[];
}

export function diffPackages(base: LockPackage[], head: LockPackage[]): LockDiff {
  const index = (list: LockPackage[]) => {
    const m = new Map<string, LockPackage>();
    for (const p of list) if (!p.workspace) m.set(`${p.key}|${p.ident}`, p);
    return m;
  };
  const b = index(base);
  const h = index(head);
  const idents = (m: Map<string, LockPackage>) => new Set([...m.values()].map((p) => p.ident));
  const baseIdents = idents(b);
  const headIdents = idents(h);
  const added = [...headIdents].filter((i) => !baseIdents.has(i)).sort();
  const removed = [...baseIdents].filter((i) => !headIdents.has(i)).sort();
  const drifted: string[] = [];
  for (const [k, p] of h) {
    const old = b.get(k);
    if (old && (old.integrity !== p.integrity || old.resolved !== p.resolved)) drifted.push(p.ident);
  }
  return { added, removed, drifted: [...new Set(drifted)].sort() };
}

export interface LockReport {
  problems: string[];
  diff: LockDiff | null;
}

export function checkLockfile(headText: string, baseText?: string, registry = PUBLIC_REGISTRY): LockReport {
  const problems: string[] = [];
  for (const host of findForeignHosts(headText, registry)) problems.push(`host not allowed in bun.lock: ${host}`);
  const head = parseLockfile(headText);
  problems.push(...checkPackages(head, registry));
  let diff: LockDiff | null = null;
  if (baseText !== undefined) {
    diff = diffPackages(parseLockfile(baseText), head);
    for (const ident of diff.drifted) {
      problems.push(`${ident}: same version, different tarball URL or integrity compared with the base lockfile`);
    }
  }
  return { problems, diff };
}

/** Fill empty tarball URLs with the canonical registry URL. Bun 1.4.4 writes "" to mean
 * "default registry" and, on the next `bun add`, rewrites existing URLs to empty as well.
 * Only empty slots are changed; a URL that is already present and every integrity field stay as they are. */
export interface FillResult {
  text: string;
  filled: string[];
  problems: string[];
}

export function fillEmptyTarballUrls(text: string, registry = PUBLIC_REGISTRY): FillResult {
  const filled: string[] = [];
  const problems: string[] = [];
  let out = text;
  for (const p of parseLockfile(text)) {
    if (p.workspace || p.resolved) continue;
    const id = splitIdent(p.ident);
    if (!id) {
      problems.push(`${p.key}: cannot read name and version from "${p.ident}"`);
      continue;
    }
    const url = expectedTarball(id.name, id.version, registry);
    const needle = `["${p.ident}", ""`;
    const already = `["${p.ident}", "${url}"`;
    if (out.includes(needle)) {
      out = out.split(needle).join(already);
      if (!filled.includes(p.ident)) filled.push(p.ident);
      continue;
    }
    if (out.includes(already)) continue;
    problems.push(`${p.ident}: empty tarball URL in the parsed lockfile, but the text form ["ident", ""] was not found`);
  }
  return { text: out, filled, problems };
}

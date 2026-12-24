// SPDX-License-Identifier: AGPL-3.0-only
import { parse } from 'yaml';
import { requirementModuleSchema, type RequirementModule } from '@linked-workspace/arch-core';

type Profile = { id: string; version?: string; includes?: string[]; items?: { id: string }[] };
type Adoption = { id: string; mode: string; by?: string[]; reason?: string; owner?: string; review?: string };

// Caller supplies file contents. Only selected front matter crosses the proposal boundary.
export function readRequirements(files: Map<string, string>, profile: string, bind: string[], adoption?: string, ref = 'main'): RequirementModule {
  const profiles = new Map<string, Profile>();
  const paths = new Map<string, string>();
  for (const [path, raw] of files) {
    if (/^profiles\/(sets|classes)\/[^/]+\.yaml$/.test(path)) {
      const p: Profile = parse(raw);
      if (profiles.has(p.id)) throw new Error('Duplicate profile: ' + p.id);
      profiles.set(p.id, p);
    }
    const match = /^catalog\/[^/]+\/(T-[A-Z0-9]+-\d+)\.md$/.exec(path);
    if (match) {
      if (paths.has(match[1])) throw new Error('Duplicate requirement: ' + match[1]);
      paths.set(match[1], path);
    }
  }
  const selected = new Set<string>();
  const active = new Set<string>();
  const done = new Set<string>();
  function include(key: string) {
    const [id, version] = key.split('@');
    const p = profiles.get(id);
    if (!p || (version && p.version !== version && !p.version?.startsWith(version + '.'))) {
      throw new Error('Unknown profile or version: ' + key);
    }
    if (active.has(id)) throw new Error('Circular profile: ' + id);
    if (done.has(id)) return;
    active.add(id);
    for (const child of p.includes ?? []) include(child);
    for (const item of p.items ?? []) selected.add(item.id);
    active.delete(id);
    done.add(id);
  }
  include(profile);
  const overrides = new Map<string, Adoption>();
  for (const item of (adoption ? parse(adoption).items : []) ?? []) {
    if (overrides.has(item.id)) throw new Error('Duplicate adoption: ' + item.id);
    overrides.set(item.id, item);
  }
  const missing = [...new Set([...selected, ...overrides.keys()])].filter(id => !paths.has(id));
  if (missing.length) throw new Error('Unknown requirement IDs: ' + missing.join(', '));
  const items = [...selected].map(requirementId => {
    const path = paths.get(requirementId)!;
    const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(files.get(path)!);
    if (!header) throw new Error('Missing front matter: ' + requirementId);
    const { id, title, level, status } = parse(header[1]);
    if (id !== requirementId) throw new Error('Mismatched ID: ' + requirementId);
    const a = overrides.get(id);
    return { requirementId, title, level, status,
      link: 'https://github.com/mess-systems/requirements/blob/' + encodeURIComponent(ref) + '/' + path,
      mode: a?.mode ?? 'inherit',
      ...(a?.mode === 'refine' ? { by: a.by?.join(', ') } : {}),
      ...(a?.mode === 'waive' ? { reason: a.reason, owner: a.owner, review: a.review } : {}),
    };
  });
  return requirementModuleSchema.parse({ module: profile, bind, items });
}

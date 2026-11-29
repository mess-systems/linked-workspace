// SPDX-License-Identifier: AGPL-3.0-only
export function parsePropertiesObject(raw: string): Record<string, string> {
  const t = (raw || '').trim() || '{}';
  let o: unknown;
  try {
    o = JSON.parse(t) as unknown;
  } catch {
    throw new Error('Properties must be valid JSON object');
  }
  if (o === null || typeof o !== 'object' || Array.isArray(o)) {
    throw new Error('Properties must be a JSON object');
  }
  const rec = o as Record<string, unknown>;
  const keys = Object.keys(rec);
  if (keys.length > 100) throw new Error('At most 100 properties');
  for (const k of keys) {
    if (!k.length) throw new Error('Property keys cannot be empty');
    if (typeof rec[k] !== 'string') throw new Error('Property values must be strings: ' + k);
  }
  return rec as Record<string, string>;
}

export function parseTags(raw: string): string[] {
  return (raw || '')
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

// SPDX-License-Identifier: AGPL-3.0-only
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const workspaceRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const publicDir = join(workspaceRoot, 'public');

/** Hex may appear only in brand token source or documented light-theme fallbacks. */
const ALLOWED_PATH_FRAGMENTS = [
  'styles/brand-tokens.css',
  'packages/arch-render/src/editor/theme.ts',
  'packages/arch-core/src/schema/arch-types.ts', // DEFAULT_ASPECT_PRESENTATION light brand defaults
  'packages/arch-render/src/editor/constants.ts', // NODE_TYPES brand primitives
  'apps/workspace/src/client/display-name.ts', // USER_COLORS brand primitives
  'apps/workspace/src/client/collab-app.ts', // STYLE_SWATCHES brand primitives
  'apps/workspace/public/index.html', // datalist palette brand primitives
];

/** Colour hex only (rejects issue refs like yjs#438). */
const HEX_RE = /#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8}|[0-9a-fA-F]{0,2}[a-fA-F][0-9a-fA-F]{0,2})\b/g;
const RGB_RE = /\brgba?\(/g;
const HSL_RE = /\bhsla?\(/g;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'dist' || name === 'node_modules' || name === '.yjs-data') continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(css|html|ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

function isAllowed(path: string): boolean {
  const rel = path.replace(/\\/g, '/');
  return ALLOWED_PATH_FRAGMENTS.some((frag) => rel.endsWith(frag) || rel.includes(`/${frag}`));
}

describe('UI colour policy', () => {
  it('keeps hardcoded colours out of UI stylesheets (except brand-tokens.css)', () => {
    const files = walk(join(publicDir, 'styles')).filter(
      (f) => !f.endsWith('brand-tokens.css') && f.endsWith('.css'),
    );
    const offenders: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      if (HEX_RE.test(text) || RGB_RE.test(text) || HSL_RE.test(text)) {
        offenders.push(relative(workspaceRoot, file));
      }
      HEX_RE.lastIndex = 0;
      RGB_RE.lastIndex = 0;
      HSL_RE.lastIndex = 0;
    }
    expect(offenders, `hardcoded colours in: ${offenders.join(', ')}`).toEqual([]);
  });

  it('limits remaining hex in workspace client sources to brand allowlist files', () => {
    const files = walk(join(workspaceRoot, 'src'));
    const offenders: string[] = [];
    for (const file of files) {
      if (isAllowed(file)) continue;
      if (file.endsWith('.test.ts')) continue;
      const text = readFileSync(file, 'utf8');
      const hits = text.match(HEX_RE) || [];
      if (hits.length) offenders.push(`${relative(workspaceRoot, file)}: ${hits.join(' ')}`);
    }
    expect(offenders, offenders.join('\n')).toEqual([]);
  });
});

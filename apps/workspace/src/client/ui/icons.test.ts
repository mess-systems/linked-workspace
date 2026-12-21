// SPDX-License-Identifier: AGPL-3.0-only
// C-03 unit: lucide-backed icon helper renders real SVG elements (not glyph
// characters), and every data-icon used in index.html is a known icon.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { icon, setIcon, type IconName } from './icons.js';

class FakeSvgElement {
  tagName: string;
  attrs: Record<string, string> = {};
  children: FakeSvgElement[] = [];
  classList = {
    classes: new Set<string>(),
    add(c: string): void {
      this.classes.add(c);
    },
  };
  constructor(tag: string) {
    this.tagName = tag;
  }
  setAttribute(name: string, value: string): void {
    this.attrs[name] = value;
  }
  appendChild(child: FakeSvgElement): void {
    this.children.push(child);
  }
}

function withFakeDocument<T>(fn: () => T): T {
  const g = globalThis as unknown as { document?: unknown };
  const prev = g.document;
  g.document = {
    createElementNS: (_ns: string, tag: string) => new FakeSvgElement(tag),
  };
  try {
    return fn();
  } finally {
    if (prev === undefined) delete g.document;
    else g.document = prev;
  }
}

describe('C-03 icons helper', () => {
  it('icon() renders an svg with stroke currentColor and aria-hidden', () => {
    withFakeDocument(() => {
      const el = icon('settings', 16) as unknown as FakeSvgElement;
      expect(el.tagName).toBe('svg');
      expect(el.attrs['stroke']).toBe('currentColor');
      expect(el.attrs['fill']).toBe('none');
      expect(el.attrs['aria-hidden']).toBe('true');
      expect(el.attrs['width']).toBe('16');
      expect(el.children.length).toBeGreaterThan(0);
      expect(el.classList.classes.has('lw-icon')).toBe(true);
    });
  });

  it('setIcon() clears glyph text and appends the svg', () => {
    withFakeDocument(() => {
      const btn = new FakeSvgElement('button');
      btn.setAttribute('data-glyph', 'x');
      (btn as unknown as { textContent: string }).textContent = 'x';
      setIcon(btn as unknown as HTMLElement, 'x', 14);
      expect((btn as unknown as { textContent: string }).textContent).toBe('');
      expect(btn.children).toHaveLength(1);
      expect(btn.children[0].tagName).toBe('svg');
    });
  });

  it('every data-icon in index.html is a known icon and no glyph chars remain on those buttons', () => {
    const html = readFileSync(
      fileURLToPath(new URL('../../../public/index.html', import.meta.url)),
      'utf8',
    );
    const re = /<button\b[^>]*data-icon="([^"]+)"[^>]*>([^<]*)<\/button>/g;
    const names = new Set<string>();
    let m: RegExpExecArray | null;
    let count = 0;
    while ((m = re.exec(html)) !== null) {
      count += 1;
      names.add(m[1]);
      expect(m[2].trim()).toBe('');
    }
    expect(count).toBeGreaterThanOrEqual(27);
    const known = new Set<IconName>([
      'arrow-right', 'circle-help', 'combine', 'copy', 'corner-down-right', 'ellipsis', 'eye',
      'group', 'layout-dashboard', 'library', 'maximize-2', 'minus', 'mouse-pointer-2',
      'panel-left-close', 'pencil', 'plus', 'redo-2', 'refresh-cw', 'route', 'settings',
      'undo-2', 'x',
    ]);
    for (const n of names) expect(known.has(n as IconName)).toBe(true);
  });
});

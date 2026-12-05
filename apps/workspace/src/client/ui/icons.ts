// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Thin vanilla-TS wrapper over the `lucide` icon set (C-03). Each icon is an
 * IconNode; `createElement` renders it to an SVGSVGElement with stroke
 * currentColor, so icons follow the theme text color. No React, no DOM scan:
 * callers inject the element where a glyph character used to be.
 */
import {
  ArrowRight,
  CircleHelp,
  Combine,
  Copy,
  createElement,
  Ellipsis,
  Eye,
  Group,
  LayoutDashboard,
  Library,
  Maximize2,
  Minus,
  MousePointer2,
  PanelLeftClose,
  Pencil,
  Plus,
  Redo2,
  RefreshCw,
  Settings,
  Undo2,
  X,
  type IconNode,
} from 'lucide';

const ICONS = {
  'arrow-right': ArrowRight,
  'circle-help': CircleHelp,
  combine: Combine,
  copy: Copy,
  ellipsis: Ellipsis,
  eye: Eye,
  group: Group,
  'layout-dashboard': LayoutDashboard,
  library: Library,
  'maximize-2': Maximize2,
  minus: Minus,
  'mouse-pointer-2': MousePointer2,
  'panel-left-close': PanelLeftClose,
  pencil: Pencil,
  plus: Plus,
  'redo-2': Redo2,
  'refresh-cw': RefreshCw,
  settings: Settings,
  'undo-2': Undo2,
  x: X,
} as const;

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, size = 16): SVGSVGElement {
  const el = createElement(ICONS[name] as IconNode, {
    width: size,
    height: size,
    'stroke-width': 2,
    'aria-hidden': 'true',
    focusable: 'false',
  }) as SVGSVGElement;
  el.classList.add('lw-icon');
  return el;
}

/** Replace a button's glyph text with an icon, keeping aria-label/title. */
export function setIcon(el: HTMLElement, name: IconName, size = 16): void {
  el.textContent = '';
  el.appendChild(icon(name, size));
}

/** Replace content of every `[data-icon]` element under root (index.html buttons). */
export function initIcons(root: ParentNode = document): void {
  for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-icon]'))) {
    const name = el.getAttribute('data-icon') as IconName | null;
    if (name && name in ICONS) setIcon(el, name);
  }
}

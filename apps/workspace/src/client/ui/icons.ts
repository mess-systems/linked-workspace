// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Thin vanilla-TS wrapper over the `lucide` icon set (C-03). Each icon is an
 * IconNode; `createElement` renders it to an SVGSVGElement with stroke
 * currentColor, so icons follow the theme text color. No React, no DOM scan:
 * callers inject the element where a glyph character used to be.
 */
import {
  ArrowRight,
  Bot,
  Check,
  ChevronDown,
  CircleAlert,
  CircleHelp,
  Combine,
  Copy,
  createElement,
  Download,
  Ellipsis,
  Eye,
  Group,
  LayoutDashboard,
  Library,
  LoaderCircle,
  Maximize2,
  Minus,
  MousePointer2,
  PanelLeftClose,
  Pencil,
  Plus,
  Redo2,
  RefreshCw,
  Save,
  Settings,
  Undo2,
  Upload,
  X,
  type IconNode,
} from 'lucide';

const ICONS = {
  'arrow-right': ArrowRight,
  bot: Bot,
  check: Check,
  'chevron-down': ChevronDown,
  'circle-alert': CircleAlert,
  'circle-help': CircleHelp,
  combine: Combine,
  copy: Copy,
  download: Download,
  ellipsis: Ellipsis,
  eye: Eye,
  group: Group,
  'layout-dashboard': LayoutDashboard,
  library: Library,
  'loader-circle': LoaderCircle,
  'maximize-2': Maximize2,
  minus: Minus,
  'mouse-pointer-2': MousePointer2,
  'panel-left-close': PanelLeftClose,
  pencil: Pencil,
  plus: Plus,
  'redo-2': Redo2,
  'refresh-cw': RefreshCw,
  save: Save,
  settings: Settings,
  'undo-2': Undo2,
  upload: Upload,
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

/** Prepend a decorative icon to a text button, keeping its label. */
export function prependIcon(el: HTMLElement, name: IconName, size = 16): void {
  if (el.querySelector('.lw-icon')) return;
  el.insertBefore(icon(name, size), el.firstChild);
}

/**
 * lw-chg-018-button-icons (LW-UI-023): top-bar text buttons get their Figma
 * icons. Saved state uses Check; Import uses Upload; Export uses Download
 * plus ChevronDown after the label; Agent uses Bot.
 */
export function initTopBarIcons(root: ParentNode = document): void {
  const save = root.querySelector<HTMLElement>('#btn-save');
  if (save) prependIcon(save, 'check');
  const imp = root.querySelector<HTMLElement>('#btn-import');
  if (imp) prependIcon(imp, 'upload');
  const exp = root.querySelector<HTMLElement>('#btn-export-menu');
  if (exp) {
    prependIcon(exp, 'download');
    const label = exp.querySelector('span, .label');
    void label;
    if (!exp.querySelector('.lw-icon-chevron')) {
      const chev = icon('chevron-down', 14);
      chev.classList.add('lw-icon-chevron');
      exp.appendChild(chev);
    }
  }
  const agent = root.querySelector<HTMLElement>('#btn-agent');
  if (agent) prependIcon(agent, 'bot');
}

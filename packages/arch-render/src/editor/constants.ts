// SPDX-License-Identifier: AGPL-3.0-only
/** World-space node box (matches arch-editor.html). */
export const NODE_WIDTH = 180;
export const NODE_HEIGHT = 80;

export type NodeIcon =
  | 'hexagon'
  | 'cylinder'
  | 'stack'
  | 'diamond'
  | 'lightning'
  | 'monitor'
  | 'cloud';

/** Monospace stack pinned for deterministic headless PNG goldens (CI installs DejaVu). */
export const DEFAULT_FONT = '"DejaVu Sans Mono", monospace';

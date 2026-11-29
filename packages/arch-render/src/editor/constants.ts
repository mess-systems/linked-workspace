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

/** Legacy type colours — mess.systems brand primitives only (light theme). */
export const NODE_TYPES: Record<
  string,
  { color: string; icon: NodeIcon }
> = {
  SERVICE: { color: '#0B5CAD', icon: 'hexagon' },
  DATABASE: { color: '#424A53', icon: 'cylinder' },
  QUEUE: { color: '#8A5A12', icon: 'stack' },
  GATEWAY: { color: '#B5341A', icon: 'diamond' },
  CACHE: { color: '#2E7D5B', icon: 'lightning' },
  CLIENT: { color: '#818B98', icon: 'monitor' },
  EXTERNAL: { color: '#E5482D', icon: 'cloud' },
};

/** Monospace stack pinned for deterministic headless PNG goldens (CI installs DejaVu). */
export const DEFAULT_FONT = '"DejaVu Sans Mono", monospace';

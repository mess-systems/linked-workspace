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

export const NODE_TYPES: Record<
  string,
  { color: string; icon: NodeIcon }
> = {
  SERVICE: { color: '#00d9ff', icon: 'hexagon' },
  DATABASE: { color: '#a78bfa', icon: 'cylinder' },
  QUEUE: { color: '#fbbf24', icon: 'stack' },
  GATEWAY: { color: '#f472b6', icon: 'diamond' },
  CACHE: { color: '#34d399', icon: 'lightning' },
  CLIENT: { color: '#94a3b8', icon: 'monitor' },
  EXTERNAL: { color: '#f87171', icon: 'cloud' },
};

/** Monospace stack pinned for deterministic headless PNG goldens (CI installs DejaVu). */
export const DEFAULT_FONT = '"DejaVu Sans Mono", monospace';

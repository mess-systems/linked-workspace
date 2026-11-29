// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Browser-specific endpoint resolution for collab websocket URLs.
 */
export function wsBaseFromCollabMeta(): string | null {
  if (typeof document === 'undefined') return null;
  const baseEl = document.querySelector('meta[name="collab-ws-base"]');
  const full = baseEl?.getAttribute('content')?.trim() ?? '';
  if (full.startsWith('ws://') || full.startsWith('wss://')) {
    return full.replace(/\/$/, '');
  }
  const el = document.querySelector('meta[name="collab-ws-path"]');
  const content = el?.getAttribute('content')?.trim() ?? '';
  if (!content.startsWith('/')) return null;
  const loc = new URL(location.href);
  const wsProto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
  const path = content.replace(/\/$/, '') || '/';
  return `${wsProto}//${loc.host}${path}`;
}

/** Default Yjs WebSocket base URL when `?ws=` is omitted (same-origin `/ws` by default). */
export function defaultCollabWsBaseUrl(): string {
  if (typeof location === 'undefined') return 'ws://localhost:8080/ws';
  if (location.protocol === 'file:') return 'ws://localhost:8080/ws';
  const fromMeta = wsBaseFromCollabMeta();
  if (fromMeta) return fromMeta;
  const wsProto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  // Same-origin workspace server: `/ws/<room>`.
  return `${wsProto}//${location.host}/ws`;
}

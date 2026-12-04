// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Safe wrapper around y-websocket@1.5.0's WebsocketProvider.
 *
 * The 1.5.0 constructor calls `window.addEventListener('unload', …)`; Chrome
 * rejects that registration with a Permissions-Policy violation at call time,
 * so removing the listener after construction is too late. We temporarily
 * replace window.addEventListener during construction and drop 'unload'
 * registrations; everything else passes through unchanged. (Do NOT upgrade
 * y-websocket to 4.x RC without a separate decision — 4.0.0-rc.6 removed
 * 'unload' but did not add 'pagehide'.)
 */
import { WebsocketProvider } from 'y-websocket';
import type { Doc as YDoc } from 'yjs';

type ProviderOptions = ConstructorParameters<typeof WebsocketProvider>[3];

type AddEventListenerFn = (
  type: string,
  listener: EventListenerOrEventListenerObject,
  options?: unknown,
) => void;

export function createWebsocketProviderSafe(
  wsUrl: string,
  room: string,
  ydoc: YDoc,
  opts?: ProviderOptions,
): WebsocketProvider {
  if (typeof window === 'undefined') {
    return new WebsocketProvider(wsUrl, room, ydoc, opts);
  }
  const w = window as unknown as { addEventListener: AddEventListenerFn };
  const original = w.addEventListener;
  const patched: AddEventListenerFn = (type, listener, options) => {
    if (type === 'unload') return; // dropped — see module doc
    return original.call(window, type, listener, options);
  };
  w.addEventListener = patched;
  try {
    return new WebsocketProvider(wsUrl, room, ydoc, opts);
  } finally {
    w.addEventListener = original;
  }
}

/**
 * Remove this client's awareness state (cursor first, then the whole state —
 * equivalent to removeAwarenessStates([clientID]) via the public Awareness API).
 * Intended for `pagehide` — the replacement for the deprecated `unload`/`beforeunload`.
 */
export function clearLocalAwareness(provider: WebsocketProvider): void {
  try {
    provider.awareness.setLocalStateField('cursor', null);
    provider.awareness.setLocalState(null);
  } catch {
    /* best effort during teardown */
  }
}

/**
 * Owns the single live WebsocketProvider for the app. Reconnecting to the SAME
 * room is a no-op (no second provider, no second Awareness); switching rooms
 * destroys the old provider AND its awareness (y-websocket@1.5.0 destroy()
 * does not destroy the awareness instance).
 */
export class RoomConnection {
  provider: WebsocketProvider | null = null;
  room: string | null = null;

  constructor(
    private readonly wsUrl: string,
    private readonly ydoc: YDoc,
    private readonly createProvider: typeof createWebsocketProviderSafe = createWebsocketProviderSafe,
  ) {}

  /** Returns the live provider; same-room reconnect returns the existing one. */
  connect(room: string): WebsocketProvider | null {
    if (this.provider && this.room === room) return this.provider;
    this.disconnect();
    this.provider = this.createProvider(this.wsUrl, room, this.ydoc);
    this.room = room;
    return this.provider;
  }

  disconnect(): void {
    if (!this.provider) return;
    // y-websocket@1.5.0 destroy() does not destroy its Awareness — do it
    // explicitly, otherwise the awareness instance (and its timers) leak.
    (this.provider.awareness as unknown as { destroy(): void }).destroy();
    this.provider.destroy();
    this.provider = null;
    this.room = null;
  }
}

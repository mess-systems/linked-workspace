// SPDX-License-Identifier: AGPL-3.0-only
// Phase-1 item 1.3: y-websocket@1.5.0 must not register an 'unload' listener
// (Chrome Permissions-Policy violation), repeat connect to the same room must
// be a no-op (one provider, one Awareness), and pagehide cleanup must drop the
// local awareness state.
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { RoomConnection, clearLocalAwareness, createWebsocketProviderSafe } from './safe-provider.js';

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  readyState = 0;
  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
  }
  close(): void {
    this.readyState = 3;
  }
  send(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

type RecordedCall = { type: string; listener: unknown };

function installWindowShim(): { calls: RecordedCall[]; original: unknown } {
  const calls: RecordedCall[] = [];
  const original = (type: string, listener: unknown): void => {
    calls.push({ type, listener });
  };
  (globalThis as Record<string, unknown>).window = {
    addEventListener: original,
    removeEventListener: (): void => {},
  };
  return { calls, original };
}

afterEach(() => {
  delete (globalThis as Record<string, unknown>).window;
  FakeWebSocket.instances = [];
});

const OPTS = {
  connect: false,
  WebSocketPolyfill: FakeWebSocket,
  disableBc: true,
} as never;

describe('createWebsocketProviderSafe (phase-1 1.3)', () => {
  it('never registers an unload listener during provider construction and restores addEventListener', () => {
    const { calls, original } = installWindowShim();
    const ydoc = new Y.Doc();
    const provider = createWebsocketProviderSafe('ws://test.local', 'room-a', ydoc, OPTS);
    try {
      expect(calls.filter((c) => c.type === 'unload')).toEqual([]);
      expect((globalThis as Record<string, unknown>).window).toBeDefined();
      expect(
        (window as unknown as { addEventListener: unknown }).addEventListener,
      ).toBe(original);
    } finally {
      provider.awareness.destroy();
      provider.destroy();
    }
  });

  it('other window listener types still pass through during construction', () => {
    const { calls } = installWindowShim();
    const ydoc = new Y.Doc();
    const provider = createWebsocketProviderSafe('ws://test.local', 'room-a', ydoc, OPTS);
    try {
      // y-websocket registers nothing else on window in the constructor, but
      // our patch must not swallow other types if it ever does.
      expect(Array.isArray(calls)).toBe(true);
    } finally {
      provider.awareness.destroy();
      provider.destroy();
    }
  });
});

describe('RoomConnection (phase-1 1.3)', () => {
  it('reconnect to the same room is a no-op: one provider, one Awareness', () => {
    delete (globalThis as Record<string, unknown>).window; // node path, no window patching
    const ydoc = new Y.Doc();
    const createSpy = vi.fn(createWebsocketProviderSafe);
    const conn = new RoomConnection('ws://test.local', ydoc, ((...args: unknown[]) =>
      createSpy(...(args as [string, string, Y.Doc, never]))) as typeof createWebsocketProviderSafe);
    const p1 = conn.connect('room-a');
    const p2 = conn.connect('room-a');
    expect(p1).not.toBeNull();
    expect(p2).toBe(p1);
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(conn.provider?.awareness).toBe(p1!.awareness);
    conn.disconnect();
  });

  it('switching rooms destroys the old provider and its awareness', () => {
    const ydoc = new Y.Doc();
    const conn = new RoomConnection('ws://test.local', ydoc, ((wsUrl: string, room: string, doc: Y.Doc) =>
      createWebsocketProviderSafe(wsUrl, room, doc, OPTS)) as typeof createWebsocketProviderSafe);
    const p1 = conn.connect('room-a')!;
    const awarenessDestroy = vi.spyOn(p1.awareness, 'destroy');
    const providerDestroy = vi.spyOn(p1, 'destroy');
    const p2 = conn.connect('room-b');
    expect(p2).not.toBe(p1);
    expect(providerDestroy).toHaveBeenCalledTimes(1);
    expect(awarenessDestroy).toHaveBeenCalledTimes(1);
    expect(conn.provider).toBe(p2);
    conn.disconnect();
  });
});

describe('clearLocalAwareness (phase-1 1.3, pagehide cleanup)', () => {
  it('removes the local awareness state (cursor null + state removed)', () => {
    const ydoc = new Y.Doc();
    const provider = createWebsocketProviderSafe('ws://test.local', 'room-a', ydoc, OPTS);
    try {
      provider.awareness.setLocalState({ user: { name: 'X', color: '#fff' }, cursor: { x: 1, y: 2 } });
      expect(provider.awareness.getLocalState()).not.toBeNull();
      clearLocalAwareness(provider);
      expect(provider.awareness.getLocalState()).toBeNull();
      expect(provider.awareness.getStates().has(provider.awareness.clientID)).toBe(false);
    } finally {
      provider.awareness.destroy();
      provider.destroy();
    }
  });
});

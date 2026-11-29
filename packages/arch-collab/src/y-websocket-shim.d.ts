// SPDX-License-Identifier: AGPL-3.0-only
declare module 'y-websocket' {
  import type * as Y from 'yjs';

  export class WebsocketProvider {
    constructor(serverUrl: string, room: string, doc: Y.Doc, options?: Record<string, unknown>);
    awareness: {
      setLocalState(state: unknown): void;
      setLocalStateField(field: string, value: unknown): void;
      getStates(): Map<number, unknown>;
      on(event: 'change', cb: () => void): void;
    };
    destroy(): void;
    on(event: string, cb: (arg: unknown) => void): void;
  }
}

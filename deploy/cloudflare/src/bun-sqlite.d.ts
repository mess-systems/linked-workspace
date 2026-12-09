// SPDX-License-Identifier: AGPL-3.0-only
// bun:sqlite types for the deploy package typecheck; at runtime the import is
// resolved by Bun (tests) and the Workers runtime never executes this path.
declare module 'bun:sqlite' {
  export class Database {
    constructor(file: string);
    exec(sql: string): unknown;
    query(sql: string): { all(...params: unknown[]): unknown[]; run(...params: unknown[]): unknown };
    close(): void;
  }
}

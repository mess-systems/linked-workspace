// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Minimal SQL interface shared by the Durable Object storage (`ctx.storage.sql`)
 * and a real local SQLite database, so the Admission ledger runs unchanged on
 * Cloudflare and in tests. `openSqlite` uses bun:sqlite under Bun and
 * node:sqlite under Node (Vitest runs on Node), both real SQLite.
 */
export interface SqlRows {
  toArray(): Record<string, unknown>[];
}

export interface SqlDb {
  exec(sql: string, ...bindings: (string | number | null)[]): SqlRows;
}

function isReadOnly(sql: string): boolean {
  return /^(select|pragma|with|explain)\b/i.test(sql.trimStart());
}

/** Wrap a bun:sqlite Database as SqlDb. */
export function bunSqliteDb(db: {
  query(sql: string): { all(...b: unknown[]): unknown; run(...b: unknown[]): unknown };
}): SqlDb {
  return {
    exec(sql: string, ...bindings: (string | number | null)[]) {
      if (isReadOnly(sql)) {
        const rows = db.query(sql).all(...bindings) as Record<string, unknown>[];
        return { toArray: () => rows };
      }
      db.query(sql).run(...bindings);
      return { toArray: () => [] };
    },
  };
}

/** Wrap a node:sqlite DatabaseSync as SqlDb. */
export function nodeSqliteDb(db: {
  prepare(sql: string): { all(...b: unknown[]): unknown; run(...b: unknown[]): unknown };
  exec(sql: string): void;
}): SqlDb {
  return {
    exec(sql: string, ...bindings: (string | number | null)[]) {
      if (isReadOnly(sql)) {
        const rows = db.prepare(sql).all(...bindings) as Record<string, unknown>[];
        return { toArray: () => rows };
      }
      try {
        db.prepare(sql).run(...bindings);
      } catch {
        db.exec(sql);
      }
      return { toArray: () => [] };
    },
  };
}

/** Open a real local SQLite database as SqlDb (bun:sqlite under Bun, node:sqlite under Node). */
export async function openSqlite(file: string): Promise<SqlDb> {
  try {
    const mod = (await import(/* @vite-ignore */ 'bun:sqlite')) as { Database: new (file: string) => Parameters<typeof bunSqliteDb>[0] };
    return bunSqliteDb(new mod.Database(file));
  } catch {
    const mod = (await import('node:sqlite')) as { DatabaseSync: new (file: string) => Parameters<typeof nodeSqliteDb>[0] };
    return nodeSqliteDb(new mod.DatabaseSync(file));
  }
}

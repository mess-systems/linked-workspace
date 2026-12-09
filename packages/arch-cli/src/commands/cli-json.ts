// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-017 AC-6: `--json` output for the CLI commands. With the flag, a run
 * prints exactly one JSON object on stdout: `{ ok: true, ...commandFields }`
 * on success, `{ ok: false, errors: [{ code, message, hint? }] }` on failure
 * (error shape of lw-chg-010). The exit code still signals failure. Without the
 * flag the commands keep their human-readable output.
 */

export type CliJsonError = { code: string; message: string; hint?: string };

/** Split `--json` out of argv; the remaining args keep their order. */
export function takeJsonFlag(argv: string[]): { json: boolean; rest: string[] } {
  const rest = argv.filter((a) => a !== '--json');
  return { json: rest.length !== argv.length, rest };
}

export function emitJson(value: Record<string, unknown>): void {
  console.log(JSON.stringify(value));
}

/** Print the one failure JSON object and exit 1. */
export function jsonFailure(e: unknown, fallbackCode = 'VALIDATION_FAILED'): never {
  const err = e as { code?: unknown; message?: unknown } | null;
  // lw-chg-010 convention: codes are UPPER_SNAKE_CASE (arch-core throws snake_case).
  const raw = typeof err?.code === 'string' ? err.code : fallbackCode;
  const errors: CliJsonError[] = [
    {
      code: raw.toUpperCase(),
      message: e instanceof Error ? e.message : String(e),
    },
  ];
  emitJson({ ok: false, errors });
  process.exit(1);
}

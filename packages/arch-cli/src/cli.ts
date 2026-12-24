// SPDX-License-Identifier: AGPL-3.0-only
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

type CommandTarget = {
  script: string;
  usage: string;
};

const CLI_COMMANDS: Record<string, CommandTarget> = {
  'validate:archjson': {
    script: 'packages/arch-cli/src/commands/validate-archjson.ts',
    usage: 'validate:archjson -- [--target <name>] [--json] <path.archjson>',
  },
  'render:fixture': {
    script: 'packages/arch-cli/src/commands/render-fixture.ts',
    usage: 'render:fixture -- [--target <name>] [--json] [--input <file.archjson>] [--out <file.png>] [--view <id>]',
  },
  'export:markdown': {
    script: 'packages/arch-cli/src/commands/export-markdown.ts',
    usage: 'export:markdown -- [--target <name>] [--json] --input <file.archjson> --out <file.md> [--with-png] [--view <id>]',
  },
  'export:diagram-doc': {
    script: 'packages/arch-cli/src/commands/export-diagram-doc.ts',
    usage: 'export:diagram-doc -- [--target <name>] [--json] --input <file.archjson> [--out <file.md>] [--png <file.png>] [--view <id>]',
  },
  'import:compose': {
    script: 'packages/arch-cli/src/commands/import-compose.ts',
    usage: 'import:compose -- [--target <name>] --file <docker-compose.yml> [--out <file.archjson>] [--name <project-name>] [--view <id>]',
  },
  'import:requirements': {
    script: 'packages/arch-cli/src/commands/import-requirements.ts',
    usage: 'import:requirements --root <checkout> --profile <name> --bind <ids> --model <id> --server <url> [--adoption <file>] [--ref <release>]',
  },
  ingest: {
    script: 'packages/arch-cli/src/commands/ingest.ts',
    usage: 'ingest -- --adapter <compose|k8s|lineage> --input <path> [--model <file>] --out <proposal.json> | --model <id> --server <url>',
  },
  'agent:diagram': {
    script: 'packages/arch-cli/src/commands/agent-diagram.ts',
    usage: 'agent:diagram -- [--target <name>] [--cwd <dir>] [--system <file>] [--model <id>] -- <prompt...>',
  },
  start: {
    script: 'apps/workspace/src/main.ts',
    usage: 'start [--target <name>]  (unified workspace on :8080)',
  },
  mcp: {
    script: 'packages/arch-cli/src/commands/mcp.ts',
    usage: 'mcp -- --workspace <dir>  (MCP canvas server over stdio: canvas_snapshot, canvas_act)',
  },
};

function repoRootFromCliFile(): string {
  const cliFile = fileURLToPath(import.meta.url);
  return join(dirname(cliFile), '../../..');
}

function usage(): string {
  const lines = Object.entries(CLI_COMMANDS).map(([name, target]) => `  ${target.usage || name}`);
  return ['Usage: mess-arch <command> [-- <args...>]', '   or: bun run mess-arch -- <command> [-- <args...>]', '', 'Commands:', ...lines].join(
    '\n',
  );
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === '--help' || command === '-h') {
    console.log(usage());
    process.exit(command ? 0 : 1);
  }
  const target = CLI_COMMANDS[command];
  if (!target) {
    console.error(`Unknown command: ${command}`);
    console.error(usage());
    process.exit(1);
  }
  const repoRoot = repoRootFromCliFile();
  const proc = Bun.spawn({
    cmd: ['bun', join(repoRoot, target.script), ...rest],
    cwd: repoRoot,
    stdin: 'inherit',
    stdout: 'inherit',
    stderr: 'inherit',
  });
  const code = await proc.exited;
  process.exit(code);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

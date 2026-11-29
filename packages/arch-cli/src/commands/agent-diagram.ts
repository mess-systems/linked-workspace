// SPDX-License-Identifier: AGPL-3.0-only
import { resolve } from 'node:path';
import { runDiagramAgent } from '@linked-workspace/arch-agent';
import { extractTarget } from '../target.js';

const DEFAULT_BASE_URL = 'http://127.0.0.1:1234/v1';

const USAGE = `Diagram agent (OpenAI-compatible API + tools)

Usage:
  bun packages/arch-cli/src/commands/agent-diagram.ts [--target <name>] [--cwd <dir>] [--system <file>] [--model <id>] <prompt...>
  bun packages/arch-cli/src/commands/agent-diagram.ts [--target <name>] [--cwd <dir>] [--system <file>] [--model <id>] -- <prompt...>

Environment:
  OPENAI_API_KEY          API key (LM Studio often accepts any non-empty string)
  OPENAI_BASE_URL         Override API base (default ${DEFAULT_BASE_URL})
  AGENT_OPENAI_BASE_URL   Same as OPENAI_BASE_URL if set
  AGENT_MODEL             Model id (required unless --model is passed)

Working directory (--cwd) scopes read_text_file, validate_archjson_file, write_archjson_file, and render_diagram_png.
Use --cwd <repo-root> so paths like tools/fixtures/arch-diagram/sample.archjson resolve.
With --target <name> (targets/<name>.json), --cwd defaults to the target's projectRoot and --system to its systemPromptFile.

Default system prompt is tool-first (see packages/arch-agent/prompts/default-system.md).
Pass --system ideas/system-prompt.md only for raw JSON generation workflows (conflicts with tool use).`;

function parseArgs(argv: string[]): {
  cwd: string;
  cwdExplicit: boolean;
  systemPath?: string;
  model?: string;
  prompt: string;
} {
  const args = [...argv];
  let cwd = process.cwd();
  let cwdExplicit = false;
  let systemPath: string | undefined;
  let model: string | undefined;
  const promptParts: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--cwd') {
      const v = args[++i];
      if (!v) throw new Error('Missing value for --cwd');
      cwd = resolve(v);
      cwdExplicit = true;
      continue;
    }
    if (a === '--system') {
      const v = args[++i];
      if (!v) throw new Error('Missing value for --system');
      systemPath = v;
      continue;
    }
    if (a === '--model') {
      const v = args[++i];
      if (!v) throw new Error('Missing value for --model');
      model = v;
      continue;
    }
    if (a === '--') {
      promptParts.push(...args.slice(i + 1));
      break;
    }
    if (a === '--help' || a === '-h') {
      console.log(USAGE);
      process.exit(0);
    }
    promptParts.push(a);
  }

  const prompt = promptParts.join(' ').trim();
  return { cwd, cwdExplicit, systemPath, model, prompt };
}

async function readStdinPrompt(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) {
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8').trim();
}

async function main(): Promise<void> {
  const { target, rest } = extractTarget(process.argv.slice(2));
  const parsed = parseArgs(rest);
  if (target) {
    if (!parsed.cwdExplicit) parsed.cwd = target.projectRoot;
    parsed.systemPath ??= target.systemPromptFile;
  }
  let userPrompt = parsed.prompt;

  if (!userPrompt && !process.stdin.isTTY) {
    userPrompt = await readStdinPrompt();
  }

  if (!userPrompt) {
    console.error(USAGE);
    process.exit(1);
  }

  const modelId =
    parsed.model ?? process.env.AGENT_MODEL ?? process.env.OPENAI_MODEL;
  if (!modelId || modelId.length === 0) {
    console.error(
      'Error: set AGENT_MODEL (or OPENAI_MODEL) or pass --model <id> (e.g. your LM Studio loaded model id).\n',
    );
    process.exit(1);
  }

  const baseURL =
    process.env.AGENT_OPENAI_BASE_URL ??
    process.env.OPENAI_BASE_URL ??
    DEFAULT_BASE_URL;
  const apiKey =
    process.env.OPENAI_API_KEY ?? process.env.AGENT_OPENAI_API_KEY ?? 'lm-studio';

  const result = await runDiagramAgent({
    cwd: parsed.cwd,
    prompt: userPrompt,
    systemPath: parsed.systemPath ? resolve(parsed.systemPath) : undefined,
    modelId,
    baseURL,
    apiKey,
  });

  console.log(result.text);
  if (result.toolCallsCount) {
    console.error(`\n(${result.toolCallsCount} tool call(s); steps: ${result.stepsCount})`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

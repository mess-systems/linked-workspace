// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Shared diagram agent runner for CLI and HTTP. Provider-agnostic via the
 * OpenAI-compatible surface (a gateway, a local server, or a provider).
 */
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOpenAI } from '@ai-sdk/openai';
import { generateText, stepCountIs, streamText, type TextStreamPart, type ToolSet } from 'ai';
import { loadArchProject } from './schema/load.js';
import type { ArchProject } from './schema/arch-project.js';
import { createDiagramAgentTools, type DiagramAgentCapture } from './arch-tools.js';

const DEFAULT_BASE_URL = 'http://127.0.0.1:1234/v1';

/**
 * Optional gateway identity headers for OpenAI-compatible endpoints that
 * attribute traffic per user and session when the gateway supports it.
 * All absent by default so plain LM Studio / dev setups send nothing extra.
 */
function gatewayIdentityHeaders(sessionId?: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const userId = process.env.AGENTGATEWAY_USER_ID ?? process.env.AGENT_USER_ID;
  const sid =
    sessionId?.trim() || process.env.AGENTGATEWAY_SESSION_ID || process.env.AGENT_SESSION_ID;
  if (userId) headers['x-user-id'] = userId;
  if (sid) headers['x-session-id'] = sid;
  return headers;
}

export type RunDiagramAgentOptions = {
  cwd: string;
  prompt: string;
  /** When set, replaces the built-in default-system.md. */
  systemPath?: string;
  modelId: string;
  baseURL?: string;
  apiKey?: string;
  maxSteps?: number;
  /** Abort long runs (e.g. HTTP client disconnect / panel Stop button). */
  abortSignal?: AbortSignal;
  /**
   * Live Yjs / collab project: when set, the model receives this JSON before the user prompt
   * so “edit current diagram” requests work without asking the user to paste `.archjson`.
   */
  currentRoomProject?: ArchProject;
  /** Editor context — tells the model which view/slice/selection the user is looking at. */
  context?: DiagramAgentContext;
  /**
   * Per-run `x-session-id` (e.g. `room:panelUuid`). Falls back to
   * `AGENTGATEWAY_SESSION_ID` / `AGENT_SESSION_ID` when omitted.
   */
  sessionId?: string;
};

export type DiagramAgentContext = {
  activeViewId?: string;
  activeTimeLayerId?: string;
  /** Element ids of the current canvas selection (synthetic composite ids filtered out). */
  selectedElementIds?: string[];
};

/** Exported for tests — combines optional room snapshot + editor context with the user’s instructions. */
export function composeDiagramAgentUserPrompt(
  userPrompt: string,
  currentRoomProject?: ArchProject,
  context?: DiagramAgentContext,
): string {
  const parts: string[] = [];
  if (currentRoomProject) {
    const json = JSON.stringify(currentRoomProject, null, 2);
    parts.push(`## Current room diagram (v2 ArchProject)\n\`\`\`json\n${json}\n\`\`\``);
  }
  if (context) {
    const lines: string[] = [];
    if (context.activeViewId) lines.push(`- Active view id: ${context.activeViewId}`);
    if (context.activeTimeLayerId && context.activeTimeLayerId !== 'base') {
      lines.push(`- Active time layer: ${context.activeTimeLayerId} (edits belong to this slice)`);
    }
    if (context.selectedElementIds?.length) {
      lines.push(`- Selected element ids: ${context.selectedElementIds.join(', ')}`);
    }
    if (lines.length > 0) {
      parts.push(`## Editor context\n${lines.join('\n')}`);
    }
  }
  if (parts.length === 0) return userPrompt;
  return `${parts.join('\n\n')}\n\n## User request\n\n${userPrompt}`;
}

function buildProvider(options: Pick<RunDiagramAgentOptions, 'baseURL' | 'apiKey' | 'sessionId'>) {
  const url =
    options.baseURL ?? process.env.AGENT_OPENAI_BASE_URL ?? process.env.OPENAI_BASE_URL ?? DEFAULT_BASE_URL;
  const key = options.apiKey ?? process.env.OPENAI_API_KEY ?? process.env.AGENT_OPENAI_API_KEY ?? 'lm-studio';
  const headers = gatewayIdentityHeaders(options.sessionId);
  return createOpenAI({
    baseURL: url,
    apiKey: key,
    name: 'diagram-agent',
    ...(Object.keys(headers).length > 0 ? { headers } : {}),
  });
}

async function loadSystemPrompt(systemPath?: string): Promise<string> {
  const agentDir = dirname(fileURLToPath(import.meta.url));
  const builtinSystemPath = join(agentDir, '../prompts/default-system.md');
  if (systemPath) return readFile(resolve(systemPath), 'utf8');
  return readFile(builtinSystemPath, 'utf8');
}

export type RunDiagramAgentResult = {
  text: string;
  toolCallsCount: number;
  stepsCount: number;
  lastValidJson?: string;
  archProject?: ArchProject;
};

export async function runDiagramAgent(options: RunDiagramAgentOptions): Promise<RunDiagramAgentResult> {
  const capture: DiagramAgentCapture = {};
  const tools = createDiagramAgentTools(options.cwd, capture);
  const system = await loadSystemPrompt(options.systemPath);
  const provider = buildProvider(options);
  const maxSteps = options.maxSteps ?? 30;
  const prompt = composeDiagramAgentUserPrompt(options.prompt, options.currentRoomProject, options.context);

  const result = await generateText({
    model: provider.chat(options.modelId),
    system,
    prompt,
    tools,
    stopWhen: stepCountIs(maxSteps),
    abortSignal: options.abortSignal,
  });

  let archProject: ArchProject | undefined;
  if (capture.lastValidJson) {
    try {
      archProject = loadArchProject(capture.lastValidJson);
    } catch {
      /* lastValidJson set but parse failed — leave archProject undefined */
    }
  }

  return {
    text: result.text,
    toolCallsCount: result.toolCalls?.length ?? 0,
    stepsCount: result.steps?.length ?? 0,
    lastValidJson: capture.lastValidJson,
    archProject,
  };
}

/* ------------------------------------------------------------------ */
/* Streaming (workspace agent panel over SSE)                          */
/* ------------------------------------------------------------------ */

/** Small wire envelope the workspace server forwards as SSE `data:` lines. */
export type DiagramAgentStreamEvent =
  | { type: 'status'; phase: 'queued' | 'running' | 'done' }
  | { type: 'text'; delta: string }
  | { type: 'tool'; name: string; state: 'call' | 'result' | 'error'; summary?: string }
  | { type: 'proposal'; summary: string; archProject: ArchProject }
  | { type: 'error'; message: string };

type DiagramAgentTools = ToolSet;

/** Exported for tests — keep tool chips short; never dump full JSON. */
export function summarizeToolInput(name: string, input: unknown): string {
  if (input && typeof input === 'object') {
    const o = input as Record<string, unknown>;
    if (typeof o.relativePath === 'string') return o.relativePath;
    if (typeof o.inputRelativePath === 'string') return o.inputRelativePath;
    if (name === 'validate_archjson' && typeof o.json === 'string') return `${o.json.length} chars`;
  }
  return '';
}

/** Exported for tests — keep tool chips short; never dump full JSON. */
export function summarizeToolOutput(output: unknown): string {
  if (output && typeof output === 'object') {
    const o = output as Record<string, unknown>;
    if (o.ok === true) {
      if (typeof o.elementCount === 'number') return `${o.elementCount} elements`;
      if (typeof o.byteLength === 'number') return `${o.byteLength} bytes`;
      if (typeof o.bytes === 'number') return `${o.bytes} bytes`;
      if (typeof o.path === 'string') return String(o.path);
      return 'ok';
    }
    if (typeof o.error === 'string') return o.error.slice(0, 200);
  }
  return '';
}

/**
 * Streaming variant for the workspace HTTP endpoint. Calls `onEvent` for each
 * incremental step and resolves with the same shape as {@link runDiagramAgent}.
 */
export async function runDiagramAgentStream(
  options: RunDiagramAgentOptions,
  onEvent: (event: DiagramAgentStreamEvent) => void,
): Promise<RunDiagramAgentResult> {
  const capture: DiagramAgentCapture = {};
  const tools = createDiagramAgentTools(options.cwd, capture);
  const system = await loadSystemPrompt(options.systemPath);
  const provider = buildProvider(options);
  const maxSteps = options.maxSteps ?? 30;
  const prompt = composeDiagramAgentUserPrompt(options.prompt, options.currentRoomProject, options.context);

  const result = streamText({
    model: provider.chat(options.modelId),
    system,
    prompt,
    tools,
    stopWhen: stepCountIs(maxSteps),
    abortSignal: options.abortSignal,
  });

  onEvent({ type: 'status', phase: 'running' });

  let toolCallsCount = 0;
  let stepsCount = 0;
  for await (const part of result.fullStream as AsyncIterable<TextStreamPart<DiagramAgentTools>>) {
    if (part.type === 'text-delta') {
      onEvent({ type: 'text', delta: part.text });
    } else if (part.type === 'tool-call') {
      toolCallsCount += 1;
      onEvent({
        type: 'tool',
        name: part.toolName,
        state: 'call',
        summary: summarizeToolInput(part.toolName, part.input),
      });
    } else if (part.type === 'tool-result') {
      onEvent({
        type: 'tool',
        name: part.toolName,
        state: 'result',
        summary: summarizeToolOutput(part.output),
      });
    } else if (part.type === 'tool-error') {
      const err = part.error;
      onEvent({
        type: 'tool',
        name: part.toolName,
        state: 'error',
        summary: err instanceof Error ? err.message.slice(0, 200) : String(err).slice(0, 200),
      });
    } else if (part.type === 'finish-step') {
      stepsCount += 1;
    } else if (part.type === 'error') {
      const err = part.error;
      onEvent({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    }
  }

  const text = await result.text;

  let archProject: ArchProject | undefined;
  if (capture.lastValidJson) {
    try {
      archProject = loadArchProject(capture.lastValidJson);
    } catch {
      /* leave undefined */
    }
  }
  if (archProject) {
    onEvent({
      type: 'proposal',
      summary: `${archProject.name} — ${archProject.elements.length} elements, ${archProject.relations.length} relations, ${archProject.views.length} views`,
      archProject,
    });
  }
  onEvent({ type: 'status', phase: 'done' });

  return {
    text,
    toolCallsCount,
    stepsCount,
    lastValidJson: capture.lastValidJson,
    archProject,
  };
}

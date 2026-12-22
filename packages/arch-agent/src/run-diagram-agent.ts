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
import { loadArchProject, stringifyArchProject } from '@linked-workspace/arch-core';
import type { ArchProject } from '@linked-workspace/arch-core';
import { createDiagramAgentTools, type DiagramAgentCapture } from './arch-tools.js';

/**
 * Optional gateway identity headers for OpenAI-compatible endpoints that
 * attribute traffic per user and session. Absent unless the caller passes them.
 */
function gatewayIdentityHeaders(sessionId?: string, userId?: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const sid = sessionId?.trim();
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
  /** Optional cap sent as max_tokens (C-02); unset means no cap. */
  maxOutputTokens?: number;
  /** Abort long runs (e.g. HTTP client disconnect / panel Stop button). */
  abortSignal?: AbortSignal;
  /**
   * Live Yjs / collab project: when set, the model receives this JSON before the user prompt
   * so “edit current diagram” requests work without asking the user to paste `.archjson`.
   */
  currentRoomProject?: ArchProject;
  /** Editor context — tells the model which view/slice/selection the user is looking at. */
  context?: DiagramAgentContext;
  /** Per-run `x-session-id` (e.g. `room:panelUuid`). */
  sessionId?: string;
  /** Optional `x-user-id` for gateway traffic attribution. */
  userId?: string;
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
    parts.push(`## Current room diagram (ArchProject)\n\`\`\`json\n${json}\n\`\`\``);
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

function buildProvider(options: Pick<RunDiagramAgentOptions, 'baseURL' | 'apiKey' | 'sessionId' | 'userId'>) {
  const url = options.baseURL;
  const key = options.apiKey;
  if (!url || !key) {
    throw new Error('Diagram agent requires baseURL and apiKey (set AGENT_BASE_URL and AGENT_API_KEY).');
  }
  const headers = gatewayIdentityHeaders(options.sessionId, options.userId);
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
  const initialProjectJson = options.currentRoomProject
    ? stringifyArchProject(options.currentRoomProject)
    : undefined;
  const tools = createDiagramAgentTools(options.cwd, capture, initialProjectJson, options.context?.activeViewId);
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
    ...(options.maxOutputTokens ? { maxOutputTokens: options.maxOutputTokens } : {}),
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
  const initialProjectJson = options.currentRoomProject
    ? stringifyArchProject(options.currentRoomProject)
    : undefined;
  const tools = createDiagramAgentTools(options.cwd, capture, initialProjectJson, options.context?.activeViewId);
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
    ...(options.maxOutputTokens ? { maxOutputTokens: options.maxOutputTokens } : {}),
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

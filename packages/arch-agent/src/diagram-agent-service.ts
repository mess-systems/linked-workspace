// SPDX-License-Identifier: AGPL-3.0-only
import { loadArchProjectValue, type ArchProject } from '@linked-workspace/arch-core';
import {
  runDiagramAgent,
  runDiagramAgentStream,
  type DiagramAgentContext,
  type DiagramAgentStreamEvent,
} from './run-diagram-agent.js';

export type DiagramAgentRunInput = {
  prompt: string;
  room?: string;
  currentProject?: unknown;
  context?: DiagramAgentContext;
  sessionId?: string;
};

export type DiagramAgentServiceOptions = {
  repoRoot: string;
  modelId: string;
  timeoutMs: number;
  baseURL: string;
  apiKey: string;
  userId?: string;
  /** Optional max_tokens cap for agent completions (C-02). */
  maxOutputTokens?: number;
};

export type DiagramAgentServiceResponse = {
  ok: boolean;
  text?: string;
  archProject?: ArchProject | null;
  lastValidJson?: string | null;
  toolCallsCount?: number;
  stepsCount?: number;
};

/**
 * Isolated agent execution boundary used by HTTP servers.
 * Queueing keeps LLM runs from piling up inside the collab sync process.
 */
export class DiagramAgentService {
  private readonly options: DiagramAgentServiceOptions;
  private queue: Promise<unknown> = Promise.resolve();
  private inflight = 0;

  constructor(options: DiagramAgentServiceOptions) {
    this.options = options;
  }

  async run(input: DiagramAgentRunInput): Promise<DiagramAgentServiceResponse> {
    return this.enqueueTracked(async () => {
      const { currentRoomProject, prompt } = this.validate(input);
      const out = await runDiagramAgent({
        cwd: this.options.repoRoot,
        prompt,
        modelId: this.options.modelId,
        baseURL: this.options.baseURL,
        apiKey: this.options.apiKey,
        userId: this.options.userId,
        maxOutputTokens: this.options.maxOutputTokens,
        abortSignal: AbortSignal.timeout(this.options.timeoutMs),
        currentRoomProject,
        context: input.context,
        sessionId: input.sessionId,
      });
      return {
        ok: out.archProject !== undefined,
        text: out.text,
        archProject: out.archProject ?? null,
        lastValidJson: out.lastValidJson ?? null,
        toolCallsCount: out.toolCallsCount,
        stepsCount: out.stepsCount,
      };
    });
  }

  /**
   * Streaming variant for the workspace agent panel. Events are forwarded as
   * they happen; the returned promise resolves with the final summary. Callers
   * pass the HTTP response's abort signal so a disconnected client (or the
   * panel's Stop button) cancels the LLM run instead of letting it finish.
   */
  async runStream(
    input: DiagramAgentRunInput & { abortSignal: AbortSignal },
    onEvent: (event: DiagramAgentStreamEvent) => void,
  ): Promise<DiagramAgentServiceResponse> {
    if (this.inflight > 0) onEvent({ type: 'status', phase: 'queued' });
    return this.enqueueTracked(async () => {
      const { currentRoomProject, prompt } = this.validate(input);
      const timeout = AbortSignal.timeout(this.options.timeoutMs);
      const signal = AbortSignal.any([input.abortSignal, timeout]);
      const out = await runDiagramAgentStream(
        {
          cwd: this.options.repoRoot,
          prompt,
          modelId: this.options.modelId,
          baseURL: this.options.baseURL,
          apiKey: this.options.apiKey,
          userId: this.options.userId,
          maxOutputTokens: this.options.maxOutputTokens,
          abortSignal: signal,
          currentRoomProject,
          context: input.context,
          sessionId: input.sessionId,
        },
        onEvent,
      );
      return {
        ok: out.archProject !== undefined,
        text: out.text,
        archProject: out.archProject ?? null,
        lastValidJson: out.lastValidJson ?? null,
        toolCallsCount: out.toolCallsCount,
        stepsCount: out.stepsCount,
      };
    });
  }

  private validate(input: DiagramAgentRunInput): { prompt: string; currentRoomProject?: ArchProject } {
    if (!input.prompt || typeof input.prompt !== 'string') {
      throw new Error('Missing prompt');
    }
    let currentRoomProject: ArchProject | undefined;
    if (input.currentProject !== undefined && input.currentProject !== null) {
      try {
        currentRoomProject = loadArchProjectValue(input.currentProject);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        throw new Error(`Invalid currentProject: ${msg}`);
      }
    }
    return { prompt: input.prompt, currentRoomProject };
  }

  private enqueueTracked<T>(fn: () => Promise<T>): Promise<T> {
    this.inflight += 1;
    const run = this.enqueue(async () => {
      try {
        return await fn();
      } finally {
        this.inflight -= 1;
      }
    });
    return run;
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}

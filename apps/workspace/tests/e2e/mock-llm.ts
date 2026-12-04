// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Mock OpenAI-compatible LLM for e2e (L-01). Standalone script, started by
 * playwright as a second webServer on LW_E2E_LLM_PORT (default 8197).
 *
 * Endpoints:
 *   GET  /v1/models            -> model list
 *   POST /v1/chat/completions  -> JSON or SSE stream, scenario chosen by a
 *                                 keyword in the last user message:
 *   echo (default) — short text
 *   propose        — one tool call validate_archjson with a small valid
 *                    project, then (on the follow-up request with the tool
 *                    result) a final text; the app shows a draft banner
 *   slow           — 5 s delay, for the Stop button
 *   fail401 / fail500 — HTTP errors
 *   empty          — empty completion
 */

const PORT = Number(process.env.LW_E2E_LLM_PORT ?? 8197);

const SMALL_PROJECT = {
  name: 'mock-proposal',
  elements: [
    { id: 'web', type: 'APPLICATION_COMPONENT', name: 'Web App' },
    { id: 'db', type: 'SYSTEM_SOFTWARE', name: 'Database' },
  ],
  relations: [{ id: 'r1', type: 'SERVING', source: 'web', target: 'db' }],
  views: [
    {
      id: 'default',
      name: 'Default View',
      viewNodes: [
        { elementId: 'web', x: 100, y: 100 },
        { elementId: 'db', x: 400, y: 100 },
      ],
      viewEdges: [{ relationId: 'r1' }],
    },
  ],
};

type ChatMessage = { role: string; content?: unknown; tool_calls?: unknown; tool_call_id?: string };

function lastUserText(body: { messages?: ChatMessage[] }): string {
  const msgs = body.messages ?? [];
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i]!;
    if (m.role === 'user') {
      return typeof m.content === 'string' ? m.content : JSON.stringify(m.content);
    }
  }
  return '';
}

function hasToolResult(body: { messages?: ChatMessage[] }): boolean {
  return (body.messages ?? []).some((m) => m.role === 'tool');
}

function scenarioOf(text: string): string {
  const t = text.toLowerCase();
  for (const s of ['propose', 'slow', 'fail401', 'fail500', 'empty', 'echo']) {
    if (t.includes(s)) return s;
  }
  return 'echo';
}

function json(res: Response) {
  return res;
}

function completionChunk(delta: Record<string, unknown>, finish: string | null) {
  return {
    id: 'chatcmpl-mock',
    object: 'chat.completion.chunk',
    created: 0,
    model: 'mock-model',
    choices: [{ index: 0, delta, finish_reason: finish }],
  };
}

function nonStreamResponse(text: string, toolCall?: { name: string; arguments: string }) {
  const message: Record<string, unknown> = { role: 'assistant', content: text };
  if (toolCall) {
    message.content = null;
    message.tool_calls = [
      { id: 'call_1', type: 'function', function: { name: toolCall.name, arguments: toolCall.arguments } },
    ];
  }
  return json(
    new Response(
      JSON.stringify({
        id: 'chatcmpl-mock',
        object: 'chat.completion',
        created: 0,
        model: 'mock-model',
        choices: [{ index: 0, message, finish_reason: toolCall ? 'tool_calls' : 'stop' }],
        usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
      }),
      { headers: { 'Content-Type': 'application/json' } },
    ),
  );
}

function sseStream(chunks: Record<string, unknown>[]) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const c of chunks) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(c)}\n\n`));
      }
      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
  });
}

const server = Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    // L-08: a bad key gets 401 so the settings test can show errorKind 'auth'.
    if ((req.headers.get('authorization') ?? '').includes('bad-key')) {
      return new Response(JSON.stringify({ error: { message: 'invalid api key', type: 'auth' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.pathname === '/v1/models' && req.method === 'GET') {
      return json(
        new Response(JSON.stringify({ object: 'list', data: [{ id: 'mock-model', object: 'model' }] }), {
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    }
    if (url.pathname === '/v1/chat/completions' && req.method === 'POST') {
      const body = (await req.json()) as { messages?: ChatMessage[]; stream?: boolean };
      const text = lastUserText(body);
      const scenario = scenarioOf(text);

      if (scenario === 'fail401') {
        return new Response(JSON.stringify({ error: { message: 'invalid api key', type: 'auth' } }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (scenario === 'fail500') {
        return new Response(JSON.stringify({ error: { message: 'upstream exploded' } }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const wantsStream = body.stream === true;

      if (scenario === 'slow') {
        await Bun.sleep(5000);
        const chunk = completionChunk({ content: 'finally' }, 'stop');
        return wantsStream
          ? sseStream([chunk])
          : nonStreamResponse('finally');
      }
      if (scenario === 'empty') {
        const chunk = completionChunk({}, 'stop');
        return wantsStream ? sseStream([chunk]) : nonStreamResponse('');
      }
      if (scenario === 'propose' && !hasToolResult(body)) {
        const args = JSON.stringify({ json: JSON.stringify(SMALL_PROJECT) });
        const chunk = completionChunk(
          {
            tool_calls: [
              { index: 0, id: 'call_1', type: 'function', function: { name: 'validate_archjson', arguments: args } },
            ],
          },
          'tool_calls',
        );
        return wantsStream ? sseStream([chunk]) : nonStreamResponse('', { name: 'validate_archjson', arguments: args });
      }
      // propose follow-up (tool result present) or echo: final text
      const finalText =
        scenario === 'propose' ? 'I prepared a proposal with 2 elements and 1 relation.' : `Echo: ${text.slice(0, 120)}`;
      const chunk = completionChunk({ content: finalText }, 'stop');
      return wantsStream ? sseStream([chunk]) : nonStreamResponse(finalText);
    }
    return new Response('not found', { status: 404 });
  },
});

console.log(`[mock-llm] listening on http://127.0.0.1:${server.port}`);

// SPDX-License-Identifier: AGPL-3.0-only
// L-01 smoke test: every mock scenario answers as expected (direct requests).
import { expect, test } from '@playwright/test';
import { LLM_BASE } from './helpers.js';

async function chat(messages: Record<string, unknown>[], stream = false) {
  const res = await fetch(`${LLM_BASE}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-key' },
    body: JSON.stringify({ model: 'mock-model', messages, stream }),
  });
  return res;
}

test('mock /v1/models lists mock-model', async () => {
  const res = await fetch(`${LLM_BASE}/v1/models`);
  expect(res.ok).toBe(true);
  const data = await res.json();
  expect(data.data.map((m: { id: string }) => m.id)).toContain('mock-model');
});

test('echo scenario: JSON and SSE', async () => {
  const res = await chat([{ role: 'user', content: 'echo hello' }]);
  expect(res.ok).toBe(true);
  const data = await res.json();
  expect(data.choices[0].message.content).toContain('Echo');

  const sse = await chat([{ role: 'user', content: 'echo hi' }], true);
  expect(sse.headers.get('content-type')).toContain('text/event-stream');
  const body = await sse.text();
  expect(body).toContain('data: ');
  expect(body).toContain('[DONE]');
  expect(body).toContain('Echo');
});

test('propose scenario: tool call then final text', async () => {
  const first = await chat([{ role: 'user', content: 'propose a change' }]);
  const firstData = await first.json();
  expect(firstData.choices[0].finish_reason).toBe('tool_calls');
  expect(firstData.choices[0].message.tool_calls[0].function.name).toBe('validate_archjson');
  const args = JSON.parse(firstData.choices[0].message.tool_calls[0].function.arguments);
  expect(JSON.parse(args.json).elements.length).toBe(2);

  const second = await chat([
    { role: 'user', content: 'propose a change' },
    { role: 'assistant', content: '', tool_calls: firstData.choices[0].message.tool_calls },
    { role: 'tool', content: 'ok' },
  ]);
  const secondData = await second.json();
  expect(secondData.choices[0].message.content).toContain('proposal');
});

test('slow scenario takes ~5s', async () => {
  const t0 = Date.now();
  const res = await chat([{ role: 'user', content: 'slow please' }]);
  expect(Date.now() - t0).toBeGreaterThanOrEqual(4500);
  expect(res.ok).toBe(true);
});

test('fail401 and fail500', async () => {
  expect((await chat([{ role: 'user', content: 'fail401' }])).status).toBe(401);
  expect((await chat([{ role: 'user', content: 'fail500' }])).status).toBe(500);
});

test('empty scenario returns empty content', async () => {
  const res = await chat([{ role: 'user', content: 'empty' }]);
  const data = await res.json();
  expect(data.choices[0].message.content ?? '').toBe('');
});

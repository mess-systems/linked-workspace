// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { parseAgentSseLine } from './agent-sse.js';

describe('parseAgentSseLine', () => {
  it('parses a status event', () => {
    expect(parseAgentSseLine('data: {"type":"status","phase":"running"}')).toEqual({
      type: 'status',
      phase: 'running',
    });
  });

  it('parses a text delta', () => {
    expect(parseAgentSseLine('data: {"type":"text","delta":"hi"}')).toEqual({
      type: 'text',
      delta: 'hi',
    });
  });

  it('ignores blank, comments, and malformed JSON', () => {
    expect(parseAgentSseLine('')).toBeNull();
    expect(parseAgentSseLine(': keepalive')).toBeNull();
    expect(parseAgentSseLine('event: ping')).toBeNull();
    expect(parseAgentSseLine('data: {not-json')).toBeNull();
    expect(parseAgentSseLine('data: []')).toBeNull();
  });
});

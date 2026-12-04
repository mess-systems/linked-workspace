// SPDX-License-Identifier: AGPL-3.0-only
// L-09 unit tests: agent dock state machine + error mapping.
import { describe, expect, it } from 'vitest';
import { agentErrorKey, agentStateFor, errorKindFor, toolChipLabel } from './agent-state.js';

describe('L-09 agentStateFor', () => {
  it('unconfigured when the agent is disabled (no env vars / settings)', () => {
    expect(agentStateFor({ enabled: false, running: false, hasProposal: false, hasError: false }))
      .toBe('unconfigured');
    // Even with leftover flags, disabled wins.
    expect(agentStateFor({ enabled: false, running: true, hasProposal: true, hasError: true }))
      .toBe('unconfigured');
  });

  it('error wins over thinking and draft', () => {
    expect(agentStateFor({ enabled: true, running: true, hasProposal: true, hasError: true })).toBe('error');
    expect(agentStateFor({ enabled: true, running: false, hasProposal: true, hasError: true })).toBe('error');
  });

  it('thinking while running without error', () => {
    expect(agentStateFor({ enabled: true, running: true, hasProposal: false, hasError: false })).toBe('thinking');
  });

  it('draft when a proposal exists and not running', () => {
    expect(agentStateFor({ enabled: true, running: false, hasProposal: true, hasError: false })).toBe('draft');
  });

  it('empty when enabled and idle', () => {
    expect(agentStateFor({ enabled: true, running: false, hasProposal: false, hasError: false })).toBe('empty');
  });
});

describe('L-09 errorKindFor', () => {
  it('maps 401/403/auth messages to auth', () => {
    expect(errorKindFor('HTTP 401 Unauthorized')).toBe('auth');
    expect(errorKindFor('403 forbidden: invalid api key')).toBe('auth');
    expect(errorKindFor('request failed: unauthorized')).toBe('auth');
  });

  it('maps timeouts to timeout', () => {
    expect(errorKindFor('request timed out after 15000ms')).toBe('timeout');
    expect(errorKindFor('AbortError: The operation was aborted')).toBe('timeout');
  });

  it('maps connection failures to network', () => {
    expect(errorKindFor('fetch failed: ECONNREFUSED 127.0.0.1:9')).toBe('network');
    expect(errorKindFor('network error: socket hang up')).toBe('network');
  });

  it('maps unknown-model messages to model', () => {
    expect(errorKindFor('model "foo" not found')).toBe('model');
    expect(errorKindFor('unknown model requested')).toBe('model');
  });

  it('falls back to other', () => {
    expect(errorKindFor('HTTP 500 internal server error')).toBe('other');
    expect(errorKindFor('something unexpected')).toBe('other');
  });
});

describe('L-09 agentErrorKey', () => {
  it('returns a stable i18n key per kind', () => {
    expect(agentErrorKey('auth')).toBe('agent.error.auth');
    expect(agentErrorKey('network')).toBe('agent.error.network');
    expect(agentErrorKey('timeout')).toBe('agent.error.timeout');
    expect(agentErrorKey('model')).toBe('agent.error.model');
    expect(agentErrorKey('other')).toBe('agent.error.other');
  });
});

describe('L-09 toolChipLabel', () => {
  it('uses friendly names for known tools, never raw function names with underscores', () => {
    const label = toolChipLabel('validate_archjson_file');
    expect(label).toBe('Validate diagram file');
    expect(label).not.toContain('_');
    expect(toolChipLabel('some_unknown_tool')).not.toContain('_');
  });
});

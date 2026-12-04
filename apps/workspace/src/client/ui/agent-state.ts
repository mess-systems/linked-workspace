// SPDX-License-Identifier: AGPL-3.0-only
/**
 * L-09: agent dock state machine + error mapping. Pure — unit-tested.
 * States: unconfigured | empty | thinking | draft | error (data-agent-state).
 */
export type AgentState = 'unconfigured' | 'empty' | 'thinking' | 'draft' | 'error';

export type AgentStateInput = {
  enabled: boolean;
  running: boolean;
  hasProposal: boolean;
  hasError: boolean;
};

export function agentStateFor(input: AgentStateInput): AgentState {
  if (!input.enabled) return 'unconfigured';
  if (input.hasError) return 'error';
  if (input.running) return 'thinking';
  if (input.hasProposal) return 'draft';
  return 'empty';
}

export type AgentErrorKind = 'auth' | 'network' | 'timeout' | 'model' | 'other';

/** Map a raw agent/HTTP error message to a stable errorKind (unit-tested). */
export function errorKindFor(message: string): AgentErrorKind {
  const m = message.toLowerCase();
  if (/401|403|unauthorized|forbidden|api key|invalid api key|auth/.test(m)) return 'auth';
  if (/timed? ?out|timeout|abort/.test(m)) return 'timeout';
  if (/econnrefused|fetch failed|network|socket|dns|unreachable/.test(m)) return 'network';
  if (/model .*not found|unknown model|no model|model/.test(m) && /not found|unknown|no /.test(m)) return 'model';
  return 'other';
}

/** i18n key for the human-readable error text. */
export function agentErrorKey(kind: AgentErrorKind): string {
  return `agent.error.${kind}`;
}

/** Friendly tool chip labels (not raw function names). */
const TOOL_LABELS: Record<string, string> = {
  read_text_file: 'Read file',
  validate_archjson_file: 'Validate diagram file',
  write_archjson_file: 'Write diagram file',
  archjson_schema_hints: 'Read schema hints',
  render_png: 'Render PNG preview',
};

export function toolChipLabel(name: string): string {
  return TOOL_LABELS[name] ?? name.replace(/_/g, ' ');
}

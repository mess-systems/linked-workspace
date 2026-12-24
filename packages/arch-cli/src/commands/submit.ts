// SPDX-License-Identifier: AGPL-3.0-only
import { loadArchProject, type ArchProject, type RequirementModule } from '@linked-workspace/arch-core';

// The workspace serves stateless MCP requests. Use the same authorization,
// revision, secret checks and pending document preview as an interactive client.
async function call(server: string, name: string, args: Record<string, unknown>) {
  const url = new URL(server);
  if (url.pathname === '/') url.pathname = '/mcp';
  const response = await fetch(url, {
    method: 'POST', redirect: 'error',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': '2025-11-25' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  });
  if (!response.ok) throw new Error(name + ' failed: HTTP ' + response.status);
  const raw = await response.text();
  const body = response.headers.get('content-type')?.includes('text/event-stream')
    ? raw.split(/\r?\n/).filter(line => line.startsWith('data:')).at(-1)?.slice(5) : raw;
  const { result, error } = JSON.parse(body ?? '{}');
  if (error || !result || result.isError || !result.structuredContent) {
    throw new Error(name + ' failed: ' + (result?.structuredContent?.code ?? error?.code ?? 'invalid response'));
  }
  return result.structuredContent;
}

export async function submit(server: string, modelId: string, reason: string,
  change: RequirementModule | ((project: ArchProject) => ArchProject)) {
  const { project, revision } = await call(server, 'get_model', { modelId });
  const payload = typeof change === 'function'
    ? { archjson: JSON.stringify(change(loadArchProject(JSON.stringify(project)))) }
    : { requirements: change };
  const output = await call(server, 'canvas_import', {
    modelId, baseRevision: revision, reason, source: { kind: 'import' }, ...payload,
  });
  console.log('Pending proposal ' + output.proposalId);
}

// SPDX-License-Identifier: AGPL-3.0-only
/**
 * MCP server (LW-FR-AGT-005): read-only by default; writes are proposals.
 *
 * Exposes JSON-RPC 2.0 methods over HTTP at /mcp:
 *   tools/list       → read_model, validate_archjson
 *   tools/call       → read_model returns the model JSON;
 *                      validate_archjson checks a document against the schema;
 *                      write_model returns a proposal id (never writes the file).
 */
import { loadArchProject, parseArchProjectValue } from '@linked-workspace/arch-core';
import { readModel } from './models.js';
import { readPage } from './pages.js';

export type McpTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export const MCP_TOOLS: McpTool[] = [
  {
    name: 'read_model',
    description: 'Read an .archjson model from the workspace by id.',
    inputSchema: {
      type: 'object',
      properties: { modelId: { type: 'string' } },
      required: ['modelId'],
    },
  },
  {
    name: 'validate_archjson',
    description: 'Validate an .archjson document against the schema. Returns ok or errors.',
    inputSchema: {
      type: 'object',
      properties: { json: { type: 'string' } },
      required: ['json'],
    },
  },
  {
    name: 'write_model',
    description:
      'Propose a model change. Returns a proposal id; the file is not modified until a human applies it.',
    inputSchema: {
      type: 'object',
      properties: {
        modelId: { type: 'string' },
        project: { type: 'object' },
      },
      required: ['modelId', 'project'],
    },
  },
];

export type McpRequest = {
  jsonrpc: '2.0';
  id: number | string;
  method: string;
  params?: Record<string, unknown>;
};

export type McpResponse =
  | { jsonrpc: '2.0'; id: number | string; result: unknown }
  | { jsonrpc: '2.0'; id: number | string; error: { code: number; message: string } };

export type McpAuthorize = (action: string, resource: Record<string, unknown>) => Promise<boolean>;

export async function handleMcpRequest(
  req: McpRequest,
  archjsonDir: string,
  pagesDir: string,
  proposalStore: Map<string, unknown>,
  authorize?: McpAuthorize,
): Promise<McpResponse> {
  const { id, method, params } = req;
  try {
    if (method === 'tools/list') {
      return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
    }
    if (method === 'tools/call') {
      const name = String(params?.name ?? '');
      const args = (params?.arguments ?? {}) as Record<string, unknown>;
      // LW-FR-ACC-006: every MCP tool call goes through the same PolicyEngine.
      if (authorize) {
        const isWrite = name === 'write_model';
        const allowed = await authorize(isWrite ? 'write' : 'read', { kind: 'mcp', tool: name, args: Object.keys(args) });
        if (!allowed) {
          return { jsonrpc: '2.0', id, error: { code: -32003, message: 'Forbidden by policy' } };
        }
      }
      if (name === 'read_model') {
        const modelId = String(args.modelId ?? '');
        const project = await readModel(archjsonDir, modelId);
        if (!project) {
          return { jsonrpc: '2.0', id, error: { code: -32602, message: `Model not found: ${modelId}` } };
        }
        return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(project) }] } };
      }
      if (name === 'validate_archjson') {
        const jsonRaw = String(args.json ?? '');
        try {
          parseArchProjectValue(JSON.parse(jsonRaw));
          return {
            jsonrpc: '2.0',
            id,
            result: { content: [{ type: 'text', text: JSON.stringify({ ok: true }) }] },
          };
        } catch (e) {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) }) }],
            },
          };
        }
      }
      if (name === 'write_model') {
        // LW-FR-AGT-005: write is a proposal, never a direct file write.
        const modelId = String(args.modelId ?? '');
        const proposalId = `proposal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        proposalStore.set(proposalId, { modelId, project: args.project, time: new Date().toISOString() });
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify({ ok: true, proposalId, note: 'Proposal created. A human must apply it; the file is unchanged.' }),
              },
            ],
          },
        };
      }
      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } };
    }
    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }
    return { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown method: ${method}` } };
  } catch (e) {
    return { jsonrpc: '2.0', id, error: { code: -32603, message: e instanceof Error ? e.message : String(e) } };
  }
}

// SPDX-License-Identifier: AGPL-3.0-only
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { tool } from 'ai';
import { z } from 'zod';
import { renderArchJsonToPngBuffer } from '@linked-workspace/arch-render/headless';
import { ARCH_ELEMENT_SEMANTICS, ARCH_RELATION_TYPES } from '@linked-workspace/arch-core';
import { loadArchProject } from '@linked-workspace/arch-core';

/** Max UTF-8 bytes for read_text_file (reference fixtures fit below this). */
export const AGENT_READ_TEXT_MAX_BYTES = 600_000;

const REFERENCE_ARCHJSON_FILES = [
  'tools/fixtures/arch-diagram/minimal-smoke.archjson',
  'tools/fixtures/arch-diagram/medium-smoke.archjson',
  'tools/fixtures/arch-diagram/integration-example.archjson',
  'tools/fixtures/arch-diagram/sample.archjson',
] as const;

const STRUCTURAL_RULES = `
ArchProject shape (Zod — invalid JSON is rejected):

TOP-LEVEL: name (required non-empty string), elements[], relations[], views[] (min 1). Optional timeLayers[]. No version field; NO other top-level shapes.

ELEMENTS: id, type (enum from elementTypes), name, optional description/documentation/tags/properties. Elements MUST NOT contain x, y, viewNodes, or any layout. NEVER nest coordinates inside elements.

RELATIONS: id, type (enum from relationTypes), source, target (both MUST be elements[].id strings — not pseudo-node ids). Optional label, properties.

PROPERTIES: On elements and relations, properties is string→string ONLY. Use "25" not 25. Non-string values cause validation failure.

VIEWS: Each view has id, name, viewNodes[], viewEdges[]. viewNodes are { elementId, x, y } where elementId references elements[].id. viewEdges are { relationId } referencing relations[].id. Do NOT put views[].elements or views[].relations arrays — those are invalid.

TIME EVOLUTION: Put as-is in base elements/relations/views. Put target-state deltas in timeLayers[] with elementDeltas, relationDeltas, viewPatches — NOT a second view pretending to be a patch list.

REFERENCE FILES (relative to --cwd when cwd is repo root): Read one with read_text_file before authoring:
${REFERENCE_ARCHJSON_FILES.map((p) => `- ${p}`).join('\n')}
`.trim();

function archJsonSchemaHintsPayload() {
  const elementTypes = Object.keys(ARCH_ELEMENT_SEMANTICS).sort();
  const relationTypes = Object.keys(ARCH_RELATION_TYPES).sort();
  return {
    elementTypes,
    relationTypes,
    referenceArchjsonRelativePaths: [...REFERENCE_ARCHJSON_FILES],
    structuralRules: STRUCTURAL_RULES,
    mappingHints:
      'Use ONLY these exact strings for elements[].type and relations[].type. Do not use informal names (host, switch, lan, router) as type — put those in name, description, or properties. Examples: PC/workstation → NODE or DEVICE; physical/virtual switch → DEVICE; LAN segment → COMMUNICATION_NETWORK; API gateway/router/firewall → APPLICATION_COMPONENT or NODE; application/service → APPLICATION_SERVICE or APPLICATION_COMPONENT; database/queue/cache → SYSTEM_SOFTWARE; external system → APPLICATION_COMPONENT; relationships/traffic → FLOW or SERVING.',
  };
}

function assertPathInsideRoot(root: string, target: string): void {
  const rel = relative(resolve(root), resolve(target));
  if (rel.startsWith('..') || rel === '..') {
    throw new Error('Path escapes working directory');
  }
  // L-08: the settings/ segment holds secrets (agent API key) — the agent
  // must never read or write it, even inside the sandbox.
  if (rel.split(/[\\/]/).includes('settings')) {
    throw new Error('Path segment "settings" is not accessible to the agent');
  }
}

/** Optional hook for HTTP/CLI runners to recover the last validated ArchProject JSON string. */
export type DiagramAgentCapture = {
  lastValidJson?: string;
};

/**
 * Tools for the diagram agent: validate `.archjson`, write files under {@link cwd}, render PNG via headless canvas.
 */
export function createDiagramAgentTools(cwd: string, capture?: DiagramAgentCapture) {
  const root = resolve(cwd);

  return {
    archjson_schema_hints: tool({
      description:
        'Returns allowed element/relation type enums, structuralRules (read carefully), and referenceArchjsonRelativePaths. Call FIRST before authoring JSON.',
      inputSchema: z.object({}),
      execute: async () => archJsonSchemaHintsPayload(),
    }),

    read_text_file: tool({
      description:
        'Read a UTF-8 text file under the agent working directory (--cwd). Use to load a reference .archjson (e.g. tools/fixtures/arch-diagram/sample.archjson) before building your own project. Same path sandbox as write.',
      inputSchema: z.object({
        relativePath: z
          .string()
          .describe('Path relative to cwd, e.g. tools/fixtures/arch-diagram/sample.archjson'),
      }),
      execute: async ({ relativePath }) => {
        let target: string;
        try {
          target = resolve(root, relativePath);
          assertPathInsideRoot(root, target);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          return { ok: false as const, error: msg };
        }
        try {
          const st = await stat(target);
          if (st.size > AGENT_READ_TEXT_MAX_BYTES) {
            return {
              ok: false as const,
              path: target,
              error: `File too large (${st.size} bytes; max ${AGENT_READ_TEXT_MAX_BYTES})`,
            };
          }
          const content = await readFile(target, 'utf8');
          return {
            ok: true as const,
            path: target,
            byteLength: Buffer.byteLength(content, 'utf8'),
            content,
          };
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          return { ok: false as const, path: target, error: msg };
        }
      },
    }),

    validate_archjson_file: tool({
      description:
        'Read and validate a .archjson file under the agent working directory. Use this when the user gives a file path (relative to --cwd). Preferred over guessing file contents.',
      inputSchema: z.object({
        relativePath: z
          .string()
          .describe('Path relative to cwd, e.g. tools/fixtures/arch-diagram/sample.archjson'),
      }),
      execute: async ({ relativePath }) => {
        let target: string;
        try {
          target = resolve(root, relativePath);
          assertPathInsideRoot(root, target);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          return { ok: false as const, error: msg };
        }
        try {
          const raw = await readFile(target, 'utf8');
          const project = loadArchProject(raw);
          if (capture) capture.lastValidJson = raw;
          return {
            ok: true as const,
            path: target,
            name: project.name,
            elementCount: project.elements.length,
            relationCount: project.relations.length,
            viewIds: project.views.map((v) => v.id),
          };
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          return { ok: false as const, path: target, error: msg };
        }
      },
    }),

    validate_archjson: tool({
      description:
        'Validate a ArchProject JSON string (.archjson). Use when the user pasted JSON or you have the raw text — not when they only gave a file path.',
      inputSchema: z.object({
        json: z.string().describe('Full ArchProject JSON text (version 2).'),
      }),
      execute: async ({ json }) => {
        try {
          const project = loadArchProject(json);
          if (capture) capture.lastValidJson = json;
          return {
            ok: true as const,
            name: project.name,
            elementCount: project.elements.length,
            relationCount: project.relations.length,
            viewIds: project.views.map((v) => v.id),
          };
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          return { ok: false as const, error: msg };
        }
      },
    }),

    write_archjson_file: tool({
      description:
        'Validate then write ArchProject JSON to a path relative to the agent working directory. Creates parent directories.',
      inputSchema: z.object({
        relativePath: z
          .string()
          .describe('Relative path, e.g. out/my-diagram.archjson (no .. segments).'),
        json: z.string().describe('Full ArchProject JSON string.'),
      }),
      execute: async ({ relativePath, json }) => {
        try {
          loadArchProject(json);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          return { ok: false as const, error: `Validation failed: ${msg}` };
        }
        if (capture) capture.lastValidJson = json;
        let target: string;
        try {
          target = resolve(root, relativePath);
          assertPathInsideRoot(root, target);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          return { ok: false as const, error: msg };
        }
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, json, 'utf8');
        return { ok: true as const, path: target };
      },
    }),

    render_diagram_png: tool({
      description:
        'Render an existing .archjson file (relative path) to PNG using @napi-rs/canvas and the shared diagram draw pipeline.',
      inputSchema: z.object({
        inputRelativePath: z.string().describe('Relative path to a validated .archjson file.'),
        outputRelativePath: z.string().describe('Relative path for the output .png file.'),
        viewId: z.string().optional().describe('View id; defaults to default or first view.'),
        timeLayerId: z
          .string()
          .optional()
          .describe('Time layer id to compose, or omit / "base" for canonical base state.'),
      }),
      execute: async ({ inputRelativePath, outputRelativePath, viewId, timeLayerId }) => {
        let inputPath: string;
        let outPath: string;
        try {
          inputPath = resolve(root, inputRelativePath);
          outPath = resolve(root, outputRelativePath);
          assertPathInsideRoot(root, inputPath);
          assertPathInsideRoot(root, outPath);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          return { ok: false as const, error: msg };
        }
        try {
          const raw = await readFile(inputPath, 'utf8');
          loadArchProject(raw);
          const tlRaw = timeLayerId?.trim();
          const timeLayerOpt =
            tlRaw === undefined || tlRaw === '' || tlRaw === 'base' ? undefined : tlRaw;
          const buf = await renderArchJsonToPngBuffer(raw, {
            viewId,
            timeLayerId: timeLayerOpt,
          });
          await mkdir(dirname(outPath), { recursive: true });
          await writeFile(outPath, buf);
          return { ok: true as const, bytes: buf.length, path: outPath };
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          return { ok: false as const, error: msg };
        }
      },
    }),
  };
}

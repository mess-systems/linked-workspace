// SPDX-License-Identifier: AGPL-3.0-only
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { tool } from 'ai';
import { z } from 'zod';
import { renderArchJsonToPngBuffer } from '@linked-workspace/arch-render/headless';
import { ARCH_ELEMENT_SEMANTICS, ARCH_RELATION_TYPES } from '@linked-workspace/arch-core';
import { loadArchProject, stringifyArchProject, findView, type ArchProject } from '@linked-workspace/arch-core';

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
  /**
   * Current working project JSON for incremental edits. Initialized from the
   * room project when present; updated by apply_operations so the agent never
   * needs to regenerate the full document for each change.
   */
  currentProjectJson?: string;
};

/**
 * Incremental operation for apply_operations. Mirrors the canvas_act
 * operation shapes but simplified for the agent toolset.
 */
const incrementalOperationSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('add_element'),
    type: z.string().min(1).describe('UPPER_SNAKE_CASE catalog id, e.g. APPLICATION_COMPONENT'),
    name: z.string().min(1),
    description: z.string().optional(),
    tempId: z.string().optional().describe('Local alias for later ops in this call'),
  }),
  z.object({
    op: z.literal('add_relation'),
    type: z.string().min(1).describe('UPPER_SNAKE_CASE catalog id, e.g. SERVING, FLOW'),
    source: z.string().min(1).describe('Element id or tempId from this call'),
    target: z.string().min(1).describe('Element id or tempId from this call'),
    tempId: z.string().optional(),
  }),
  z.object({
    op: z.literal('update_element'),
    ref: z.string().min(1).describe('Element id or tempId from this call'),
    set: z.record(z.string(), z.unknown()).describe('Fields to update: name, description, documentation, tags, properties'),
  }),
  z.object({
    op: z.literal('remove'),
    ref: z.string().min(1).describe('Element or relation id to remove'),
  }),
  z.object({
    op: z.literal('place'),
    ref: z.string().min(1).describe('Element id or tempId from this call'),
    x: z.number(),
    y: z.number(),
    w: z.number().positive().optional(),
    h: z.number().positive().optional(),
  }),
]);

export type IncrementalOperation = z.infer<typeof incrementalOperationSchema>;

/**
 * Apply incremental operations to a project (mutates a copy). Returns the
 * updated project. tempId aliases are resolved within the same call.
 * Also syncs viewEdges for relations whose endpoints are both placed.
 * `activeViewId` selects the target view for `place` and viewEdge sync;
 * when omitted, the default/first view is used.
 */
export function applyIncrementalOperations(
  project: ArchProject,
  operations: IncrementalOperation[],
  activeViewId?: string,
): ArchProject {
  const next = structuredClone(project);
  const view = findView(next, activeViewId);
  const tempIds = new Map<string, string>();
  const takenElements = new Set(next.elements.map((e) => e.id));
  const takenRelations = new Set(next.relations.map((r) => r.id));

  const resolveRef = (ref: string): string => tempIds.get(ref) ?? ref;
  const newId = (prefix: string, seed: string, taken: Set<string>): string => {
    const base = `${prefix}-${seed.replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 24)}`;
    if (!taken.has(base)) return base;
    let i = 2;
    while (taken.has(`${base}-${i}`)) i++;
    return `${base}-${i}`;
  };

  for (const op of operations) {
    switch (op.op) {
      case 'add_element': {
        const id = newId('el', op.tempId ?? op.name, takenElements);
        next.elements.push({
          id,
          type: op.type as (typeof next.elements)[number]['type'],
          name: op.name,
          ...(op.description ? { description: op.description } : {}),
        });
        takenElements.add(id);
        if (op.tempId) tempIds.set(op.tempId, id);
        break;
      }
      case 'add_relation': {
        const id = newId('rel', op.tempId ?? `${op.source}-${op.target}`, takenRelations);
        next.relations.push({
          id,
          type: op.type as (typeof next.relations)[number]['type'],
          source: resolveRef(op.source),
          target: resolveRef(op.target),
        });
        takenRelations.add(id);
        if (op.tempId) tempIds.set(op.tempId, id);
        break;
      }
      case 'update_element': {
        const id = resolveRef(op.ref);
        const el = next.elements.find((e) => e.id === id);
        if (el) Object.assign(el, op.set);
        break;
      }
      case 'remove': {
        const id = resolveRef(op.ref);
        const before = next.elements.length;
        next.elements = next.elements.filter((e) => e.id !== id);
        if (next.elements.length === before) {
          next.relations = next.relations.filter((r) => r.id !== id);
        } else {
          next.relations = next.relations.filter((r) => r.source !== id && r.target !== id);
          for (const v of next.views) {
            v.viewNodes = v.viewNodes.filter((vn) => vn.elementId !== id);
            const relIds = new Set(next.relations.map((r) => r.id));
            v.viewEdges = v.viewEdges.filter((ve) => relIds.has(ve.relationId));
          }
        }
        break;
      }
      case 'place': {
        const id = resolveRef(op.ref);
        let vn = view.viewNodes.find((n) => n.elementId === id);
        if (!vn) {
          vn = { elementId: id, x: op.x, y: op.y };
          view.viewNodes.push(vn);
        }
        vn.x = op.x;
        vn.y = op.y;
        if (op.w !== undefined) vn.width = op.w;
        if (op.h !== undefined) vn.height = op.h;
        break;
      }
    }
  }

  // Sync viewEdges: ensure every relation whose endpoints are both placed has a viewEdge.
  const placedIds = new Set(view.viewNodes.map((vn) => vn.elementId));
  const existingEdgeRelIds = new Set(view.viewEdges.map((ve) => ve.relationId));
  for (const rel of next.relations) {
    if (!placedIds.has(rel.source) || !placedIds.has(rel.target)) continue;
    if (existingEdgeRelIds.has(rel.id)) continue;
    view.viewEdges.push({ relationId: rel.id });
    existingEdgeRelIds.add(rel.id);
  }

  return next;
}

/**
 * Tools for the diagram agent: validate `.archjson`, write files under {@link cwd}, render PNG via headless canvas.
 * `activeViewId` is the user's currently active view; it is the default target
 * for `place` operations, viewEdge sync, and `render_diagram_png`.
 */
export function createDiagramAgentTools(
  cwd: string,
  capture?: DiagramAgentCapture,
  initialProjectJson?: string,
  activeViewId?: string,
) {
  const root = resolve(cwd);
  if (capture && initialProjectJson && !capture.currentProjectJson) {
    capture.currentProjectJson = initialProjectJson;
  }

  /** Get the current working project, parsing from capture state. */
  const getCurrentProject = (): ArchProject | null => {
    if (!capture?.currentProjectJson) return null;
    try {
      return loadArchProject(capture.currentProjectJson);
    } catch {
      return null;
    }
  };

  /** Set the current working project and lastValidJson. */
  const setCurrentProject = (project: ArchProject): void => {
    if (!capture) return;
    const json = stringifyArchProject(project);
    capture.currentProjectJson = json;
    capture.lastValidJson = json;
  };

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
          if (capture) {
            capture.lastValidJson = raw;
            capture.currentProjectJson = raw;
          }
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
        'Validate an ArchProject JSON string (.archjson). Pass the raw JSON text directly as the "json" parameter. Do NOT wrap it in another JSON object or stringify it twice. ' +
        'For incremental edits to an existing diagram, prefer apply_operations instead.',
      inputSchema: z.object({
        json: z.string().describe('Raw ArchProject JSON text (the actual JSON content, not a stringified wrapper).'),
      }),
      execute: async ({ json }) => {
        try {
          const project = loadArchProject(json);
          if (capture) {
            capture.lastValidJson = json;
            capture.currentProjectJson = json;
          }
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

    apply_operations: tool({
      description:
        'Apply incremental operations (add_element, add_relation, update_element, remove, place) to the current working project without regenerating the full JSON. ' +
        'Use this for editing an existing diagram: send only the changes, not the whole document. ' +
        'The current project starts from the room diagram (when provided) or the last validated/written project. ' +
        'Use tempId to alias newly created elements within the same call. ' +
        'place operations target the user\'s active view; viewEdges are synced automatically on that view for relations whose endpoints are placed.',
      inputSchema: z.object({
        operations: z.array(incrementalOperationSchema).min(1).max(200)
          .describe('Incremental operations to apply. Use tempId to reference new elements within the same call.'),
      }),
      execute: async ({ operations }) => {
        const current = getCurrentProject();
        if (!current) {
          return { ok: false as const, error: 'No current project. Validate or write a project first, or provide a room diagram.' };
        }
        try {
          const updated = applyIncrementalOperations(current, operations, activeViewId);
          setCurrentProject(updated);
          return {
            ok: true as const,
            name: updated.name,
            elementCount: updated.elements.length,
            relationCount: updated.relations.length,
            viewIds: updated.views.map((v) => v.id),
            appliedCount: operations.length,
            activeViewId: activeViewId ?? null,
          };
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          return { ok: false as const, error: msg };
        }
      },
    }),

    write_current_project: tool({
      description:
        'Write the current working project (built up via apply_operations or validate_archjson) to a file. ' +
        'Use this instead of write_archjson_file when you have been making incremental edits. No need to paste the full JSON again.',
      inputSchema: z.object({
        relativePath: z
          .string()
          .describe('Relative path, e.g. out/my-diagram.archjson (no .. segments).'),
      }),
      execute: async ({ relativePath }) => {
        const current = getCurrentProject();
        if (!current) {
          return { ok: false as const, error: 'No current project to write. Use apply_operations or validate_archjson first.' };
        }
        let target: string;
        try {
          target = resolve(root, relativePath);
          assertPathInsideRoot(root, target);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          return { ok: false as const, error: msg };
        }
        const json = stringifyArchProject(current);
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, json, 'utf8');
        return { ok: true as const, path: target, byteLength: Buffer.byteLength(json, 'utf8') };
      },
    }),

    write_archjson_file: tool({
      description:
        'Validate then write ArchProject JSON to a path relative to the agent working directory. Creates parent directories. ' +
        'For incremental edits to an existing diagram, prefer apply_operations + write_current_project instead of regenerating the full JSON.',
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
        if (capture) {
          capture.lastValidJson = json;
          capture.currentProjectJson = json;
        }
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
        'Render an existing .archjson file (relative path) to PNG using @napi-rs/canvas and the shared diagram draw pipeline. ' +
        'When viewId is omitted, the user\'s active view is used.',
      inputSchema: z.object({
        inputRelativePath: z.string().describe('Relative path to a validated .archjson file.'),
        outputRelativePath: z.string().describe('Relative path for the output .png file.'),
        viewId: z.string().optional().describe('View id; defaults to the user\'s active view, then default or first view.'),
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
            viewId: viewId ?? activeViewId,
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

// SPDX-License-Identifier: AGPL-3.0-only
import { resolveRenderModel, resolveRenderModelForView } from '../editor/render-view.js';
import type { ArchProject } from '../schema/arch-project.js';
import type { DiagramEdge, DiagramNode, DiagramSpec } from '../schema/diagram-spec.js';

/** Escape text for safe use inside Markdown (inline, no raw newlines). */
function inlineMd(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function code(s: string): string {
  return `\`${s.replace(/`/g, "'")}\``;
}

function formatPropsBlock(props: Record<string, string> | undefined, label: string): string {
  if (!props || Object.keys(props).length === 0) return '';
  const inner = Object.entries(props)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `  - **${inlineMd(k)}:** ${inlineMd(v)}`)
    .join('\n');
  return `- **${label}**\n${inner}`;
}

function renderNodeMd(n: DiagramNode): string {
  const propsBlock = formatPropsBlock(n.properties, 'Properties');
  return [
    `### ${inlineMd(n.title)}`,
    ``,
    `- **id:** ${code(n.id)}`,
    `- **type:** ${code(n.type)}`,
    `- **subtitle:** ${inlineMd(n.subtitle)}`,
    `- **position:** world x=${n.x}, y=${n.y}`,
    propsBlock,
    ``,
  ]
    .filter((line) => line !== '')
    .join('\n');
}

function renderEdgeMd(e: DiagramEdge, nodeById: Map<string, DiagramNode>): string {
  const src = nodeById.get(e.source);
  const tgt = nodeById.get(e.target);
  const srcTitle = src?.title ?? e.source;
  const tgtTitle = tgt?.title ?? e.target;
  const lines = [
    `- **Connection:** ${inlineMd(srcTitle)} → ${inlineMd(tgtTitle)} (${code(e.label)})`,
    `  - **edge id:** ${code(e.id)}`,
    `  - **source id:** ${code(e.source)}`,
    `  - **target id:** ${code(e.target)}`,
  ];
  if (e.properties && Object.keys(e.properties).length > 0) {
    lines.push(`  - **Edge properties**`);
    for (const [k, v] of Object.entries(e.properties).sort(([a], [b]) => a.localeCompare(b))) {
      lines.push(`    - **${inlineMd(k)}:** ${inlineMd(v)}`);
    }
  }
  lines.push('');
  return lines.join('\n');
}

/**
 * Markdown describing the diagram spec (same information as semantic HTML).
 * Used when `lightpanda fetch` fails on localhost (e.g. WSL2 timeouts) so export still succeeds.
 */
export function renderDiagramMarkdown(spec: DiagramSpec, options?: { title?: string }): string {
  const title = options?.title ?? 'Architecture diagram';
  const nodeById = new Map(spec.nodes.map((n) => [n.id, n]));
  const summary = `This document describes ${spec.nodes.length} node(s) and ${spec.edges.length} connection(s).`;
  const nodes = spec.nodes.map(renderNodeMd).join('\n');
  const edges = spec.edges.map((e) => renderEdgeMd(e, nodeById)).join('\n');

  return [
    `# ${inlineMd(title)}`,
    ``,
    summary,
    ``,
    `## Nodes`,
    ``,
    nodes,
    `## Connections`,
    ``,
    edges,
  ].join('\n');
}

/**
 * Renders Markdown for an `ArchProject`: one resolved view, or every view
 * separated by `---` when `viewId` is omitted and the project has multiple views.
 */
export function renderArchProjectToMarkdown(
  project: ArchProject,
  options: { baseTitle: string; viewId?: string },
): string {
  const { baseTitle, viewId } = options;
  if (viewId !== undefined) {
    return renderDiagramMarkdown(resolveRenderModel(project, viewId), { title: baseTitle });
  }
  if (project.views.length <= 1) {
    return renderDiagramMarkdown(resolveRenderModel(project), { title: baseTitle });
  }
  return project.views
    .map((v) =>
      renderDiagramMarkdown(resolveRenderModelForView(project, v), {
        title: `${baseTitle} — ${v.name} (${v.id})`,
      }),
    )
    .join('\n\n---\n\n');
}

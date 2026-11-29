// SPDX-License-Identifier: AGPL-3.0-only
import { resolveRenderModel, resolveRenderModelForView } from '../editor/render-view.js';
import type { ArchProject } from '../schema/arch-project.js';
import type { DiagramEdge, DiagramNode, DiagramSpec } from '../schema/diagram-spec.js';

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderPropertiesDl(props: Record<string, string> | undefined): string {
  if (!props || Object.keys(props).length === 0) return '';
  const rows = Object.entries(props)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `    <dt>${escapeHtml(k)}</dt>\n    <dd>${escapeHtml(v)}</dd>`)
    .join('\n');
  return `  <h4>Properties</h4>\n  <dl>\n${rows}\n  </dl>\n`;
}

function renderNodeSection(n: DiagramNode): string {
  const propsBlock = renderPropertiesDl(n.properties);
  return `<section data-node-id="${escapeHtml(n.id)}" role="region" aria-label="Node ${escapeHtml(n.title)}">
  <h3>${escapeHtml(n.title)}</h3>
  <dl>
    <dt>id</dt><dd><code>${escapeHtml(n.id)}</code></dd>
    <dt>type</dt><dd><code>${escapeHtml(n.type)}</code></dd>
    <dt>subtitle</dt><dd>${escapeHtml(n.subtitle)}</dd>
    <dt>position</dt><dd>world x=${n.x}, y=${n.y}</dd>
  </dl>
${propsBlock}</section>`;
}

function renderEdgePropertiesInner(props: Record<string, string> | undefined): string {
  if (!props || Object.keys(props).length === 0) return '';
  const rows = Object.entries(props)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `      <dt>${escapeHtml(k)}</dt>\n      <dd>${escapeHtml(v)}</dd>`)
    .join('\n');
  return `    <h4>Edge properties</h4>\n    <dl>\n${rows}\n    </dl>\n`;
}

function renderEdgeItem(e: DiagramEdge, nodeById: Map<string, DiagramNode>): string {
  const src = nodeById.get(e.source);
  const tgt = nodeById.get(e.target);
  const srcTitle = src?.title ?? e.source;
  const tgtTitle = tgt?.title ?? e.target;
  const propsBlock = renderEdgePropertiesInner(e.properties);
  return `  <li>
    <p><strong>Connection:</strong> ${escapeHtml(srcTitle)} → ${escapeHtml(tgtTitle)} (<code>${escapeHtml(e.label)}</code>)</p>
    <dl>
      <dt>edge id</dt><dd><code>${escapeHtml(e.id)}</code></dd>
      <dt>source id</dt><dd><code>${escapeHtml(e.source)}</code></dd>
      <dt>target id</dt><dd><code>${escapeHtml(e.target)}</code></dd>
    </dl>
${propsBlock}  </li>`;
}

/**
 * Full HTML document with semantic regions for Lightpanda Markdown dump
 * (`lightpanda fetch --dump markdown <url>`).
 */
export function renderDiagramSemanticHtml(spec: DiagramSpec, options?: { title?: string }): string {
  const title = options?.title ?? 'Architecture diagram';
  const nodeById = new Map(spec.nodes.map((n) => [n.id, n]));
  const summary = `This document describes ${spec.nodes.length} node(s) and ${spec.edges.length} connection(s).`;
  const nodeBlocks = spec.nodes.map(renderNodeSection).join('\n\n');
  const edgeItems = spec.edges.map((e) => renderEdgeItem(e, nodeById)).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
</head>
<body>
<main aria-labelledby="diagram-title">
  <h1 id="diagram-title">${escapeHtml(title)}</h1>
  <p>${escapeHtml(summary)}</p>

  <h2>Nodes</h2>
${nodeBlocks}

  <h2 id="connections">Connections</h2>
  <ul>
${edgeItems}
  </ul>
</main>
</body>
</html>
`;
}

/** Same as {@link renderDiagramSemanticHtml} but driven by an `ArchProject` and optional view filter. */
export function renderArchProjectToSemanticHtml(
  project: ArchProject,
  options: { baseTitle: string; viewId?: string },
): string {
  const { baseTitle, viewId } = options;
  if (viewId !== undefined) {
    return renderDiagramSemanticHtml(resolveRenderModel(project, viewId), { title: baseTitle });
  }
  if (project.views.length <= 1) {
    return renderDiagramSemanticHtml(resolveRenderModel(project), { title: baseTitle });
  }
  const blocks = project.views.map((v) => {
    const spec = resolveRenderModelForView(project, v);
    const inner = renderDiagramSemanticHtml(spec, {
      title: `${baseTitle} — ${v.name} (${v.id})`,
    });
    const bodyMatch = inner.match(/<body[^>]*>([\s\S]*)<\/body>/i);
    const body = bodyMatch ? bodyMatch[1]!.trim() : inner;
    return `<article data-view-id="${escapeHtml(v.id)}" aria-label="View ${escapeHtml(v.name)}">\n${body}\n</article>`;
  });
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(baseTitle)}</title>
</head>
<body>
${blocks.join('\n<hr />\n')}
</body>
</html>`;
}

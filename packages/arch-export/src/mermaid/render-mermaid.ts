// SPDX-License-Identifier: AGPL-3.0-only
import type { DiagramNode, DiagramSpec } from '../schema/diagram-spec.js';
import {
  resolveFlowFromRelationType,
  type ArchRelationType,
  type EdgeFlow,
} from '../../../arch-core/src/schema/arch-types.js';

export type MermaidFrame = {
  id: string;
  label: string;
  memberElementIds: readonly string[];
};

function sanitizeId(id: string): string {
  return id.replace(/[^A-Za-z0-9_]/g, '_');
}

function escLabel(s: string): string {
  return s.replace(/"/g, '#quot;');
}

function mermaidArrow(flow: EdgeFlow | undefined, relationType: ArchRelationType | undefined): string {
  const resolved =
    flow ?? (relationType ? resolveFlowFromRelationType(relationType) : 'read');
  return resolved === 'async' || resolved === 'feedback' ? '-.->' : '-->';
}

/**
 * Active-view flowchart. Manual waypoints and named handles are ignored —
 * Mermaid only supports simple source→target links (one arrow per edge).
 */
export function renderMermaidFlowchart(
  spec: DiagramSpec,
  options?: { frames?: readonly MermaidFrame[] },
): string {
  const lines: string[] = ['flowchart LR'];
  const frames = options?.frames ?? [];
  const plainNodes = spec.nodes.filter((n) => n.type !== 'GROUPING');
  const nodeLine = (n: DiagramNode): string => `${sanitizeId(n.id)}["${escLabel(n.title || n.id)}"]`;
  const inFrame = new Set<string>();
  for (const f of frames) {
    const members = new Set(f.memberElementIds);
    const grouped = plainNodes.filter((n) => n.archElementId && members.has(n.archElementId));
    if (grouped.length === 0) continue;
    lines.push(`  subgraph ${sanitizeId(f.id)}["${escLabel(f.label)}"]`);
    for (const m of grouped) {
      lines.push(`    ${nodeLine(m)}`);
      inFrame.add(m.id);
    }
    lines.push('  end');
  }
  for (const n of plainNodes) {
    if (!inFrame.has(n.id)) lines.push(`  ${nodeLine(n)}`);
  }
  for (const e of spec.edges) {
    const arrow = mermaidArrow(e.flow, e.relationType);
    const lbl = e.label.trim().length > 0 ? `|${escLabel(e.label.trim())}|` : '';
    lines.push(`  ${sanitizeId(e.source)} ${arrow}${lbl} ${sanitizeId(e.target)}`);
  }
  return lines.join('\n') + '\n';
}

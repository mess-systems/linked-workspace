// SPDX-License-Identifier: AGPL-3.0-only
import type { ArchAspect, ArchElementType, EdgeFlow } from '@linked-workspace/arch-core';
import { ARCH_ELEMENT_SEMANTICS } from '@linked-workspace/arch-core';
import type { RenderView } from '@linked-workspace/arch-core';
import { FONT_SANS } from './fonts.js';
import { resolveFlow, resolveFlowArrowStyle } from './flow.js';
import type { ResolvedPresentation } from './theme.js';

export type LegendTypeEntry = { label: string; color: string };
export type LegendFlowEntry = { flow: EdgeFlow; color: string; dash: number[] };

export type LegendModel = {
  types: LegendTypeEntry[];
  flows: LegendFlowEntry[];
};

/**
 * Derive the legend from what the diagram actually uses: one swatch per
 * element type present (GROUPING frames are structural, not legend-worthy)
 * and one line sample per edge flow class present. Colours resolve from the
 * resolved presentation passed by argument (lw-chg-032 P7.4/P7.5).
 */
export function computeLegendModel(spec: RenderView, pres: ResolvedPresentation): LegendModel {
  const theme = pres.theme;
  const aspectStroke = (aspect: ArchAspect): string => theme.layer[aspect].stroke;

  const typeColors = new Map<string, string>();
  for (const node of spec.nodes ?? []) {
    if (node.type === 'GROUPING') continue;
    if (typeColors.has(node.type)) continue;
    const def = ARCH_ELEMENT_SEMANTICS[node.type as ArchElementType];
    const fallback = def ? aspectStroke(def.aspect) : theme.borderStrong;
    typeColors.set(node.type, node.strokeColor ?? fallback);
  }
  const types: LegendTypeEntry[] = [...typeColors.entries()]
    .map(([type, color]) => ({
      label: ARCH_ELEMENT_SEMANTICS[type as ArchElementType]?.label ?? type,
      color,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const flowsSeen = new Set<EdgeFlow>();
  for (const edge of spec.edges ?? []) {
    flowsSeen.add(resolveFlow({ flow: edge.flow, relationType: edge.relationType }));
  }
  const flows: LegendFlowEntry[] = [...flowsSeen]
    .sort((a, b) => a.localeCompare(b))
    .map((flow) => {
      const style = resolveFlowArrowStyle(pres, undefined, flow);
      return { flow, color: style.color, dash: style.dash };
    });

  return { types, flows };
}

function measureLegendText(ctx: CanvasRenderingContext2D, text: string): number {
  if (typeof ctx.measureText === 'function') return ctx.measureText(text).width;
  return text.length * 6;
}

/**
 * Draw the legend panel in **screen space** (bottom-left, fixed size,
 * independent of viewport zoom). Shared by the live canvas and PNG/SVG
 * export so exported diagrams carry the same legend.
 */
export function drawLegend(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  spec: RenderView,
  pres: ResolvedPresentation,
): void {
  const theme = pres.theme;
  const model = computeLegendModel(spec, pres);
  const rows = model.types.length + model.flows.length;
  if (rows === 0) return;

  const pad = 10;
  const rowH = 16;
  const headerH = 18;
  const swatch = 10;
  const sampleLineW = 22;
  const fontPx = 10;

  ctx.save();
  ctx.font = `${fontPx}px ${FONT_SANS}`;
  let maxText = measureLegendText(ctx, 'LEGEND');
  for (const t of model.types) maxText = Math.max(maxText, measureLegendText(ctx, t.label));
  for (const f of model.flows) maxText = Math.max(maxText, measureLegendText(ctx, f.flow));

  const panelW = pad * 2 + sampleLineW + 8 + maxText;
  const panelH = pad * 2 + headerH + rows * rowH;
  const x = 12;
  const y = canvasHeight - panelH - 12;

  ctx.globalAlpha = 0.94;
  ctx.fillStyle = theme.legendBg;
  ctx.strokeStyle = theme.legendBorder;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.rect(x, y, panelW, panelH);
  ctx.fill();
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.fillStyle = theme.labelMuted;
  ctx.fillText('LEGEND', x + pad, y + pad + fontPx);

  let rowY = y + pad + headerH;
  for (const t of model.types) {
    ctx.fillStyle = t.color;
    ctx.beginPath();
    ctx.rect(x + pad + (sampleLineW - swatch) / 2, rowY + (rowH - swatch) / 2 - 1, swatch, swatch);
    ctx.fill();
    ctx.fillStyle = theme.labelOnNode;
    ctx.fillText(t.label, x + pad + sampleLineW + 8, rowY + rowH / 2 + fontPx / 2 - 1);
    rowY += rowH;
  }
  for (const f of model.flows) {
    const cy = rowY + rowH / 2;
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash(f.dash);
    ctx.strokeStyle = f.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + pad, cy);
    ctx.lineTo(x + pad + sampleLineW, cy);
    ctx.stroke();
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
    ctx.fillStyle = f.color;
    ctx.beginPath();
    ctx.moveTo(x + pad + sampleLineW, cy);
    ctx.lineTo(x + pad + sampleLineW - 5, cy - 3);
    ctx.lineTo(x + pad + sampleLineW - 5, cy + 3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = theme.labelOnNode;
    ctx.fillText(f.flow, x + pad + sampleLineW + 8, cy + fontPx / 2 - 1);
    rowY += rowH;
  }
  ctx.restore();
}

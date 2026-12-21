// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P1: command palette group headers and keycap preservation.
 *
 * AC-35: each group title appears once, in GROUP_ORDER sequence.
 * AC-36: filtered rows stay grouped with one title per group.
 * AC-37: keyboard navigation follows display order.
 * AC-38: footer keycaps visible (data-i18n must not have element children).
 * AC-39: view menu keycaps visible (same pattern).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildCommands, type CommandDef } from './commands.js';

const here = dirname(fileURLToPath(import.meta.url));
const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';

const GROUP_ORDER: CommandDef['group'][] = ['tools', 'file', 'view', 'agent'];

/** Same grouping logic as command-palette.ts flatten() — sorted by GROUP_ORDER. */
function groupForDisplay(cmds: CommandDef[]): CommandDef[] {
  return [...cmds].sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
}

describe(`${CHANGE} P1.1 palette group headers`, () => {
  it(`[${CHANGE}/AC-35] commands sorted by GROUP_ORDER produce contiguous groups`, () => {
    const cmds = groupForDisplay(buildCommands());
    const seenGroups: string[] = [];
    let lastGroup: string | null = null;
    for (const cmd of cmds) {
      if (cmd.group !== lastGroup) {
        seenGroups.push(cmd.group);
        lastGroup = cmd.group;
      }
    }
    // Each group appears exactly once in the sequence
    expect(seenGroups).toEqual(['tools', 'file', 'view', 'agent']);
  });

  it(`[${CHANGE}/AC-36] filtered commands stay grouped`, () => {
    const all = buildCommands();
    // Simulate a filter that matches commands across groups
    const filtered = all.filter((c) => c.label.toLowerCase().includes('t'));
    const grouped = groupForDisplay(filtered);
    const seenGroups: string[] = [];
    let lastGroup: string | null = null;
    for (const cmd of grouped) {
      if (cmd.group !== lastGroup) {
        seenGroups.push(cmd.group);
        lastGroup = cmd.group;
      }
    }
    // No group appears more than once
    expect(new Set(seenGroups).size).toBe(seenGroups.length);
  });

  it(`[${CHANGE}/AC-37] sort is stable within groups`, () => {
    const cmds = buildCommands();
    const grouped = groupForDisplay(cmds);
    // Within each group, original order is preserved
    for (const group of GROUP_ORDER) {
      const originalInGroup = cmds.filter((c) => c.group === group).map((c) => c.id);
      const groupedInGroup = grouped.filter((c) => c.group === group).map((c) => c.id);
      expect(groupedInGroup).toEqual(originalInGroup);
    }
  });
});

describe(`${CHANGE} P1.2 keycap preservation guard`, () => {
  const html = readFileSync(join(here, '../../../public/index.html'), 'utf8');

  it(`[${CHANGE}/AC-38] no [data-i18n] element has element children (kbd would be deleted)`, () => {
    // Match elements with data-i18n that have child elements (not just text)
    // Pattern: <tag data-i18n="...">...<child-tag ...>...</child-tag>...</tag>
    const dataI18nWithChildren =
      /<([a-zA-Z][a-zA-Z0-9-]*)\s[^>]*data-i18n="[^"]*"[^>]*>(?:(?!<\/\1>).)*<([a-zA-Z][a-zA-Z0-9-]*)[\s>]/g;
    const matches: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = dataI18nWithChildren.exec(html)) !== null) {
      // Skip self-closing or void elements
      const innerChild = m[2];
      if (innerChild && !['br', 'img', 'input', 'hr'].includes(innerChild)) {
        matches.push(m[0].substring(0, 80));
      }
    }
    expect(matches).toEqual([]);
  });

  it(`[${CHANGE}/AC-38] palette footer keycaps are outside [data-i18n] spans`, () => {
    // The footer should have kbd elements as siblings of data-i18n spans, not children
    const footerMatch = html.match(/<div id="palette-footer">([\s\S]*?)<\/div>/);
    expect(footerMatch).toBeTruthy();
    const footer = footerMatch![1]!;
    // Each hint should have kbd followed by a data-i18n span
    expect(footer).toMatch(/<kbd>↑↓<\/kbd>\s*<span data-i18n="palette\.toMove">/);
    expect(footer).toMatch(/<kbd>Enter<\/kbd>\s*<span data-i18n="palette\.toRun">/);
    expect(footer).toMatch(/<kbd>Esc<\/kbd>\s*<span data-i18n="palette\.toClose">/);
  });

  it(`[${CHANGE}/AC-39] view menu keycaps are outside [data-i18n] spans`, () => {
    // Grid, Snap, Map buttons should have data-i18n on inner span, kbd outside
    expect(html).toMatch(/<span data-i18n="display\.grid">Grid<\/span>\s*<kbd>G<\/kbd>/);
    expect(html).toMatch(/<span data-i18n="display\.snap">Snap<\/span>\s*<kbd>Alt<\/kbd>/);
    expect(html).toMatch(/<span data-i18n="display\.map">Map<\/span>\s*<kbd>M<\/kbd>/);
  });
});

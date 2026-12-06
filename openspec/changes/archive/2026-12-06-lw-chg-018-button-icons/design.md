# Design

## Context

The top bar shows Save, Import, Export and Agent as text only, while the Figma frames give them icons. Other text buttons in the frames carry icons that the app does not show. The icon set (Lucide, ISC) is approved in Figma node 46:1528, and the app already depends on `lucide`. `NOTICE` does not yet name Lucide.

## Goals / Non-Goals

**Goals:**

- Icons from LW-UI-023 on the top bar: saved state with a check mark, Import with an upload arrow, Export with a download arrow and a menu chevron, Agent with a robot.
- Icons on the other text buttons that have an icon in a frame on the Figma page "UI states 2026-12-04".
- Icons are decorative; accessible names do not change.
- The top bar fits at 1024x640 in en, ru and zh-CN.
- `NOTICE` names Lucide with its ISC licence text.

**Non-Goals:**

- Vendor cloud icons (issue #38); new buttons; layout changes beyond the icons.

## Decisions

- Use the existing `lucide` package and `apps/workspace/src/client/ui/icons.ts` (`data-icon`, `setIcon`). No second icon package.
- Top bar mapping from LW-UI-023: saved state `Check`, Import `Upload`, Export `Download` plus `ChevronDown` after the label, Agent `Bot`. For save states the frame does not show (unsaved, saving, error), look for them in the other frames of the page; if none shows them, use `Save` for unsaved, `LoaderCircle` for saving and `CircleAlert` for error, and record that in `DECISIONS-NIGHT.md`.
- Other buttons: list every text button in the app, compare with the frames on the page, and give an icon only where a frame shows one. Put the list in the report.
- Icon size 16 px, gap 6 px to the label, `currentColor`; icons have `aria-hidden="true"`.
- If the top bar does not fit at 1024x640 in one locale, hide labels of Import and Export below 1100 px and keep the icon plus `aria-label` and tooltip, as done for the product name. Record it in `DECISIONS-NIGHT.md`.
- `NOTICE`: add a paragraph that the UI icons come from Lucide (the `lucide` package on npm, ISC), with the Lucide copyright line and the full ISC licence text as in the package's `LICENSE` file.

## Risks / Trade-offs

- Scope creep into neighbouring changes of the same epic. Keep to the scenarios; put anything else in the report as a follow-up.

## Figma

- LW-UI-023 Top bar and button icons (https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=92-3077), the top bar as drawn in LW-UI-022. Icon set approved in https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=46-1528 (Lucide, ISC). Compare other buttons with the frames on page 34:4.

## Requirements

- LW-FR-EDT-002

## Open Questions

None. If implementation needs a decision that is not here, record it in `DECISIONS-NIGHT.md` and in the report.

## Audit of text buttons on page 34:4

Compared on 2026-12-06. A text button gets an icon only when its frame draws one beside the label.

| Frame | Control | Icon in the frame | App |
|---|---|---|---|
| 92:3068 | Saved | check | `#btn-save` check when saved |
| 92:3069 | Import | upload | `#btn-import` upload |
| 92:3070 | Export | download and chevron | `#btn-export-menu` |
| 92:3071 | Agent | bot | `#btn-agent` |
| 42:99 | Node | plus and chevron | `#btn-add-node` |
| 42:112 | Layer | layers and chevron | `#btn-layer-menu` |
| 92:3065 | view name | chevron only | `#view-select` is a native select |
| 37:235 | Delete | trash | `#edit-delete` and `#edge-delete` |
| 37:250 | Save in the node popup | none | `#edit-save` stays text |
| 37:243 | Cancel | none | `#edit-cancel` stays text |
| 37:486 | Group | group mark | already icon-only `#btn-create-group` and `#btn-sel-group` |
| 39:651 | Apply | check | `#agent-apply` |
| 39:658 | Discard | x | `#agent-discard` |
| 39:711 | Retry | refresh | `#agent-retry` |

No other text button on the sampled frames (cancel, popup save, view select) draws a leading icon. Save states that the frames do not draw (unsaved, saving, failed) are decision 39.

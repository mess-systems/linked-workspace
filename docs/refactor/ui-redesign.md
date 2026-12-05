# UI redesign

Goal: a deliberate layout with one place for every action, consistent components,
token-only colours and sizes, discoverable keyboard shortcuts — while keeping the
mess.systems brand (light/dark/system, IBM Plex, one signal-red element per screen).

## 1. Inventory of current actions

Everything the interface can do today, where it lives, and what is wrong with it.
IDs refer to `apps/workspace/public/index.html` and `src/client/{shell,collab-app}.ts`.

### 1.1 Shell and navigation

| Action | Current location | Problem |
|---|---|---|
| Go to workspace home | brand lockup link (nav header) | ok |
| Theme: System / Light / Dark | 3 buttons in nav header | occupies prime nav space; belongs to a global settings menu |
| Open wiki page | nav Pages list | ok |
| Delete wiki page | hover `×` per row **and** DELETE in page header | two places for one action |
| Open model / model+view | nav Models list (view sub-items) | ok |
| New wiki page | `+ PAGE` (nav footer), uses `window.prompt` | native prompt, no validation feedback |
| Refresh nav | `↻` (nav footer) | manual refresh should not be a primary button |
| Open model by id | `room-input` + OPEN in **bottom status bar** | model switching hidden in a status strip; duplicates nav |

### 1.2 Wiki page pane

| Action | Current location | Problem |
|---|---|---|
| Edit markdown | textarea (left half) | ok |
| Preview | right half; while typing shows escaped raw text, rendered only after save | confusing two-mode preview |
| Save page | SAVE PAGE (header) | no Ctrl+S |
| Delete page | DELETE (header) | duplicate of nav `×` |
| Follow wiki link / open embedded view | preview links / embed button | element link shows a `window.alert` placeholder |

### 1.3 Diagram toolbar — row 1

| Action | ID | Problem |
|---|---|---|
| Rename project | click on `project-badge` | invisible affordance |
| Select tool | `btn-select` | ok, but no key |
| Connect tool | `btn-connect` | ok, but no key |
| Agent panel | `btn-agent` | **duplicated** by floating `btn-agent-fab` |
| Group selection | `btn-create-group` | ok (Ctrl+G) |
| Promote frame → bundle | `btn-promote-grouping` | niche action on the top row |
| Undo / Redo | `btn-undo` / `btn-redo` | ok |
| Add node (type dropdown) | `btn-add-node` | dropdown mixes aspects + legacy filtering |
| Import `.archjson` | `btn-import` + hidden file input | ok |
| Save model to disk | `btn-save` | no Ctrl+S; feedback via badge text swap |
| Export PNG | `btn-export` | **5 export buttons** scattered on the row |
| Export SVG | `btn-export-svg` | same |
| Export `.archjson` | `btn-export-archjson` | same |
| Export Markdown | `btn-export-markdown` | **Shift-click = all views** — hidden mode |
| Export Mermaid | `btn-export-mermaid` | same |
| Library panel | `btn-library` | **duplicated** by `btn-library-viewbar` on row 2 |
| Fit view | `btn-fit` | ok (F) |
| Clear view | `btn-clear` | destructive action sits next to FIT |

### 1.4 Diagram toolbar — row 2

| Action | ID | Problem |
|---|---|---|
| Switch view | `view-select` | ok |
| New / Rename / Delete view | `btn-view-new/rename/delete` | three buttons for one menu |
| Library (again) | `btn-library-viewbar` | duplicate |
| Edge routing CURVE/ELBOW | `btn-routing` | view setting mixed with tools |
| Auto-layout (ELK) | `btn-auto-layout` | ok |
| Minimap toggle | `btn-minimap` | view toggle |
| Legend toggle | `btn-legend` | view toggle |
| Snap toggle | `btn-snap` | editor preference |
| Grid toggle | `btn-grid` | editor preference |
| Zoom out / reset / in | `btn-zoom-out`, `zoom-label`, `btn-zoom-in` | ok cluster |

### 1.5 Diagram toolbar — row 3 (time)

| Action | Current form | Problem |
|---|---|---|
| Activate Base / a slice | text buttons per layer | Base is read-only (prototype rule) |
| Show/hide slice in stack | `on`/`off` text button per layer | cryptic labels |
| Delete slice | `×` per layer, `window.confirm` | native confirm |
| New slice | `+ LAYER` | ok |
| Compare mode | select Off / vs Base / vs Previous | ok, but compare summary is a raw `<pre>` strip |

### 1.6 Canvas gestures

Drag-move (snap, Alt bypass), marquee select, resize corners, quick-add ghost
(create connected node), double-click → edit popup, edge select, edge bend →
waypoints, route-edit mode (drag/insert/remove waypoints), Space+drag pan, wheel
zoom, minimap click/drag pan, right-click context menu, remote cursors, alignment
guides. These stay; they are the product's strength.

### 1.7 Selection toolbar (floating) and popups

| Action | Current form |
|---|---|
| Change element type / shape | selects `sel-type`, `sel-kind` |
| Fill / stroke | swatch buttons → palette with **hardcoded hex** + custom colour input |
| Label size | select S/M/L |
| Edge flow override | select (options duplicated 3× in HTML) |
| Edge route AUTO / EDIT PATH | buttons |
| Edit element (full) | popup: title, description, tags, type, shape, fill/stroke (**hex datalist**), properties JSON; SAVE/DELETE/CANCEL |
| Create relation | popup: type, flow + preview, label, properties; CONFIRM/CANCEL |
| Edit relation | popup: same + SAVE/DELETE/CANCEL |
| Context menu | Edit…, Duplicate, Fit frame, Remove from group, Collapse, Expand, Delete |
| Clear view confirm | modal |
| Rename / new name | text modal |
| Delete confirm | generic modal **plus** `window.confirm`/`window.alert` in several paths |

### 1.8 Library panel

Search, grouped list (aspect groups incl. "Other / Legacy"), click = place element
in view centre (disabled when already in view), close. Panel overlaps canvas right
edge; agent panel is mutually exclusive but nothing indicates that.

### 1.9 Agent panel

Toggle (×2 places), close, 3 suggestion chips, message log, tool chips, status line,
proposal bar (APPLY / DISCARD / PREVIEW ON), composer (Enter send, Shift+Enter
newline), STOP, SEND, disabled notice when `AGENT_MODEL` unset. Solid feature set;
needs the same component system and a single entry point.

### 1.10 Collaboration bar (bottom)

Identity colour dot → palette, display name → inline edit, connection dot + label,
role, access mode, `llm:` label, room input + OPEN, remote users. Mixes identity,
status and navigation in one strip.

### 1.11 Keyboard shortcuts (current)

Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y (undo/redo), Ctrl+C / Ctrl+V (copy/paste), Ctrl+D
(duplicate), Ctrl+G / Ctrl+Shift+G (group/ungroup), Space (pan), Delete/Backspace
(delete with time-layer semantics), Escape (cancel/deselect), F (fit), Alt (bypass
snap), Enter/Escape in inputs and modals. **No help surface, no Ctrl+S, no tool keys.**

## 2. New screen frame

```
┌────────────────────────────────────────────────────────────────────────┐
│ TOP BAR: mark · workspace ▾ / model ▾ / view ▾   [saved●] [Import]       │
│          [Export ▾] [Agent ✦]                     [theme ▾] [identity ●]│
├──────────┬─────────────────────────────────────────────────────────────┤
│ SIDEBAR  │ TOOLBAR (one row, grouped):                                 │
│ Pages    │ [Select|Connect] [＋Node ▾] [Group ▾] [↶ ↷] │ [Layout]      │
│  …       │ [Time: Base · slices… ＋] [Compare ▾] │ [grid snap map legend]│
│ Models   │                                        [− 100% +] [Fit]     │
│  …       ├──────────────────────────────────────────────┬──────────────┤
│ [+ page] │                                              │ RIGHT DOCK   │
│ [+ model]│                 CANVAS                       │ Library  or  │
│          │   (selection toolbar floats on selection)    │ Agent panel  │
│          │                                              │ (one at a    │
│          │                              [minimap]       │  time)       │
├──────────┴──────────────────────────────────────────────┴──────────────┤
│ STATUS BAR: ● connected · role · mode · users ●●● · autosave state      │
└────────────────────────────────────────────────────────────────────────┘
```

- **Top bar (global, both panes)**: brand mark; workspace/model/view breadcrumb
  switchers (menus, keyboard-navigable); save-state indicator; **Import**; one
  **Export ▾** menu (PNG, SVG, `.archjson`, Markdown — active view / all views as
  explicit menu items, Mermaid); **Agent** toggle (the only one); theme menu
  (System/Light/Dark, one control); identity chip (name + colour editor popover).
- **Sidebar**: Pages and Models trees; section-header `+` buttons (new page / new
  model via proper modal, not `window.prompt`); delete only in the item context
  menu and page header — one confirm path. Nav refresh becomes automatic
  (on save/create/delete) with a small refresh in the sidebar overflow menu.
- **Toolbar (diagram pane, one row)**: grouped left→right by frequency:
  1. Tool segment: Select / Connect (keys V / C).
  2. Add node ▾ (aspect-grouped menu, canonical types only), Group ▾ (group,
     ungroup, promote, collapse/expand — contextual).
  3. Undo / Redo.
  4. View menu ▾ (new, rename, delete, edge routing) attached to the view
     breadcrumb in the top bar — **view CRUD lives in one place**; the toolbar
     keeps only Auto-layout.
  5. Time strip: Base + slice chips (visibility eye icon, delete in chip context
     menu), `+` slice, Compare ▾.
  6. View toggles as icon toggles with tooltips: grid, snap, minimap, legend.
  7. Zoom cluster: − / % (reset) / +, Fit.
  Library and Agent toggles sit at the toolbar's right end (dock controls); the
  FAB is removed. Clear view moves into the view menu (destructive, confirmed).
- **Right dock**: Library **or** Agent, never both; opening one closes the other;
  dock state persists per session. Width tokenized; canvas resizes, not overlaps.
- **Selection**: floating contextual toolbar stays (type, shape, fill, stroke,
  size, flow, route) but uses the shared palette popover fed by **tokens**;
  full editing opens the inspector popup (same component for element and relation,
  fields differ). Context menu keeps its items, rendered with the menu component.
- **Status bar**: connection, role/mode, remote users, autosave state. The room
  input is **removed** — models open via sidebar/breadcrumb. `llm:` status moves
  into the Agent panel header.
- **Wiki pane**: same top bar; header with title, Edit/Preview segmented control
  (live rendered preview via the existing server renderer, debounced), Save
  (Ctrl+S), delete in overflow menu. Element links open the model and select the
  element (replaces the alert placeholder).

## 3. Design system

Components (CSS classes + small TS helpers in `client/ui/`): `btn` (sizes `sm`/`md`,
variants default/primary/danger/ghost), `icon-btn`, `segmented`, `toggle` (pressed
state), `menu` (dropdown/context, keyboard navigation), `modal` (confirm/text/form),
`popover` (palette, identity), `badge`, `chip` (time slices, users), `field`
(input/select/textarea with label + error), `tooltip`, `toast` (replaces
`window.alert`), `dock`, `tree-item`.

Rules:

- **States for every interactive component**: default, hover, focus-visible,
  active/pressed, disabled, loading, danger. Disabled write actions in read-only
  mode show a tooltip explaining why.
- **Sizes and spacing only via tokens.** Brand `--space-*`, `--radius-*` stay;
  product dimensions become tokens in `brand-layers.css` (or a sibling
  `product-tokens.css`) built from primitives: `--nav-width`, `--topbar-height`,
  `--toolbar-height`, `--statusbar-height`, `--dock-width`, `--control-height-sm/md`,
  `--icon-size`, `--minimap-width/height`, breakpoints. No raw px in `app.css`,
  `index.html` inline styles (all removed) or JS style strings.
- **Colours only via semantic tokens** (`--bg-*`, `--text-*`, `--border-*`,
  `--layer-*`, `--flow-*`, `--status-*`). The hex allowlist in
  `no-hardcoded-colors.test.ts` shrinks to `brand-tokens.css` plus one generated
  token module for headless export (see section 5). Swatches, datalist and user colours
  read resolved tokens at runtime.
- **Signal-red budget**: at most one signal element per screen. Precedence:
  an open destructive confirm > an error toast/banner > the unsaved/dirty badge.
  Danger buttons use signal only inside the confirm modal; the offline dot uses
  `--status-danger` only when the error banner is not shown, otherwise neutral
  muted + label. The test suite gains a static check for the budget rules that
  are mechanically checkable (e.g. no signal on hover states).
- Typography: IBM Plex Sans/Mono via existing `--type-*` tokens; toolbar labels
  sentence case (not ALL CAPS); mono reserved for ids, code and the zoom readout.

## 4. Keyboard shortcuts

One registry (`client/ui/shortcuts.ts`), active only when no input/textarea/select
is focused (except Escape and the agent composer's Enter). A **Shortcuts help
modal** opens with `?` and from the top-bar overflow; every menu item shows its key.

| Key | Action | | Key | Action |
|---|---|---|---|---|
| Ctrl+Z / Ctrl+Shift+Z, Ctrl+Y | undo / redo | | V / C | select / connect tool |
| Ctrl+C / Ctrl+V | copy / paste | | N | add-node menu |
| Ctrl+D | duplicate | | G | toggle grid |
| Ctrl+G / Ctrl+Shift+G | group / ungroup | | M | toggle minimap |
| Ctrl+S | save (model or page by pane) | | L | library dock |
| Delete/Backspace | delete selection | | A | agent dock |
| Escape | cancel / deselect / close | | F | fit view |
| Space (hold) | pan | | + / − / 0 | zoom in / out / reset |
| Alt (hold) | bypass snap | | ? | shortcuts help |
| Enter / Shift+Enter | agent send / newline | | Ctrl+E | export menu |

Existing muscle memory is preserved; new keys are additive. Browser-reserved
combinations are left to the browser (Ctrl+K, Ctrl+I, Ctrl+T, Ctrl+W are not claimed).

## 5. Theming and export parity

- Live canvas keeps reading CSS variables (`syncCanvasThemeFromDocument`).
- Headless export needs the same palette without a DOM: a **generated**
  `brand-tokens.ts` module (produced by `sync-brand-tokens.ts` from the same CSS
  source, checked in CI) replaces the hand-maintained `LIGHT_CANVAS_THEME` /
  `DARK_CANVAS_THEME` hex tables and the hex defaults in `arch-types.ts`.
  One source, zero drift; the colour-policy allowlist shrinks accordingly.
- PNG/SVG export stays light-palette by default; a theme option can be added later
  (out of scope).

## 6. Behaviour decisions

1. **Base becomes editable** (ADR-013). The hint "Baseline is read-only — select a
   time layer to edit" disappears; on Base, edits write baseline records. On a
   slice, edits remain deltas (existing semantics, existing tests). The time strip
   explains itself with a one-line hint per mode.
2. **One confirm path**: the modal component replaces every `window.confirm` /
   `window.prompt` / `window.alert`.
3. **Read-only mode**: all write controls disabled with a shared tooltip; the
   status bar shows the mode; the server remains the authority.
4. **Save model**: autosave already persists to disk; the explicit Save action
   stays (forces immediate flush) with a proper saved/failed toast and Ctrl+S.
5. **Markdown export**: "active view" and "all views" become two explicit menu
   items; the Shift-click mode is removed.

## 7. Verification

- Screenshots retaken in **both themes** for: welcome/wiki, canvas (light+dark),
  library dock, agent dock, shortcuts modal — stored in `docs/screenshots/`.
- The capture script starts its own server with a **temp `PERSISTENCE_DIR`** and
  temp workspace copy; no chmod on fixtures (plan.md step 10).
- Component states exercised by a DOM-level smoke test where feasible without new
  dependencies; pure UI logic (keymap, menu model, palette resolution) unit-tested
  in node.

## Implementation status (step 10)

Implemented in the client (`apps/workspace/src/client/`, `apps/workspace/public/`):

- **One top bar** (`#topbar`): brand, workspace, project/count badges, Import, one
  **Export ▾** menu, Save, Agent (single toggle), theme switcher, shortcuts help.
- **One toolbar** (`#toolbar`, wrapping groups): tools, view, time, view toggles, zoom.
  Height tracked by a ResizeObserver so the canvas/dock offset follows wrapping.
- **Export menu** with six explicit items (PNG, SVG, `.archjson`, Markdown active view,
  Markdown all views, Mermaid). The hidden Shift-click mode is removed.
- **Duplicates removed**: `btn-library-viewbar` and the floating `btn-agent-fab` are gone
  (HTML and wiring); Library and Agent each have one entry point and are mutually exclusive.
- **Shortcut registry** (`client/ui/shortcuts.ts`) + help modal (`?`), unit-tested. New
  additive keys: V/C tools, N add-node, G/M/L/A toggles, Ctrl+S save, Ctrl+E export,
  +/−/0 zoom. Existing shortcuts preserved.
- **Design tokens**: product dimensions live in `brand-layers.css`
  (`--topbar-height`, `--nav-width`, `--toolbar-height`, `--statusbar-height`,
  `--dock-width`, …); `app.css` uses them; inline `style=` attributes removed from
  `index.html` (visibility now uses the `hidden` attribute / `.hidden`).
- **Screenshots**: `docs/screenshots/before/` and `docs/screenshots/after/` for empty,
  editing and export states in light and dark, captured from demo fixtures only.

Deferred (not blocking EDT-002/EDT-003 acceptance): breadcrumb switcher menus, moving
view CRUD into a top-bar menu, identity chip popover, live wiki preview, the static
signal-red budget test, and the generated `brand-tokens.ts` for headless export parity
(section 5). The room input is hidden (model switching is via the sidebar).

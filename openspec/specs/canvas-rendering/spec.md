# canvas-rendering Specification

## Purpose

How the editor canvas and the minimap are drawn: resolution, pixel alignment, node text layout, fonts and image baselines. Source requirements: LW-FR-RND-008, LW-FR-RND-009, LW-FR-RND-010, LW-FR-I18N-004, LW-NFR-TST-006. Scenario ids AC-1 and up are stable; the pull request that implements this change reports a pass mark per id.

Measurable checks use two helpers: the backing size check (`canvas.width` equals the rounded CSS width times the device pixel ratio, same for height) and the sharpness metric (variance of the Laplacian of a screenshot of the canvas element). Thresholds are set in the design and calibrated on the first green run.

## Requirements

### Requirement: Canvas resolution follows the display

The editor SHALL size the canvas and the minimap to the physical pixels of the display and SHALL redraw them when the device pixel ratio or the element size changes, as required by LW-FR-RND-008.

#### Scenario: AC-1 Sharp on a 2x display

- **WHEN** a user opens a diagram on a display with a device pixel ratio of 2 at zoom 100 percent
- **THEN** node text and borders on the canvas are as sharp as the text in the HTML panels beside it
- **AND** the sharpness metric of the canvas at ratio 2 is at least 50 percent of its value at ratio 1 on the same diagram and zoom (starting rule, calibrated on the first green run)

#### Scenario: AC-2 Backing size matches the display

- **WHEN** the editor is loaded at a device pixel ratio of 1, of 2 and of 1.5
- **THEN** the width and height of the canvas equal its CSS size times the ratio, rounded
- **AND** the same holds for the minimap

#### Scenario: AC-3 Moving the window between displays

- **WHEN** the user drags the window to a display with a different device pixel ratio, or changes the browser zoom
- **THEN** the canvas and the minimap are redrawn at the new resolution without a page reload
- **AND** the backing size check passes at the new ratio

#### Scenario: AC-4 Window resize

- **WHEN** the user resizes the window or collapses a side panel
- **THEN** the canvas backing size follows the new CSS size and the diagram stays sharp

#### Scenario: AC-5 Minimap is sharp

- **WHEN** a diagram is shown on a display with a device pixel ratio of 2
- **THEN** the minimap, including its viewport rectangle, is drawn at the physical resolution
- **AND** clicking the minimap moves the main view to the clicked place

#### Scenario: AC-6 Pointer behaviour is unchanged at every ratio

- **WHEN** a user clicks, drags a node, draws a relation and uses the selection toolbar at ratio 1, 1.5 and 2
- **THEN** the same node is selected, the node ends where the pointer was released and the toolbar sits next to the selection

### Requirement: Geometry is aligned to device pixels

The editor SHALL place strokes, shape edges and text baselines on whole device pixels at every zoom and SHALL NOT draw any canvas text whose computed font size is below 8 CSS pixels, as required by LW-FR-RND-009.

#### Scenario: AC-7 No blur at 137 percent and after fit-to-view

- **WHEN** fit-to-view produces a fractional scale of 137 percent, at a device pixel ratio of 2
- **THEN** borders and text show no blur
- **AND** the sharpness metric at that zoom is at least 50 percent of its value at zoom 100 percent (starting rule, calibrated on the first green run)
- **AND** border widths and shape edges are multiples of one device pixel

#### Scenario: AC-8 Zoom steps are discrete and snap to 100 percent

- **WHEN** the user zooms with the wheel or the zoom buttons
- **THEN** the zoom moves between the discrete steps 50, 75, 100, 125, 150 and 200 percent (and further discrete steps if the 20 to 300 percent range needs them)
- **AND** the zoom snaps to 100 percent
- **AND** the zoom label shows a whole percent value

#### Scenario: AC-9 Small labels are not drawn

- **WHEN** the zoom is so low that a label font would be smaller than 8 CSS pixels
- **THEN** that text is not drawn
- **AND** the minimum size is the constant `MIN_LABEL_PX`, equal to 8 CSS pixels

### Requirement: Node text does not overlap

The editor SHALL draw a node title, subtitle and property line in separate areas so that they never overlap, as required by LW-FR-RND-010.

#### Scenario: AC-10 Title never overlaps the property line

- **WHEN** a node has a two-line title, a long subtitle and properties
- **THEN** the text boxes of the title, the subtitle and the `props: N` line do not intersect at zoom 50, 100 and 200 percent
- **AND** text that does not fit is cut with an ellipsis inside its own area

### Requirement: Brand fonts on the canvas

The editor SHALL draw canvas text with the mess.systems brand fonts, with Latin, Cyrillic and Chinese coverage, loaded without bringing in a Chinese file when none is needed, as required by LW-FR-I18N-004.

#### Scenario: AC-11 Russian labels use brand fonts

- **WHEN** a diagram with Russian node titles, subtitles and relation labels is shown
- **THEN** titles and subtitles are drawn in IBM Plex Sans and meta lines in IBM Plex Mono
- **AND** no glyph comes from a fallback font

#### Scenario: AC-12 Chinese labels use Noto Sans SC and load on demand

- **WHEN** a diagram with Chinese labels is shown
- **THEN** the Chinese glyphs are drawn in Noto Sans SC and the canvas is redrawn once the font slices have loaded
- **AND** a page whose diagram has no Chinese text makes no request for a Noto Sans SC file

#### Scenario: AC-13 No lasting fallback text

- **WHEN** the editor first draws before the fonts have loaded
- **THEN** the canvas is redrawn when loading finishes, and no text stays in a fallback font
- **AND** a label edited later to contain Chinese text triggers loading and a redraw in the same way

### Requirement: Image baselines use repository fonts only

The repository SHALL produce PNG goldens and browser baselines with fonts stored in the repository and SHALL NOT depend on fonts installed on the machine, as required by LW-NFR-TST-006.

#### Scenario: AC-14 Same image on every machine

- **WHEN** the fixture PNG is rendered with and without the system font directory visible
- **THEN** the two images are identical within the golden tolerance
- **AND** repository fonts are registered under private font-family aliases, so a system-installed font cannot shadow them
- **AND** the CI workflow has no step that installs system fonts
- **AND** the font files and their licence files are in the distribution

### Requirement: Container headers wrap instead of truncating

Container (grouping / composite symbol) headers SHALL wrap a long domain label onto up
to two lines, adjusting the header band, instead of truncating it early on a single
line (LW-FR-RND-010, LW-FR-RND-011). This narrows the accepted ellipsis rule for
container headers only; ordinary node titles keep their existing behaviour.

#### Scenario: AC-9 Long container labels wrap onto a second line

- **WHEN** a container's domain label is too long for one line at the container's width
- **THEN** the label wraps onto a second line within the header band
- **AND** the header band grows to fit both lines instead of cutting the text with an ellipsis after the first line

### Requirement: Node cards omit the raw property count

Node cards SHALL NOT render a raw property-count line, on the interactive canvas or in
exported images; properties remain inspectable in the Inspector panel (maintainer
decision recorded in issue #125). This removes the property-count line that
LW-FR-RND-010 described; the requirements repository text needs a matching update.

#### Scenario: AC-10 Node cards show no raw property-count line

- **WHEN** a person looks at a node card on the canvas or in an exported PNG, and the node carries properties
- **THEN** no raw property-count text is drawn on the card
- **AND** the node's properties remain visible in the Inspector panel when the node is selected

### Requirement: Secrets management pilot

The workspace SHALL ensure that when a user opens the reference model, it validates and all four views render.

#### Scenario: AC-5 Secrets management pilot

- **WHEN** a user opens the reference model
- **THEN** it validates and all four views render

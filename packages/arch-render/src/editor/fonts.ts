// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-003 (LW-FR-I18N-004): canvas font stacks built from the PRIVATE
 * font-family aliases registered in apps/workspace/public/styles/fonts.css
 * (and, headless, by GlobalFonts.registerFromPath with the same aliases from
 * apps/workspace/public/fonts/fonts-manifest.json). System-installed fonts
 * under the public names cannot shadow the repository files.
 *
 * Roles per the brand frames: node titles Plex Sans 600, subtitles and
 * descriptions Plex Sans 400, meta lines such as `props: N` Plex Mono 400.
 * Chinese glyphs fall through to the Noto Sans SC slices (listed last).
 */

/** Sans stack for node titles (weight set by the caller), subtitles, descriptions. */
export const FONT_SANS = '"lw-plex-sans", "lw-noto-sc", sans-serif';
/** Mono stack for meta lines (props count, edge labels). */
export const FONT_MONO = '"lw-plex-mono", ui-monospace, monospace';

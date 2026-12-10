// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-020-canvas-type-icons: render-time icon-pack context. `packs` are the
 * validated manifests with SVG text; `images` maps `${packId}/${asset}` to a
 * decoded image (browser `Image` on canvas, `@napi-rs/canvas` Image in the
 * headless export). Resolution itself lives in arch-core (`resolvePackIcon`).
 */
import type { LoadedIconPack } from '@linked-workspace/arch-core';

export type PackIconImages = Map<string, unknown>;

export type PackIconContext = {
  packs: readonly LoadedIconPack[];
  images: PackIconImages;
};

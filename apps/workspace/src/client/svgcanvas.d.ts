// SPDX-License-Identifier: AGPL-3.0-only
declare module 'svgcanvas' {
  /**
   * Canvas2D-compatible recording context that serializes to SVG
   * (github.com/zenozeng/svgcanvas). Only the members we call are typed;
   * draw calls go through a `CanvasRenderingContext2D` cast.
   */
  export class Context {
    constructor(width?: number, height?: number);
    getSerializedSvg(fixNamedEntities?: boolean): string;
  }
}

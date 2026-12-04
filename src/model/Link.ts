import type { IllusionEdge } from "./IllusionEdge.ts";

/** One way out of a tile in the NavGraph: to a neighbouring tile, or across an illusion edge. */
export class Link {
  constructor(
    readonly to: string,
    /** The illusion edge this link crosses, or null for an ordinary step. */
    readonly illusion: IllusionEdge | null = null,
  ) {}

  /** True if the link can be used from a view (0-3, or null while the camera is turning). */
  isOpenFrom(view: number | null): boolean {
    return this.illusion === null || this.illusion.view === view;
  }
}

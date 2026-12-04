import type { Vec3 } from "./Vec3.ts";

/** One step of the character's walk: move in a straight line to `to`, or jump there instantly. */
export class Move {
  private constructor(
    readonly to: Vec3,
    /** True for the invisible jump across an illusion edge: its start and end look the same on screen. */
    readonly jump: boolean,
    /** For a jump: the camera view it needs. If the view has changed by then, the path is broken. */
    readonly view: number | null,
    /** The tile the character is on when the move ends, if it ends in the middle of one. */
    readonly tile: string | null,
  ) {}

  static walkTo(to: Vec3, tile: string | null = null): Move {
    return new Move(to, false, null, tile);
  }

  static jumpTo(to: Vec3, view: number): Move {
    return new Move(to, true, view, null);
  }
}

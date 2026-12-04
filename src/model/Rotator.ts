import type { Tile } from "./Tile.ts";

/**
 * A part of the level that turns: a hub tile and the arm tiles fixed to it, which the player turns a
 * quarter turn at a time by clicking the wheel under the hub. The hub turns on the spot, so it keeps its
 * place (and its id); the arms swing round it, joining up with different tiles after each turn.
 */
export class Rotator {
  constructor(
    /** The id of the hub tile, in the middle. */
    readonly hub: string,
    /** The ids of the arm tiles, where they are now. */
    readonly arms: readonly string[],
    /** How many quarter turns it has made since the level started (0-3). */
    readonly turns = 0,
  ) {}

  /** True if the tile with this id turns with this rotator: the hub, or one of its arms. */
  carries(tileId: string): boolean {
    return tileId === this.hub || this.arms.includes(tileId);
  }

  /** The same rotator after a quarter turn, given the arm tiles in their new places (in the same order). */
  turned(newArms: readonly Tile[]): Rotator {
    return new Rotator(this.hub, newArms.map((t) => t.id), (this.turns + 1) % 4);
  }
}

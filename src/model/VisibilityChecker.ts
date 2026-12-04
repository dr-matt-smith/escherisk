import { Box } from "./Box.ts";
import type { Level } from "./Level.ts";
import type { Tile } from "./Tile.ts";
import { Vec3 } from "./Vec3.ts";
import { View } from "./View.ts";

/**
 * A level-design check, not used while playing: from a view, can every tile of the path be seen, or does a
 * block or pillar hide some of it? The boxes match how SceneBuilder draws the level.
 */
export class VisibilityChecker {
  /** Half the width of the pillar under a raised tile (SceneBuilder draws it 0.62 wide). */
  private static readonly PILLAR_HALF_WIDTH = 0.31;

  constructor(private readonly level: Level) {}

  /** The ids of the tiles whose walk point can't be seen from a view. */
  hiddenTiles(view: number): string[] {
    const towardsCamera = View.direction(view);
    return this.level.tiles.filter((tile) => {
      const p = tile.walkPoint();
      const eye = new Vec3(p.x, p.y + 0.05, p.z);
      return this.level.tiles.some((other) =>
        other !== tile && this.boxesOf(other).some((box) => box.isHitBy(eye, towardsCamera))
      );
    }).map((t) => t.id);
  }

  /** The tile's block (or the box around its stairs), and the pillar under it. */
  private boxesOf(tile: Tile): Box[] {
    const boxes = [
      new Box(new Vec3(tile.x - 0.5, tile.h - 1, tile.z - 0.5), new Vec3(tile.x + 0.5, tile.h, tile.z + 0.5)),
    ];
    // A turning part's arms have no pillars (see SceneBuilder).
    const isArm = this.level.rotators.some((rotator) => rotator.arms.includes(tile.id));
    if (tile.h > 1 && !isArm) {
      const w = VisibilityChecker.PILLAR_HALF_WIDTH;
      boxes.push(new Box(new Vec3(tile.x - w, 0, tile.z - w), new Vec3(tile.x + w, tile.h - 1, tile.z + w)));
    }
    return boxes;
  }
}

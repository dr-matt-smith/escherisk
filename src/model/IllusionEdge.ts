import type { Level } from "./Level.ts";
import type { Tile } from "./Tile.ts";
import type { Vec3 } from "./Vec3.ts";
import { View } from "./View.ts";

/**
 * A connection between two tiles that only exists from one camera view: they are far apart in 3D, but
 * line up exactly on screen under an orthographic camera. It works in both directions.
 */
export class IllusionEdge {
  constructor(readonly a: string, readonly b: string, readonly view: number) {}

  /**
   * How far the character jumps along the view direction to cross from `from` to `to`: the difference in
   * height of their walk points. Positive when `to` is higher (and so nearer the camera).
   */
  jumpLength(from: Tile, to: Tile): number {
    return to.walkPoint().y - from.walkPoint().y;
  }

  /**
   * Where `to` appears to be, seen from `from` through this edge's view: slid along the view direction
   * until it is level with `from`. For a valid edge this is right next to `from`.
   */
  appearsAt(from: Tile, to: Tile): Vec3 {
    return to.walkPoint().add(View.direction(this.view).scale(-this.jumpLength(from, to)));
  }

  /**
   * True when the edge really works: both are floor tiles, `b` appears right next to `a`, and the depth
   * order agrees with what the player sees (see isDrawnInFront).
   */
  isValid(level: Level): boolean {
    const a = level.findTile(this.a);
    const b = level.findTile(this.b);
    if (!a || !b || a.isStairs || b.isStairs) return false;
    const seen = this.appearsAt(a, b);
    const nextToA = seen.y === a.h && Math.abs(seen.x - a.x) + Math.abs(seen.z - a.z) === 1;
    return nextToA && this.isDrawnInFront(a, b);
  }

  /**
   * Lining up on screen is not enough: the tile that should look in front must really be nearer the
   * camera, or the other tile's block is drawn over it and gives the trick away.
   *
   * If `b` appears on the camera's side of `a`, then from the camera you would see the side face of a's
   * block there - so `b` must be higher than `a` (nearer the camera), to be drawn over that face. If `b`
   * appears on the far side of `a`, it must be lower (further away), so that a's top hides b's block
   * rather than b's block being drawn over a's top.
   */
  isDrawnInFront(a: Tile, b: Tile): boolean {
    const seen = this.appearsAt(a, b);
    const towardsCamera = View.direction(this.view);
    const onCameraSide = (seen.x - a.x) * towardsCamera.x + (seen.z - a.z) * towardsCamera.z > 0;
    const height = this.jumpLength(a, b);
    return onCameraSide ? height > 0 : height < 0;
  }
}

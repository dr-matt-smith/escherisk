import type { Level } from "./Level.ts";
import { Vec3 } from "./Vec3.ts";
import { View } from "./View.ts";

/**
 * How much screen a level needs: the furthest any part of it reaches from its centre, across and up the
 * screen, in world units, taken over all four views (so the zoom stays the same while the view turns), and
 * over every way each turning part can face (so the zoom stays the same while a part turns).
 * The camera uses it to zoom out for bigger or taller levels.
 */
export class ViewFraming {
  /** Room above each tile top for the character and the gem. */
  private static readonly HEADROOM = 0.9;

  readonly halfWidth: number;
  readonly halfHeight: number;

  constructor(level: Level) {
    const centre = level.centre();
    const tiles = [...level.tiles];
    level.rotators.forEach((_rotator, index) => {
      let turned = level;
      for (let turn = 1; turn < 4; turn++) {
        turned = turned.turned(index);
        tiles.push(...turned.rotators[index].arms.map((arm) => turned.tile(arm)));
      }
    });
    const corners = tiles.flatMap((tile) => {
      const points: Vec3[] = [];
      for (const dx of [-0.5, 0.5]) {
        for (const dz of [-0.5, 0.5]) {
          points.push(new Vec3(tile.x + dx, 0, tile.z + dz)); // the foot of its pillar
          points.push(new Vec3(tile.x + dx, tile.h + ViewFraming.HEADROOM, tile.z + dz));
        }
      }
      return points;
    }).map((p) => p.add(centre.scale(-1)));

    let halfWidth = 0;
    let halfHeight = 0;
    for (let view = 0; view < View.COUNT; view++) {
      const right = View.screenRight(view);
      const up = View.screenUp(view);
      for (const p of corners) {
        halfWidth = Math.max(halfWidth, Math.abs(p.x * right.x + p.y * right.y + p.z * right.z));
        halfHeight = Math.max(halfHeight, Math.abs(p.x * up.x + p.y * up.y + p.z * up.z));
      }
    }
    this.halfWidth = halfWidth;
    this.halfHeight = halfHeight;
  }
}

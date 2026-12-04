import { Vec3 } from "./Vec3.ts";

/**
 * The four camera views, numbered 0-3. View 0 looks from (1, 1, 1); each view after that turns the camera
 * rig a further 90 degrees about the vertical axis, the same way three.js turns an object whose rotation.y
 * increases.
 */
export class View {
  static readonly COUNT = 4;

  /** Wraps any whole number of 90 degree turns into 0-3: -1 becomes 3, 4 becomes 0. */
  static wrap(view: number): number {
    return ((view % View.COUNT) + View.COUNT) % View.COUNT;
  }

  /**
   * The direction from the level towards the camera, for a view. Under an orthographic camera, two points
   * that differ by any multiple of this vector land on the same spot on screen - which is the whole trick
   * behind illusion edges.
   */
  static direction(view: number): Vec3 {
    return View.turn(new Vec3(1, 1, 1), view);
  }

  /** The direction that is "right" on screen, for a view (a unit vector, level with the ground). */
  static screenRight(view: number): Vec3 {
    return View.turn(new Vec3(1, 0, -1).scale(1 / Math.SQRT2), view);
  }

  /** The direction that is "up" on screen, for a view (a unit vector, tilted back from straight up). */
  static screenUp(view: number): Vec3 {
    return View.turn(new Vec3(-1, 2, -1).scale(1 / Math.sqrt(6)), view);
  }

  /** Turns a vector about the vertical axis by `view` quarter turns, the way three.js turns rotation.y. */
  private static turn(v: Vec3, view: number): Vec3 {
    const angle = View.wrap(view) * Math.PI / 2;
    const cos = Math.round(Math.cos(angle));
    const sin = Math.round(Math.sin(angle));
    return new Vec3(v.x * cos + v.z * sin, v.y, -v.x * sin + v.z * cos);
  }
}

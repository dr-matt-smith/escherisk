import type { Direction } from "./Direction.ts";
import { Vec3 } from "./Vec3.ts";

/**
 * One walkable tile. Coordinates are whole numbers on a grid, and `h` is the height of the walkable top:
 *   - a floor tile at (x, h, z) is a unit block from y = h-1 up to y = h, standing on a pillar down to y = 0
 *   - a stairs tile at (x, h, z) climbs from height h-1 to height h, going up towards its `dir`
 */
export class Tile {
  /** "x,h,z" - unique, because no two tiles share a grid position. */
  readonly id: string;

  private constructor(
    readonly kind: "floor" | "stairs",
    readonly x: number,
    readonly h: number,
    readonly z: number,
    /** Stairs only: the direction the stairs climb towards. */
    readonly dir: Direction | null,
  ) {
    this.id = `${x},${h},${z}`;
  }

  static floor(x: number, h: number, z: number): Tile {
    return new Tile("floor", x, h, z, null);
  }

  static stairs(x: number, h: number, z: number, dir: Direction): Tile {
    return new Tile("stairs", x, h, z, dir);
  }

  get isStairs(): boolean {
    return this.kind === "stairs";
  }

  /**
   * This tile after a quarter turn about the vertical line through (x, z) = (cx, cz), the same way three.js
   * turns things for a rotation of +90 degrees about y. Stairs turn too, so they climb a new way.
   */
  turnedAbout(cx: number, cz: number): Tile {
    const x = cx + (this.z - cz);
    const z = cz - (this.x - cx);
    return this.dir ? Tile.stairs(x, this.h, z, this.dir.turned) : Tile.floor(x, this.h, z);
  }

  /** How many steps a stairs tile has. SceneBuilder draws them, each 1/STEPS deep and 1/STEPS high. */
  static readonly STEPS = 4;

  /** Where the character stands: the middle of the top, or for stairs, on the step at the middle. */
  walkPoint(): Vec3 {
    return new Vec3(this.x, this.groundAt(this.x, this.z), this.z);
  }

  /**
   * The height of the surface at a point (x, z) inside this tile's square. For a floor tile it is the top.
   * For stairs it is the top of whichever step is under the point: step 0 at the low side, rising by
   * 1/STEPS for each step towards `dir`.
   */
  groundAt(x: number, z: number): number {
    if (!this.dir) return this.h;
    // How far along the climb the point is: 0 at the low edge of the square, 1 at the high edge.
    const along = (x - this.x) * this.dir.dx + (z - this.z) * this.dir.dz + 0.5;
    const step = Math.min(Tile.STEPS - 1, Math.max(0, Math.floor(along * Tile.STEPS)));
    return this.h - 1 + (step + 1) / Tile.STEPS;
  }

  /**
   * The edges of the steps (the "risers"), as the distance along the climb at which each step starts: 0 at
   * the low edge of the square. There is no riser at the high edge, because the top step is level with the
   * floor tile above.
   */
  riserPoints(): Vec3[] {
    if (!this.dir) return [];
    const points: Vec3[] = [];
    for (let step = 0; step < Tile.STEPS; step++) {
      const along = step / Tile.STEPS - 0.5;
      points.push(new Vec3(this.x + this.dir.dx * along, 0, this.z + this.dir.dz * along));
    }
    return points;
  }

  /** True if the point (x, z) is inside this tile's square (edges included). */
  contains(x: number, z: number): boolean {
    return Math.abs(x - this.x) <= 0.5 && Math.abs(z - this.z) <= 0.5;
  }
}

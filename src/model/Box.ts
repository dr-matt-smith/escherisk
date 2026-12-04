import type { Vec3 } from "./Vec3.ts";

/** A solid, axis-aligned box, given by its lowest and highest corners. */
export class Box {
  constructor(readonly min: Vec3, readonly max: Vec3) {}

  /** True if the ray from `origin` along `dir` passes through the box (the "slab" test). */
  isHitBy(origin: Vec3, dir: Vec3): boolean {
    let near = 0;
    let far = Infinity;
    for (const axis of ["x", "y", "z"] as const) {
      if (dir[axis] === 0) {
        if (origin[axis] <= this.min[axis] || origin[axis] >= this.max[axis]) return false;
        continue;
      }
      const t1 = (this.min[axis] - origin[axis]) / dir[axis];
      const t2 = (this.max[axis] - origin[axis]) / dir[axis];
      near = Math.max(near, Math.min(t1, t2));
      far = Math.min(far, Math.max(t1, t2));
    }
    return near < far;
  }
}

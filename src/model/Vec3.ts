/** A point or direction in 3D. Immutable: add() and scale() return a new Vec3. */
export class Vec3 {
  static readonly ZERO = new Vec3(0, 0, 0);

  constructor(readonly x: number, readonly y: number, readonly z: number) {}

  add(other: Vec3): Vec3 {
    return new Vec3(this.x + other.x, this.y + other.y, this.z + other.z);
  }

  scale(k: number): Vec3 {
    return new Vec3(this.x * k, this.y * k, this.z * k);
  }
}

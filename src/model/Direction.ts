/** One of the four grid directions on the ground: the way a stairs tile climbs, or a step between tiles. */
export class Direction {
  static readonly PLUS_X = new Direction("+x", 1, 0);
  static readonly MINUS_X = new Direction("-x", -1, 0);
  static readonly PLUS_Z = new Direction("+z", 0, 1);
  static readonly MINUS_Z = new Direction("-z", 0, -1);
  static readonly ALL: readonly Direction[] = [
    Direction.PLUS_X,
    Direction.MINUS_X,
    Direction.PLUS_Z,
    Direction.MINUS_Z,
  ];

  private constructor(readonly name: string, readonly dx: number, readonly dz: number) {}

  /** The direction with this name ("+x", "-x", "+z" or "-z"). Throws for any other name. */
  static fromName(name: string): Direction {
    const direction = Direction.ALL.find((d) => d.name === name);
    if (!direction) throw new Error(`"${name}" is not a direction: use "+x", "-x", "+z" or "-z"`);
    return direction;
  }

  /**
   * This direction after a quarter turn about the vertical axis, the same way three.js turns things for a
   * rotation of +90 degrees about y: +x becomes -z, -z becomes -x, -x becomes +z, and +z becomes +x.
   */
  get turned(): Direction {
    return Direction.ALL.find((d) => d.dx === this.dz && d.dz === -this.dx)!;
  }

  /** True for the two directions along the x axis. */
  get alongX(): boolean {
    return this.dx !== 0;
  }

  toString(): string {
    return this.name;
  }
}

import type { Level } from "./Level.ts";
import { Link } from "./Link.ts";
import { Move } from "./Move.ts";
import type { Tile } from "./Tile.ts";
import { Vec3 } from "./Vec3.ts";
import { View } from "./View.ts";

/**
 * A level as a graph, for finding paths. Every tile is a node. Two tiles are linked when the character can
 * step between them: neighbouring floor tiles at the same height, or a floor tile at either end of some
 * stairs. Illusion edges are links too, but each one only opens from its camera view (and only while both
 * its tiles are in place: see Level.activeIllusions).
 */
export class NavGraph {
  /** How far either side of a step's edge the character's hop up (or down) it starts and ends. */
  private static readonly HOP_HALF_LENGTH = 0.07;

  private readonly links = new Map<string, Link[]>();

  constructor(private readonly level: Level) {
    for (const tile of level.tiles) {
      this.links.set(tile.id, this.neighbours(tile).map((n) => new Link(n.id)));
    }
    for (const edge of level.activeIllusions) {
      this.links.get(edge.a)?.push(new Link(edge.b, edge));
      this.links.get(edge.b)?.push(new Link(edge.a, edge));
    }
  }

  /** The links out of a tile. */
  linksFrom(tileId: string): readonly Link[] {
    return this.links.get(tileId) ?? [];
  }

  /**
   * The shortest path from one tile to another, as a list of tile ids (both ends included), or null if
   * there is none. `view` is the camera view right now (0-3), or null while the camera is turning.
   *
   * It is a breadth-first search: every step costs the same, so the first time the search reaches the goal
   * is along a shortest path.
   */
  findPath(from: string, to: string, view: number | null): string[] | null {
    const cameFrom = new Map<string, string | null>([[from, null]]);
    const queue = [from];
    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current === to) {
        const path = [current];
        for (let step = cameFrom.get(current); step; step = cameFrom.get(step)) path.unshift(step);
        return path;
      }
      for (const link of this.linksFrom(current)) {
        if (link.isOpenFrom(view) && !cameFrom.has(link.to)) {
          cameFrom.set(link.to, current);
          queue.push(link.to);
        }
      }
    }
    return null;
  }

  /**
   * Turns a path of tile ids into the moves the character makes. A step between floor tiles is one move to
   * the next tile. A step onto, off or along stairs follows the steps: level along each step, then a short
   * hop up (or down) each step's edge. An illusion step is three moves: walk to the seam where the two
   * tiles appear to meet, jump instantly to the matching spot on the far tile (which looks like the same
   * spot on screen), then walk on.
   */
  movesAlong(path: readonly string[]): Move[] {
    const moves: Move[] = [];
    for (let i = 1; i < path.length; i++) {
      const from = this.level.tile(path[i - 1]);
      const to = this.level.tile(path[i]);
      const illusion = this.linksFrom(from.id).find((l) => l.to === to.id)?.illusion;
      if (illusion) {
        const seam = from.walkPoint().add(illusion.appearsAt(from, to)).scale(0.5);
        const jump = View.direction(illusion.view).scale(illusion.jumpLength(from, to));
        moves.push(Move.walkTo(seam));
        moves.push(Move.jumpTo(seam.add(jump), illusion.view));
      }
      moves.push(...this.stepMoves(from, to));
    }
    return moves;
  }

  /**
   * The moves for one step from tile `from` to its neighbour `to`. Walking straight from one walk point to
   * the next would cut through the corners of any steps in between, so for each step edge crossed there is
   * a hop: from just before the edge, at the height of the step being left, up to the higher of the two
   * steps right at the edge, then on to just after it, at the height of the step being reached.
   */
  private stepMoves(from: Tile, to: Tile): Move[] {
    const start = from.walkPoint();
    const end = to.walkPoint();
    const length = Math.hypot(end.x - start.x, end.z - start.z);
    const pointAt = (t: number): Vec3 => {
      const x = start.x + (end.x - start.x) * t;
      const z = start.z + (end.z - start.z) * t;
      const tile = [from, to].find((candidate) => candidate.contains(x, z)) ?? to;
      return new Vec3(x, tile.groundAt(x, z), z);
    };

    // Where along the step (0 = start, 1 = end) each step edge is crossed, in order.
    const crossings = [from, to]
      .flatMap((tile) => tile.riserPoints())
      .map((riser) => ((riser.x - start.x) * (end.x - start.x) + (riser.z - start.z) * (end.z - start.z)) / length ** 2)
      .filter((t) => t > 0 && t < 1)
      .sort((a, b) => a - b);

    const hop = NavGraph.HOP_HALF_LENGTH / length;
    const moves: Move[] = [];
    for (const t of crossings) {
      const before = pointAt(t - hop);
      const after = pointAt(t + hop);
      const edge = pointAt(t);
      // At the edge itself the character is at the higher of the two heights, so the hop clears the corner.
      moves.push(Move.walkTo(before));
      moves.push(Move.walkTo(new Vec3(edge.x, Math.max(before.y, after.y), edge.z)));
      moves.push(Move.walkTo(after));
    }
    moves.push(Move.walkTo(end, to.id));
    return moves;
  }

  /** The tiles the character can step to from `tile`, not counting illusion edges. */
  private neighbours(tile: Tile): Tile[] {
    const level = this.level;
    if (tile.isStairs && tile.dir) {
      const { dx, dz } = tile.dir;
      const found: Tile[] = [];
      const low = level.tileAt(tile.x - dx, tile.h - 1, tile.z - dz);
      // Above: a floor tile level with the top step, or more stairs (one higher) climbing the same way.
      const highFloor = level.tileAt(tile.x + dx, tile.h, tile.z + dz);
      const highStairs = level.tileAt(tile.x + dx, tile.h + 1, tile.z + dz);
      if (low && (!low.isStairs || low.dir === tile.dir)) found.push(low);
      if (highFloor && !highFloor.isStairs) found.push(highFloor);
      if (highStairs?.isStairs && highStairs.dir === tile.dir) found.push(highStairs);
      return found;
    }
    const found = level.tiles.filter((other) =>
      !other.isStairs && other.h === tile.h && Math.abs(other.x - tile.x) + Math.abs(other.z - tile.z) === 1
    );
    // Stairs whose bottom or top step meets this floor tile.
    for (const stairs of level.tiles.filter((t) => t.isStairs)) {
      if (this.neighbours(stairs).includes(tile)) found.push(stairs);
    }
    return found;
  }
}

import type { Level } from "../src/model/Level.ts";
import { NavGraph } from "../src/model/NavGraph.ts";
import { View } from "../src/model/View.ts";

/**
 * Solves a level the way a player would, for the tests: a breadth-first search over everything that can
 * change (the camera view, how each turning part is turned, and where the character stands), where a move
 * is a walk to any tile reachable from the current view, a turn of the view, or a turn of a part the
 * character is not standing on the arm of. Because it is breadth-first, the first solution found has the
 * fewest moves.
 */
export class LevelSolver {
  /** The fewest moves that reach the gem, such as "turn bridge 0" or "walk to 0,2,0", or null if none do. */
  static solve(level: Level): string[] | null {
    const start = { level, at: level.start, view: level.startView, moves: [] as string[] };
    const queue = [start];
    const seen = new Set([LevelSolver.key(start.level, start.at, start.view)]);
    while (queue.length > 0) {
      const { level: state, at, view, moves } = queue.shift()!;
      if (at === state.goal) return moves;
      const graph = new NavGraph(state);
      const next: { level: Level; at: string; view: number; moves: string[] }[] = [];
      for (const tile of state.tiles) {
        if (tile.id !== at && graph.findPath(at, tile.id, view)) {
          next.push({ level: state, at: tile.id, view, moves: [...moves, `walk to ${tile.id}`] });
        }
      }
      for (let other = 0; other < View.COUNT; other++) {
        if (other !== view) next.push({ level: state, at, view: other, moves: [...moves, `view ${other}`] });
      }
      state.rotators.forEach((rotator, index) => {
        if (!rotator.arms.includes(at)) {
          next.push({ level: state.turned(index), at, view, moves: [...moves, `turn bridge ${index}`] });
        }
      });
      for (const candidate of next) {
        const key = LevelSolver.key(candidate.level, candidate.at, candidate.view);
        if (!seen.has(key)) {
          seen.add(key);
          queue.push(candidate);
        }
      }
    }
    return null;
  }

  private static key(level: Level, at: string, view: number): string {
    return `${level.rotators.map((r) => r.turns).join(",")}|${at}|${view}`;
  }
}

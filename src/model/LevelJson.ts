import type { RotatorJson } from "./RotatorJson.ts";

/**
 * The shape of a level file in src/data/. Positions are [x, h, z]: grid x, the height of the walkable
 * top, and grid z. Level.fromJson() checks a file against this and turns it into a Level.
 *
 *     {
 *       "name": "One view",
 *       "description": "What the level is about (for the designer; not shown in the game)",
 *       "startView": 1,                  // the camera view (0-3) the level starts in
 *       "start": [0, 1, 0],              // the tile the character starts on
 *       "goal": [6, 3, 3],               // the tile with the gem
 *       "tiles": [
 *         { "at": [0, 1, 0] },                    // a floor tile
 *         { "at": [3, 2, -2], "stairs": "+x" }    // stairs, climbing towards +x, -x, +z or -z
 *       ],
 *       "illusions": [
 *         { "a": [4, 2, 0], "b": [5, 3, 2], "view": 0 }   // two tiles that line up from view 0
 *       ],
 *       "rotators": [                                       // optional: parts that turn (see RotatorJson)
 *         { "hub": [0, 2, 0], "arms": [[0, 2, -1], [0, 2, 1]] }
 *       ]
 *     }
 */
export interface LevelJson {
  name: string;
  description?: string;
  startView: number;
  start: number[];
  goal: number[];
  tiles: { at: number[]; stairs?: string }[];
  illusions: { a: number[]; b: number[]; view: number }[];
  rotators?: RotatorJson[];
}

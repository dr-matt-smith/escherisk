/**
 * A turning part of a level, in a level file (see LevelJson):
 *
 *     { "hub": [0, 2, 0], "arms": [[0, 2, -1], [0, 2, 1]] }
 *
 * `hub` is the floor tile in the middle, which the wheel hangs under. `arms` are the tiles fixed to it,
 * which swing round it. All of them must be tiles listed in the level's "tiles".
 */
export interface RotatorJson {
  hub: number[];
  arms: number[][];
}

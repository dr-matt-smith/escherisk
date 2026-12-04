// The level files in src/data/, for the tests: imported the same way as in src/main.ts.

import level1 from "../src/data/level1.json" with { type: "json" };
import level2 from "../src/data/level2.json" with { type: "json" };
import level3 from "../src/data/level3.json" with { type: "json" };
import level4 from "../src/data/level4.json" with { type: "json" };
import level5 from "../src/data/level5.json" with { type: "json" };
import level6 from "../src/data/level6.json" with { type: "json" };
import level7 from "../src/data/level7.json" with { type: "json" };
import { Level } from "../src/model/Level.ts";

/** Every level, in the same order as LEVELS in src/main.ts. */
export class TestLevels {
  static readonly ALL: readonly Level[] = [level1, level2, level3, level4, level5, level6, level7].map((data) =>
    Level.fromJson(data)
  );

  /**
   * Every way a level can be, as its turning parts turn: each combination of quarter turns of each part
   * (just the level itself if it has none).
   */
  static statesOf(level: Level): Level[] {
    let states = [level];
    level.rotators.forEach((_rotator, index) => {
      states = states.flatMap((state) => {
        const turns = [state];
        for (let turn = 1; turn < 4; turn++) turns.push(turns[turn - 1].turned(index));
        return turns;
      });
    });
    return states;
  }
}

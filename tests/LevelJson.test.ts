// Tests for Level.fromJson() in src/model/Level.ts: reading a level file, and the messages for broken ones.

import { test } from "node:test";
import assert from "node:assert/strict";
import { Level } from "../src/model/Level.ts";
import type { LevelJson } from "../src/model/LevelJson.ts";

function smallLevel(): LevelJson {
  return {
    name: "Tiny",
    startView: 0,
    start: [0, 1, 0],
    goal: [2, 2, 0],
    tiles: [{ at: [0, 1, 0] }, { at: [1, 2, 0], stairs: "+x" }, { at: [2, 2, 0] }],
    illusions: [],
  };
}

test("a level file becomes a Level: floor tiles, stairs, start and goal", () => {
  const level = Level.fromJson(smallLevel());
  assert.deepEqual(level.name, "Tiny");
  assert.deepEqual(level.tiles.map((t) => t.id), ["0,1,0", "1,2,0", "2,2,0"]);
  assert.deepEqual(level.tile("1,2,0").isStairs, true);
  assert.deepEqual(level.tile("1,2,0").dir?.name, "+x");
  assert.deepEqual([level.start, level.goal], ["0,1,0", "2,2,0"]);
});

test("a broken level file is rejected with a message that says what is wrong", () => {
  const broken = (change: (data: LevelJson) => void, message: string) => {
    const data = smallLevel();
    change(data);
    assert.throws(() => Level.fromJson(data), (error: Error) => error.message.includes(message));
  };
  broken((d) => d.tiles[0].at = [0, 1], "tiles[0].at should be a position [x, h, z]");
  broken((d) => d.tiles[1].stairs = "up", `"up" is not a direction`);
  broken((d) => d.goal = [9, 9, 9], `"goal" is 9,9,9, but there is no tile there`);
  broken((d) => d.illusions = [{ a: [0, 1, 0], b: [5, 5, 5], view: 0 }], "an illusion names tile 5,5,5");
});

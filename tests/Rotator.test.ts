// Tests for the turning parts of a level: src/model/Rotator.ts, Level.turned(), and levels 4 to 7.

import { test } from "node:test";
import assert from "node:assert/strict";
import { Direction } from "../src/model/Direction.ts";
import { Level } from "../src/model/Level.ts";
import type { LevelJson } from "../src/model/LevelJson.ts";
import { NavGraph } from "../src/model/NavGraph.ts";
import { Tile } from "../src/model/Tile.ts";
import { LevelSolver } from "./LevelSolver.ts";
import { TestLevels } from "./TestLevels.ts";

const BRIDGE = TestLevels.ALL[3];
const TURN_FOR_THE_BETTER = TestLevels.ALL[4];
const TWO_COGS = TestLevels.ALL[5];
const COGS_AT_TWO_HEIGHTS = TestLevels.ALL[6];

test("a quarter turn moves +x to -z, as three.js turns +90 degrees about y", () => {
  assert.equal(Direction.PLUS_X.turned, Direction.MINUS_Z);
  assert.equal(Direction.MINUS_Z.turned, Direction.MINUS_X);
  assert.equal(Direction.MINUS_X.turned, Direction.PLUS_Z);
  assert.equal(Direction.PLUS_Z.turned, Direction.PLUS_X);
  // three.js: x' = x cos + z sin, z' = -x sin + z cos, which for 90 degrees is x' = z, z' = -x.
  assert.equal(Tile.floor(3, 2, 1).turnedAbout(1, 1).id, "1,2,-1");
  assert.equal(Tile.stairs(1, 2, 2, Direction.PLUS_Z).turnedAbout(1, 1).dir, Direction.PLUS_X);
});

test("four quarter turns bring a turning part back where it started", () => {
  let level = BRIDGE;
  for (let turn = 0; turn < 4; turn++) level = level.turned(0);
  assert.deepEqual([...level.rotators[0].arms].sort(), [...BRIDGE.rotators[0].arms].sort());
  assert.equal(level.rotators[0].turns, 0);
});

test("level 4: turn the bridge to get on, walk to its middle, then turn it again to reach the gem", () => {
  const { start, goal } = BRIDGE;
  const hub = BRIDGE.rotators[0].hub;
  for (let view = 0; view < 4; view++) assert.equal(new NavGraph(BRIDGE).findPath(start, goal, view), null);

  const once = BRIDGE.turned(0);
  assert.notEqual(new NavGraph(once).findPath(start, hub, null), null, "one turn joins the start to the bridge");
  assert.equal(new NavGraph(once).findPath(start, goal, null), null, "but not yet to the gem");

  const twice = once.turned(0);
  assert.equal(new NavGraph(twice).findPath(start, hub, null), null, "two turns leave the start behind");
  assert.notEqual(new NavGraph(twice).findPath(hub, goal, null), null, "and join the middle to the gem");
});

test("level 5: the illusion only appears once the bridge turns to face it, and only from view 0", () => {
  const level = TURN_FOR_THE_BETTER;
  const [edge] = level.illusions;
  const hub = level.rotators[0].hub;
  assert.deepEqual(level.activeIllusions, [], "at first the bridge points elsewhere, so there is no illusion");
  assert.notEqual(new NavGraph(level).findPath(level.start, hub, null), null, "but it joins the start to its hub");

  const once = level.turned(0);
  assert.deepEqual(once.activeIllusions, [edge], "one turn puts the bridge's end where the illusion needs it");
  assert.notEqual(new NavGraph(once).findPath(hub, level.goal, edge.view), null, "from view 0 the way is open");
  for (const view of [1, 2, 3]) assert.equal(new NavGraph(once).findPath(hub, level.goal, view), null);

  for (const state of [level.turned(0).turned(0), level.turned(0).turned(0).turned(0)]) {
    assert.deepEqual(state.activeIllusions, [], "any other way round, the illusion is gone");
  }
});

test("an illusion may end where a turning arm only arrives after a turn, but not nowhere at all", () => {
  const level = (b: number[]): LevelJson => ({
    name: "Turn and see",
    startView: 0,
    start: [0, 1, 0],
    goal: [0, 1, 0],
    tiles: [{ at: [0, 1, 0] }, { at: [1, 1, 0] }],
    illusions: [{ a: b, b: [0, 1, 0], view: 0 }],
    rotators: [{ hub: [0, 1, 0], arms: [[1, 1, 0]] }],
  });
  assert.doesNotThrow(() => Level.fromJson(level([0, 1, -1])), "the arm gets to 0,1,-1 after one turn");
  assert.throws(
    () => Level.fromJson(level([5, 1, 5])),
    (error: Error) => error.message.includes("an illusion names tile 5,1,5, but there is no tile there, even after"),
  );
});

test("level 6: both cogs must turn, the second one from its own hub, and the gem needs view 2", () => {
  const moves = LevelSolver.solve(TWO_COGS);
  assert.notEqual(moves, null, "level 6 can be solved");
  assert.ok(moves!.includes("turn bridge 0") && moves!.includes("turn bridge 1"), moves!.join(", "));
  assert.ok(moves!.includes("view 2"), "the last step is an illusion, seen from view 2");
  // The last turn of the second bridge happens with the character on its hub.
  const lastTurn = moves!.lastIndexOf("turn bridge 1");
  const lastWalk = moves!.slice(0, lastTurn).filter((m) => m.startsWith("walk")).at(-1);
  assert.equal(lastWalk, `walk to ${TWO_COGS.rotators[1].hub}`);
});

test("level 7: the two bridges only meet through the illusion, with each turned the right way", () => {
  const level = COGS_AT_TWO_HEIGHTS;
  const [edge] = level.illusions;
  const high = level.rotators[1];
  // The illusion joins the end of one bridge to the end of the other, and only one way of turning them works.
  const open = TestLevels.statesOf(level).filter((state) => state.activeIllusions.length > 0);
  assert.equal(open.length, 1, "only one way of turning the two bridges makes them line up");
  assert.ok(open[0].rotators[0].arms.includes(edge.a) && open[0].rotators[1].arms.includes(edge.b));
  assert.ok(high.arms.every((arm) => level.tile(arm).h === 4), "the second bridge is two levels higher");

  const moves = LevelSolver.solve(level)!;
  assert.ok(moves.includes("view 1") && moves.includes("turn bridge 0") && moves.includes("turn bridge 1"));
});

test("two turning parts that could swing into each other are rejected", () => {
  const data: LevelJson = {
    name: "Clash",
    startView: 0,
    start: [0, 1, 5],
    goal: [0, 1, 5],
    tiles: [{ at: [0, 1, 5] }, { at: [0, 1, 0] }, { at: [1, 1, 0] }, { at: [3, 1, 0] }, { at: [3, 1, 1] }],
    illusions: [],
    rotators: [{ hub: [0, 1, 0], arms: [[1, 1, 0]] }, { hub: [3, 1, 0], arms: [[3, 1, 1]] }],
  };
  assert.doesNotThrow(() => Level.fromJson(data), "arms that reach 1,1,0 and 2,1,0 never meet");
  data.tiles.push({ at: [2, 1, 0] });
  data.rotators![0].arms.push([2, 1, 0]);
  assert.throws(
    () => Level.fromJson(data),
    (error: Error) => error.message.includes("could both be at 2,1,0 as they turn"),
  );
});

test("a badly placed turning part is rejected with a message that says what is wrong", () => {
  const level = (rotators: LevelJson["rotators"], extraTiles: LevelJson["tiles"] = []): LevelJson => ({
    name: "Turntable",
    startView: 0,
    start: [-2, 1, 0],
    goal: [2, 1, 0],
    tiles: [
      { at: [-2, 1, 0] },
      { at: [0, 1, 0] },
      { at: [1, 1, 0] },
      { at: [2, 1, 0] },
      ...extraTiles,
    ],
    illusions: [],
    rotators,
  });
  assert.doesNotThrow(() => Level.fromJson(level([{ hub: [0, 1, 0], arms: [[1, 1, 0]] }])));
  const broken = (data: LevelJson, message: string) => {
    assert.throws(() => Level.fromJson(data), (error: Error) => error.message.includes(message));
  };
  broken(level([{ hub: [5, 1, 5], arms: [] }]), "rotators[0].hub is 5,1,5, but there is no floor tile there");
  broken(level([{ hub: [0, 1, 0], arms: [[0, 1, 1]] }]), "has an arm at 0,1,1, but there is no tile there");
  broken(level([{ hub: [0, 1, 0], arms: [[1, 1, 0], [2, 1, 0]] }]), "would carry 2,1,0 away");
  broken(level([{ hub: [0, 1, 0], arms: [[1, 1, 0]] }], [{ at: [0, 1, -1] }]), "would hit the tile at 0,1,-1");
});

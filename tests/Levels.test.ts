// Tests for the level files in src/data/ - run on every save by "npm run dev".
// Add a level and these check it for you.

import { test } from "node:test";
import assert from "node:assert/strict";
import { IllusionEdge } from "../src/model/IllusionEdge.ts";
import { Level } from "../src/model/Level.ts";
import { LevelSolver } from "./LevelSolver.ts";
import { TestLevels } from "./TestLevels.ts";
import { Tile } from "../src/model/Tile.ts";
import { NavGraph } from "../src/model/NavGraph.ts";
import { View } from "../src/model/View.ts";
import { VisibilityChecker } from "../src/model/VisibilityChecker.ts";

test("every illusion edge in every level really lines up from its view, whenever both its tiles are there", () => {
  for (const level of TestLevels.ALL) {
    const states = TestLevels.statesOf(level);
    for (const edge of level.illusions) {
      const where = `${level.name}: ${edge.a} -> ${edge.b}`;
      const present = states.filter((state) => state.activeIllusions.includes(edge));
      assert.ok(present.length > 0, `${where} never has both its tiles in place`);
      for (const state of present) assert.ok(edge.isValid(state), `${where} doesn't line up from view ${edge.view}`);
    }
  }
});

test("an illusion fails if the lower tile would appear on the camera's side, in front of the higher one", () => {
  // Level 2's first draft: from view 3, a platform two levels below the tower top appeared on the camera's
  // side of it, so the tower top's side face was drawn over the platform and gave the height away.
  const level = TestLevels.ALL[1];
  const edge = new IllusionEdge("1,4,-4", "2,2,-6", 3);
  const withOldPlatform = new Level(
    level.name,
    [...level.tiles, Tile.floor(2, 2, -6)],
    [edge],
    level.start,
    level.goal,
    0,
  );
  assert.ok(!edge.isValid(withOldPlatform));
});

test("an illusion edge seen from the wrong view does not line up", () => {
  const level = TestLevels.ALL[0];
  const edge = level.illusions[0];
  const wrongView = new IllusionEdge(edge.a, edge.b, View.wrap(edge.view + 1));
  assert.ok(!wrongView.isValid(level));
});

test("from each illusion's view, no block hides any tile of the level", () => {
  for (const level of TestLevels.ALL) {
    for (const state of TestLevels.statesOf(level)) {
      const checker = new VisibilityChecker(state);
      for (const edge of state.activeIllusions) {
        assert.deepEqual(checker.hiddenTiles(edge.view), [], `${level.name}, view ${edge.view}`);
      }
    }
  }
});

test("no level can be finished as it starts: each needs an illusion or a turn of a bridge", () => {
  for (const level of TestLevels.ALL) {
    assert.deepEqual(new NavGraph(level).findPath(level.start, level.goal, null), null, level.name);
  }
});

test("level 3 opens only from view 1, and climbs both flights of stairs on the way", () => {
  const level = TestLevels.ALL[2];
  const graph = new NavGraph(level);
  for (const view of [0, 2, 3]) assert.deepEqual(graph.findPath(level.start, level.goal, view), null);
  const path = graph.findPath(level.start, level.goal, 1);
  assert.deepEqual(path?.slice(0, 7), ["-3,1,0", "-2,1,0", "-1,1,0", "0,2,0", "1,3,0", "2,3,0", "2,3,1"]);
  assert.deepEqual(path?.at(-1), level.goal);
});

test("level 2 needs two views, one after the other", () => {
  const level = TestLevels.ALL[1];
  const graph = new NavGraph(level);
  for (let view = 0; view < View.COUNT; view++) {
    assert.deepEqual(graph.findPath(level.start, level.goal, view), null, `view ${view} alone is not enough`);
  }
  const [first, second] = level.illusions;
  assert.deepEqual(
    graph.findPath(level.start, second.a, first.view),
    ["2,1,2", "2,1,1", "2,1,0", "1,1,0", "0,1,0", "-2,3,-3", "-1,3,-3", "0,4,-3", "1,4,-3", "1,4,-4"],
  );
  assert.deepEqual(graph.findPath(second.a, level.goal, second.view), [second.a, "4,2,-6", "5,2,-6", level.goal]);
});

test("every level can be solved, by walking, turning the view and turning bridges", () => {
  for (const level of TestLevels.ALL) assert.notEqual(LevelSolver.solve(level), null, level.name);
});

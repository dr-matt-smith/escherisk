// Tests for src/model/NavGraph.ts, using level 1 - run on every save by "npm run dev".

import { test } from "node:test";
import assert from "node:assert/strict";
import { TestLevels } from "./TestLevels.ts";
import { NavGraph } from "../src/model/NavGraph.ts";
import { Vec3 } from "../src/model/Vec3.ts";
import { View } from "../src/model/View.ts";

const LEVEL = TestLevels.ALL[0];

test("the stairs connect the low path to the upper path", () => {
  const path = new NavGraph(LEVEL).findPath(LEVEL.start, "4,2,0", null);
  assert.deepEqual(path, ["0,1,0", "0,1,-1", "0,1,-2", "1,1,-2", "2,1,-2", "3,2,-2", "4,2,-2", "4,2,-1", "4,2,0"]);
});

test("an illusion link only opens from its view", () => {
  const graph = new NavGraph(LEVEL);
  const view = LEVEL.illusions[0].view;
  for (let other = 0; other < View.COUNT; other++) {
    if (other !== view) assert.deepEqual(graph.findPath(LEVEL.start, LEVEL.goal, other), null);
  }
  assert.deepEqual(graph.findPath(LEVEL.start, LEVEL.goal, null), null, "not while the camera is turning");
  assert.deepEqual(graph.findPath(LEVEL.start, LEVEL.goal, view)?.at(-1), LEVEL.goal);
});

test("illusion links work in both directions", () => {
  const edge = LEVEL.illusions[0];
  assert.deepEqual(new NavGraph(LEVEL).findPath(edge.b, edge.a, edge.view), [edge.b, edge.a]);
});

test("crossing an illusion walks to the seam, jumps along the view direction, then walks on", () => {
  const edge = LEVEL.illusions[0];
  const moves = new NavGraph(LEVEL).movesAlong([edge.a, edge.b]);
  assert.deepEqual(moves.length, 3);
  const [toSeam, jump, arrive] = moves;
  assert.deepEqual(toSeam.to, new Vec3(4, 2, 0.5));
  assert.ok(jump.jump);
  assert.deepEqual(jump.view, edge.view);
  // The jump is exactly along the view direction, so it looks like no movement at all on screen.
  const k = jump.to.y - toSeam.to.y;
  assert.deepEqual(jump.to, toSeam.to.add(View.direction(edge.view).scale(k)));
  assert.deepEqual(arrive.tile, edge.b);
});

test("a path ends each step on the next tile, and stands halfway up the stairs on the stairs", () => {
  const moves = new NavGraph(LEVEL).movesAlong(["2,1,-2", "3,2,-2", "4,2,-2"]);
  assert.deepEqual(moves.filter((m) => m.tile !== null).map((m) => m.tile), ["3,2,-2", "4,2,-2"]);
  assert.deepEqual(LEVEL.tile("3,2,-2").walkPoint(), new Vec3(3, 1.75, -2), "on the third of four steps");
});

test("climbing stairs hops up each step's edge: level along a step, then up", () => {
  const moves = new NavGraph(LEVEL).movesAlong(["2,1,-2", "3,2,-2"]);
  const heights = moves.map((m) => m.to.y);
  // Each hop: the height before the edge, the higher height at the edge, then the height after it.
  assert.deepEqual(heights, [1, 1.25, 1.25, 1.25, 1.5, 1.5, 1.75]);
});

test("in every level, no step between neighbouring tiles goes below the surface (through a step)", () => {
  for (const level of TestLevels.ALL) {
    const graph = new NavGraph(level);
    for (const from of level.tiles) {
      for (const link of graph.linksFrom(from.id)) {
        if (link.illusion) continue;
        const to = level.tile(link.to);
        let previous = from.walkPoint();
        for (const move of graph.movesAlong([from.id, to.id])) {
          for (let i = 0; i <= 20; i++) {
            const p = previous.add(move.to.add(previous.scale(-1)).scale(i / 20));
            const ground = Math.max(...[from, to].filter((t) => t.contains(p.x, p.z)).map((t) => t.groundAt(p.x, p.z)));
            assert.ok(
              p.y >= ground - 1e-9,
              `${level.name}: ${from.id} -> ${to.id} goes under the surface at ${p.x}, ${p.z}`,
            );
          }
          previous = move.to;
        }
      }
    }
  }
});

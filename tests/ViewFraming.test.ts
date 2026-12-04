// Tests for src/model/ViewFraming.ts and the screen directions in src/model/View.ts.

import { test } from "node:test";
import assert from "node:assert/strict";
import { TestLevels } from "./TestLevels.ts";
import type { Vec3 } from "../src/model/Vec3.ts";
import { View } from "../src/model/View.ts";
import { ViewFraming } from "../src/model/ViewFraming.ts";

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

test("screen right and screen up are at right angles to each other and to the view direction", () => {
  for (let view = 0; view < View.COUNT; view++) {
    const d = View.direction(view);
    assert.ok(Math.abs(dot(View.screenRight(view), d)) < 1e-9);
    assert.ok(Math.abs(dot(View.screenUp(view), d)) < 1e-9);
    assert.ok(Math.abs(dot(View.screenRight(view), View.screenUp(view))) < 1e-9);
    assert.ok(View.screenUp(view).y > 0, "up on screen points upwards");
  }
});

test("a taller level needs more screen height", () => {
  const oneView = new ViewFraming(TestLevels.ALL[0]);
  const longClimb = new ViewFraming(TestLevels.ALL[2]);
  assert.ok(longClimb.halfHeight > oneView.halfHeight);
});

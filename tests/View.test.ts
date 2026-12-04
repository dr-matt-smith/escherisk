// Tests for src/model/View.ts - run on every save by "npm run dev".

import { test } from "node:test";
import assert from "node:assert/strict";
import { Vec3 } from "../src/model/Vec3.ts";
import { View } from "../src/model/View.ts";

test("view 0 looks from (1, 1, 1), and each view turns 90 degrees", () => {
  assert.deepEqual(View.direction(0), new Vec3(1, 1, 1));
  assert.deepEqual(View.direction(1), new Vec3(1, 1, -1));
  assert.deepEqual(View.direction(2), new Vec3(-1, 1, -1));
  assert.deepEqual(View.direction(3), new Vec3(-1, 1, 1));
});

test("views wrap round: 4 is view 0, and -1 is view 3", () => {
  assert.deepEqual(View.wrap(4), 0);
  assert.deepEqual(View.wrap(-1), 3);
  assert.deepEqual(View.direction(4), View.direction(0));
});

test("matches three.js: rotating (1, 1, 1) about y by view * 90 degrees gives the view's direction", () => {
  for (let view = 0; view < View.COUNT; view++) {
    const angle = view * Math.PI / 2;
    // three.js rotation about y: x' = x cos + z sin, z' = -x sin + z cos
    const x = Math.round(Math.cos(angle) + Math.sin(angle));
    const z = Math.round(-Math.sin(angle) + Math.cos(angle));
    assert.deepEqual(View.direction(view), new Vec3(x, 1, z));
  }
});

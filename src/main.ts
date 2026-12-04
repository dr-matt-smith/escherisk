// main.ts - the app's start script. It registers the A-Frame components, then starts the game with the
// levels to play.
//
// public/index.html loads the bundle of this file in its <head>, straight after A-Frame, because A-Frame
// components must be registered before the <a-scene> that uses them is created.

import type { Scene } from "./aframe/Scene.ts";
import { OrthoCamera } from "./components/OrthoCamera.ts";
import { SnapRotate } from "./components/SnapRotate.ts";
import level1 from "./data/level1.json" with { type: "json" };
import level2 from "./data/level2.json" with { type: "json" };
import level3 from "./data/level3.json" with { type: "json" };
import level4 from "./data/level4.json" with { type: "json" };
import level5 from "./data/level5.json" with { type: "json" };
import level6 from "./data/level6.json" with { type: "json" };
import level7 from "./data/level7.json" with { type: "json" };
import { Game } from "./game/Game.ts";

/**
 * The levels, in the order they are played. The level files are imported, so the bundle (dist/app.js)
 * contains them, and the page works opened straight from the disk. To add a level, write a file in
 * src/data/, import it above, and add it here.
 */
const LEVELS = [level1, level2, level3, level4, level5, level6, level7];

OrthoCamera.register("ortho-camera", ["camera"]);
SnapRotate.register("snap-rotate");
Game.register("game");

// The "game" component exists once the scene has loaded; then hand it the levels.
document.addEventListener("DOMContentLoaded", () => {
  const scene = document.querySelector("a-scene") as Scene;
  const start = () => Game.on(scene, "game").start(LEVELS);
  if (scene.hasLoaded) start();
  else scene.addEventListener("loaded", start, { once: true });
});

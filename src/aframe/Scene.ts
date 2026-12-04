import type * as ThreeModule from "three";
import type { Entity } from "./Entity.ts";

/** The <a-scene> element. */
export interface Scene extends Entity {
  camera: ThreeModule.Camera;
  canvas: HTMLCanvasElement;
  /** True once the scene and everything in it has loaded (A-Frame then fires "loaded"). */
  hasLoaded: boolean;
}

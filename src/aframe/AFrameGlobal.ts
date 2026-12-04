import type * as ThreeModule from "three";

/**
 * The AFRAME global. A-Frame is loaded by a <script> tag in public/index.html (not bundled), and it puts two
 * globals on the page: AFRAME, and THREE (the copy of three.js inside A-Frame). Only *types* are imported
 * from the three.js type package - "import type" disappears when bundling, so app.js stays small.
 */
export interface AFrameGlobal {
  registerComponent(name: string, definition: object): void;
}

declare global {
  const AFRAME: AFrameGlobal;
  /** three.js, as a value: new THREE.Vector3(), THREE.MathUtils... */
  const THREE: typeof ThreeModule;
  /** three.js, as types: the ones this project uses, so they can be written THREE.Object3D. */
  namespace THREE {
    type Camera = ThreeModule.Camera;
    type Object3D = ThreeModule.Object3D;
  }
}

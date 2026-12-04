// OrthoCamera - the "ortho-camera" component: an isometric, orthographic camera on screen, and an
// ordinary perspective camera in VR and AR.
//
// A-Frame's camera component only makes perspective cameras. An orthographic camera has no perspective -
// things far away are drawn the same size as things close up - and that is what lets two platforms far apart
// in 3D line up perfectly on screen. A headset can't use one (each eye needs real perspective, and the
// headset decides where the camera is), so in VR and AR this component swaps the perspective camera back in.

import { Behaviour } from "../aframe/Behaviour.ts";
import type { Entity } from "../aframe/Entity.ts";

export class OrthoCamera extends Behaviour {
  /** How far the camera sits from the middle of the level. Far enough to be outside it from every view. */
  private static readonly DISTANCE = 30;
  /** Extra room around the level, as a fraction of its size: space for the panels at the top of the page. */
  private static readonly MARGIN = 1.2;

  readonly ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, OrthoCamera.DISTANCE * 4);
  private readonly perspective: THREE.Object3D;
  /** What must fit on screen, in world units either side of the middle. frame() sets them. */
  private halfWidth = 5;
  private halfHeight = 5;

  constructor(el: Entity) {
    super(el);
    this.perspective = el.getObject3D("camera")!;

    // Look down at the middle of the rig from (1, 1, 1): turned 45 degrees, and tilted down 35.26 degrees.
    el.object3D.position.set(OrthoCamera.DISTANCE, OrthoCamera.DISTANCE, OrthoCamera.DISTANCE);
    el.object3D.rotation.set(-Math.atan(1 / Math.SQRT2), Math.PI / 4, 0, "YXZ");

    this.useCamera(this.ortho);
    addEventListener("resize", this.fitToScreen);
    this.fitToScreen();

    const scene = el.sceneEl;
    scene.addEventListener("enter-vr", this.onEnterXR);
    scene.addEventListener("exit-vr", this.onExitXR);
  }

  private useCamera(camera: THREE.Object3D): void {
    this.el.setObject3D("camera", camera);
    this.el.sceneEl.camera = camera as THREE.Camera;
  }

  /**
   * Zooms so that this much of the world fits on screen: `halfWidth` either side of the middle, across the
   * screen, and `halfHeight` above and below it (in world units; see ViewFraming).
   */
  frame(halfWidth: number, halfHeight: number): void {
    this.halfWidth = halfWidth;
    this.halfHeight = halfHeight;
    this.fitToScreen();
  }

  /** Fits what frame() asked for, whatever shape the window is. */
  private fitToScreen = (): void => {
    const width = this.el.sceneEl.canvas?.clientWidth || innerWidth;
    const height = this.el.sceneEl.canvas?.clientHeight || innerHeight;
    const aspect = width / height;
    const halfHeight = Math.max(this.halfHeight, this.halfWidth / aspect) * OrthoCamera.MARGIN;
    this.ortho.top = halfHeight;
    this.ortho.bottom = -halfHeight;
    this.ortho.left = -halfHeight * aspect;
    this.ortho.right = halfHeight * aspect;
    this.ortho.updateProjectionMatrix();
  };

  // In a headset the camera is wherever the headset is, measured from the scene's origin - so this entity
  // goes back to the origin, with no rotation, and the perspective camera comes back.
  private onEnterXR = (): void => {
    this.el.object3D.position.set(0, 0, 0);
    this.el.object3D.rotation.set(0, 0, 0);
    this.useCamera(this.perspective);
  };

  private onExitXR = (): void => {
    this.el.object3D.position.set(OrthoCamera.DISTANCE, OrthoCamera.DISTANCE, OrthoCamera.DISTANCE);
    this.el.object3D.rotation.set(-Math.atan(1 / Math.SQRT2), Math.PI / 4, 0, "YXZ");
    this.useCamera(this.ortho);
    this.fitToScreen();
  };

  override remove(): void {
    removeEventListener("resize", this.fitToScreen);
  }
}

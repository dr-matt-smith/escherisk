// SnapRotate - the "snap-rotate" component, for the camera rig: turns the view around the level, always
// coming to rest on one of four views, 90 degrees apart.
//
// The camera is a child of the rig, so turning the rig swings the camera around the middle of the level.
// While dragging, the rig follows the pointer freely; when the drag ends it eases to the nearest view.

import { Behaviour } from "../aframe/Behaviour.ts";
import { View } from "../model/View.ts";

export class SnapRotate extends Behaviour {
  /** Degrees of turn for each pixel dragged. */
  private static readonly DRAG_SPEED = 0.35;
  /** How quickly the rig eases towards its target: the time, in ms, to cover about two thirds of the way. */
  private static readonly EASE_MS = 120;

  /** The angle the rig is at right now, in degrees. */
  private angle = 0;
  /** The view the rig is heading for. Not wrapped to 0-3, so turning past 3 to 4 goes the short way round. */
  private target = 0;
  private dragging = false;
  private dragStartAngle = 0;

  /** Jumps straight to a view, with no easing. */
  setView(view: number): void {
    this.target = view;
    this.angle = view * 90;
  }

  /** Turns the view by a number of 90 degree steps: -1 is one step left, 1 one step right. */
  turn(steps: number): void {
    this.target += steps;
  }

  /** Eases to a view (0-3), whichever way round is shorter. */
  turnTo(view: number): void {
    const current = View.wrap(this.target);
    let steps = view - current;
    if (steps > 2) steps -= 4;
    if (steps < -2) steps += 4;
    this.target += steps;
  }

  startDrag(): void {
    this.dragging = true;
    this.dragStartAngle = this.angle;
  }

  /** `dx` is how far the pointer has moved across since the drag started, in pixels. */
  drag(dx: number): void {
    this.angle = this.dragStartAngle - dx * SnapRotate.DRAG_SPEED;
  }

  endDrag(): void {
    this.dragging = false;
    this.target = Math.round(this.angle / 90);
  }

  /** The view (0-3) the rig is resting on, or null while it is turning. */
  get view(): number | null {
    if (this.dragging || Math.abs(this.target * 90 - this.angle) > 0.5) return null;
    return View.wrap(this.target);
  }

  override tick(_time: number, dt: number): void {
    const scene = this.el.sceneEl;
    if (scene.is("vr-mode") || scene.is("ar-mode")) {
      this.el.object3D.rotation.y = 0; // in a headset you walk around the level yourself
      return;
    }
    if (!this.dragging) {
      const goal = this.target * 90;
      this.angle += (goal - this.angle) * (1 - Math.exp(-dt / SnapRotate.EASE_MS));
      if (Math.abs(goal - this.angle) < 0.01) this.angle = goal;
    }
    this.el.object3D.rotation.y = THREE.MathUtils.degToRad(this.angle);
  }
}

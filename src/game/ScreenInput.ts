import type { SnapRotate } from "../components/SnapRotate.ts";

/**
 * Mouse, touch and keyboard input on screen (not in VR or AR). Dragging across the scene turns the camera
 * rig; a press and release without moving is a click; Q / E and the arrow keys turn the view a step.
 */
export class ScreenInput {
  /** A pointer that moves less than this many pixels between press and release is a click, not a drag. */
  private static readonly CLICK_SLOP = 6;

  private downX = 0;
  private downY = 0;
  private pressed = false;
  private dragging = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly rig: SnapRotate,
    /** Input is ignored while this returns false (in VR and AR). */
    private readonly isActive: () => boolean,
    /** Called with the pointer's position on the page for each click. */
    private readonly onClick: (clientX: number, clientY: number) => void,
  ) {
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    document.addEventListener("keydown", this.onKeyDown);
  }

  private onPointerDown = (event: PointerEvent): void => {
    if (!this.isActive()) return;
    this.downX = event.clientX;
    this.downY = event.clientY;
    this.pressed = true;
    this.dragging = false;
    this.canvas.setPointerCapture(event.pointerId);
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (!this.pressed) return;
    const dx = event.clientX - this.downX;
    if (!this.dragging && Math.hypot(dx, event.clientY - this.downY) > ScreenInput.CLICK_SLOP) {
      this.dragging = true;
      this.rig.startDrag();
    }
    if (this.dragging) this.rig.drag(dx);
  };

  private onPointerUp = (event: PointerEvent): void => {
    if (!this.pressed) return;
    this.pressed = false;
    if (this.dragging) this.rig.endDrag();
    else this.onClick(event.clientX, event.clientY);
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    if (!this.isActive()) return;
    if (event.key === "q" || event.key === "ArrowLeft") this.rig.turn(-1);
    if (event.key === "e" || event.key === "ArrowRight") this.rig.turn(1);
  };
}

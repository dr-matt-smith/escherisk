import type { Entity } from "../aframe/Entity.ts";
import type { Scene } from "../aframe/Scene.ts";
import type { Vec3 } from "../model/Vec3.ts";
import { View } from "../model/View.ts";
import type { Hud } from "../ui/Hud.ts";

/**
 * Everything about VR and AR. On entering, the level shrinks to a tabletop diorama in front of you. In AR,
 * a tap on a real surface places it there (A-Frame's ar-hit-test component moves #world); after that, taps
 * walk the character - until "Place again" is pressed.
 */
export class XrSupport {
  /** The diorama's size: this many metres per tile. */
  private static readonly SCALE = 0.06;
  /** How close (in degrees) you must be to looking along a view for its illusions to work. */
  private static readonly VIEW_TOLERANCE = 12;

  /** In AR, true once the diorama has been placed on a surface. */
  private placed = false;

  constructor(
    private readonly scene: Scene,
    private readonly world: Entity,
    hud: Hud,
    /** Called after entering or leaving VR or AR. */
    onModeChange: () => void,
  ) {
    scene.addEventListener("enter-vr", () => {
      hud.setMode(true, this.inAR);
      // About a metre off the floor, a little in front of where you started.
      world.object3D.scale.setScalar(XrSupport.SCALE);
      world.object3D.position.set(0, 1.0, -0.6);
      this.setPlacing(true);
      onModeChange();
    });
    scene.addEventListener("exit-vr", () => {
      hud.setMode(false, false);
      world.object3D.scale.setScalar(1);
      world.object3D.position.set(0, 0, 0);
      world.object3D.quaternion.identity();
      onModeChange();
    });
    scene.addEventListener("ar-hit-test-select", () => {
      this.placed = true;
      setTimeout(() => this.scene.setAttribute("ar-hit-test", "enabled", false));
    });
    hud.onButton("place-again", () => this.setPlacing(true));
    // Taps on the HTML overlay shouldn't also count as taps in the scene.
    hud.overlay.addEventListener("beforexrselect", (event) => event.preventDefault());
  }

  /** True in VR or AR. */
  get active(): boolean {
    return this.scene.is("vr-mode") || this.scene.is("ar-mode");
  }

  get inAR(): boolean {
    return this.scene.is("ar-mode");
  }

  /** True in AR until the diorama has been placed. */
  get waitingToPlace(): boolean {
    return this.inAR && !this.placed;
  }

  /** True when a selected tile should walk the character (not when a tap is placing the diorama). */
  get acceptsTileClicks(): boolean {
    return this.active && !this.waitingToPlace;
  }

  /**
   * In a headset the view is wherever you are standing. This finds the direction from the middle of the
   * level to your head, in the level's own coordinates, and checks whether it is close to one of the four
   * view directions. It is never pixel-perfect (each eye has real perspective), so close is enough.
   */
  viewFrom(levelEl: Entity, centre: Vec3): number | null {
    const head = new THREE.Vector3();
    this.scene.camera.getWorldPosition(head);
    levelEl.object3D.worldToLocal(head);
    head.sub(new THREE.Vector3(centre.x, centre.y, centre.z)).normalize();
    for (let view = 0; view < View.COUNT; view++) {
      const d = View.direction(view);
      const towards = new THREE.Vector3(d.x, d.y, d.z).normalize();
      if (THREE.MathUtils.radToDeg(head.angleTo(towards)) < XrSupport.VIEW_TOLERANCE) return view;
    }
    return null;
  }

  private setPlacing(placing: boolean): void {
    this.placed = !placing;
    this.scene.setAttribute("ar-hit-test", "enabled", placing);
  }
}

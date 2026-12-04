import type { Entity } from "../aframe/Entity.ts";
import type { Vec3 } from "../model/Vec3.ts";

/** The entities SceneBuilder made for a level: the ones the game needs to reach again. */
export class BuiltLevel {
  /** The two colours the gem shimmers between once it has been reached. */
  private static readonly WIN_COLOURS = ["#5ee0f2", "#ff6fb5"];

  constructor(
    /** The entity for each tile, by tile id: the things that can be clicked. */
    private readonly tileEntities: Map<string, Entity>,
    /** For each turning part (in the order of the level's rotators), the entity that holds its tiles. */
    private readonly rotatorEntities: readonly Entity[],
    /** For each turning part, the wheel the player clicks to turn it. */
    readonly wheels: readonly Entity[],
    readonly character: Entity,
    readonly goal: Entity,
    /** A ring that shows where the character is heading. */
    readonly marker: Entity,
  ) {}

  /** The entity for each tile, by tile id. */
  get tiles(): ReadonlyMap<string, Entity> {
    return this.tileEntities;
  }

  /**
   * Turns part `index` a quarter turn, smoothly, then calls `done`. It turns +90 degrees about y, the same
   * way as Level.turned(), so the entities end up where the new Level says the tiles are.
   */
  turnRotator(index: number, done: () => void): void {
    const entity = this.rotatorEntities[index];
    const degrees = Math.round(entity.object3D.rotation.y * 180 / Math.PI) + 90;
    entity.addEventListener("animationcomplete__turn", () => done(), { once: true });
    entity.setAttribute(
      "animation__turn",
      `property: rotation; from: 0 ${degrees - 90} 0; to: 0 ${degrees} 0; dur: 700; easing: easeInOutQuad`,
    );
  }

  /** After a turn, the tiles of a turning part have new ids: `from[i]` is now `to[i]`. */
  renameTiles(from: readonly string[], to: readonly string[]): void {
    const entities = from.map((id) => this.tileEntities.get(id)!);
    for (const id of from) this.tileEntities.delete(id);
    entities.forEach((entity, i) => {
      entity.dataset.tile = to[i];
      this.tileEntities.set(to[i], entity);
    });
  }

  /**
   * The gem celebrates being reached: it pops up in size, glows brighter, and shimmers between two new
   * colours (A-Frame's animation component can animate a colour, such as material.color).
   */
  celebrateGoal(): void {
    const goal = this.goal;
    const [from, to] = BuiltLevel.WIN_COLOURS;
    goal.setAttribute("material", "emissiveIntensity", 0.9);
    goal.setAttribute(
      "animation__pop",
      "property: scale; from: 1 1 1; to: 1.6 1.6 1.6; dur: 500; easing: easeOutBack",
    );
    goal.setAttribute(
      "animation__colour",
      `property: material.color; type: color; from: ${from}; to: ${to}; ` +
        "dir: alternate; loop: true; dur: 700; easing: easeInOutSine",
    );
    goal.setAttribute(
      "animation__glow",
      `property: material.emissive; type: color; from: ${from}; to: ${to}; ` +
        "dir: alternate; loop: true; dur: 700; easing: easeInOutSine",
    );
    goal.setAttribute("animation", "dur", 1200); // spins faster
  }

  /** Shows the marker ring on a point (a tile's walk point), or hides it with null. */
  showMarkerAt(point: Vec3 | null): void {
    this.marker.object3D.visible = point !== null;
    if (point) this.marker.object3D.position.set(point.x, point.y + 0.03, point.z);
  }
}

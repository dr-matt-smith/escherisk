import type * as ThreeModule from "three";
import type { FireworkSound } from "../audio/FireworkSound.ts";
import { Vec3 } from "../model/Vec3.ts";
import { FireworkBurst } from "./FireworkBurst.ts";

/**
 * The celebration when the character reaches the gem: a firework burst over the gem, with a bang. For a
 * bigger show, raise BURSTS: the extra bursts go off one after another, in other colours, around and above
 * the gem. The game calls tick() every frame until `finished` is true.
 */
export class Fireworks {
  private static readonly COLOURS = ["#ff6fb5", "#5ee0f2", "#ffd34d", "#7af0a8", "#b88cff"];
  private static readonly BURSTS = 1;
  /** The time between one burst and the next, in milliseconds. */
  private static readonly GAP_MS = 280;

  private readonly bursts: FireworkBurst[] = [];
  private launched = 0;
  private elapsedMs = 0;

  /** Starts the show over `at` (a point in the parent's coordinates, such as the goal tile's walk point). */
  constructor(
    private readonly parent: ThreeModule.Object3D,
    private readonly at: Vec3,
    private readonly sound: FireworkSound,
  ) {}

  /** True once every burst has gone off and faded away. */
  get finished(): boolean {
    return this.launched === Fireworks.BURSTS && this.bursts.length === 0;
  }

  /** Every frame: sets off any burst that is due, and moves the others on. `dt` is in milliseconds. */
  tick(dt: number): void {
    this.elapsedMs += dt;
    while (this.launched < Fireworks.BURSTS && this.elapsedMs >= this.launched * Fireworks.GAP_MS) {
      this.launch(this.launched);
      this.launched++;
    }
    // A long pause (such as a hidden browser tab) would otherwise throw the sparks a long way at once.
    const seconds = Math.min(dt, 50) / 1000;
    for (const burst of [...this.bursts]) {
      burst.update(seconds);
      if (burst.finished) this.remove(burst);
    }
  }

  /** Stops the show at once, such as when the player moves to another level. */
  dispose(): void {
    for (const burst of [...this.bursts]) this.remove(burst);
    this.launched = Fireworks.BURSTS;
  }

  /** The first burst goes off at the gem itself; the rest at random points above and around it. */
  private launch(index: number): void {
    const spread = index === 0 ? 0 : 1.2;
    const centre = new Vec3(
      this.at.x + (Math.random() - 0.5) * spread,
      this.at.y + 0.6 + (index === 0 ? 0 : 0.6 + Math.random() * 0.9),
      this.at.z + (Math.random() - 0.5) * spread,
    );
    this.bursts.push(new FireworkBurst(this.parent, centre, Fireworks.COLOURS[index % Fireworks.COLOURS.length]));
    this.sound.bang();
  }

  private remove(burst: FireworkBurst): void {
    burst.dispose();
    this.bursts.splice(this.bursts.indexOf(burst), 1);
  }
}

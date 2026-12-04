import type {} from "./AFrameGlobal.ts"; // the AFRAME and THREE globals
import type { Entity } from "./Entity.ts";
import type { RawComponent } from "./RawComponent.ts";

/**
 * An A-Frame component written as a TypeScript class. A-Frame's own way to write a component is an object
 * literal whose `this` is hard to type; Behaviour.register() wraps a class instead:
 *
 *     class Spin extends Behaviour { override tick(time: number, dt: number) { ... } }
 *     Spin.register("spin");   // now <a-box spin> makes a Spin for that box
 */
export abstract class Behaviour {
  constructor(readonly el: Entity) {}

  /** Every frame. `dt` is the time since the last frame, in milliseconds. */
  tick?(time: number, dt: number): void;

  remove?(): void;

  /**
   * Registers this class as an A-Frame component called `name`. `dependencies` names components that
   * must be set up first (e.g. "camera").
   */
  static register(this: new (el: Entity) => Behaviour, name: string, dependencies: string[] = []): void {
    Behaviour.defineComponent(name, this, dependencies);
  }

  /** The object literal A-Frame wants: each component it creates makes one `BehaviourClass` and passes on calls. */
  private static defineComponent(
    name: string,
    BehaviourClass: new (el: Entity) => Behaviour,
    dependencies: string[],
  ): void {
    AFRAME.registerComponent(name, {
      dependencies,
      init(this: RawComponent) {
        this.behaviour = new BehaviourClass(this.el);
      },
      tick(this: RawComponent, time: number, dt: number) {
        this.behaviour?.tick?.(time, dt);
      },
      remove(this: RawComponent) {
        this.behaviour?.remove?.();
      },
    });
  }

  /** This class's instance behind component `name` on an entity, e.g. SnapRotate.on(rigEl, "snap-rotate"). */
  static on<T extends Behaviour>(this: abstract new (el: Entity) => T, el: Entity, name: string): T {
    const behaviour = el.components[name]?.behaviour;
    if (!(behaviour instanceof this)) throw new Error(`<${el.tagName.toLowerCase()}> has no ${name} component`);
    return behaviour;
  }
}

import type { Behaviour } from "./Behaviour.ts";
import type { Entity } from "./Entity.ts";

/** A component as A-Frame passes it around: we only use `el`, and the Behaviour that Behaviour.register() adds. */
export interface RawComponent {
  el: Entity;
  behaviour?: Behaviour;
}

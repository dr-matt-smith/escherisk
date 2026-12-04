import type * as ThreeModule from "three";
import type { RawComponent } from "./RawComponent.ts";
import type { Scene } from "./Scene.ts";

/** An A-Frame entity: an <a-entity>, <a-box>, <a-scene>... element. Only the parts this project uses. */
export interface Entity extends HTMLElement {
  object3D: ThreeModule.Object3D;
  sceneEl: Scene;
  components: Record<string, RawComponent>;
  getObject3D(type: string): ThreeModule.Object3D | undefined;
  setObject3D(type: string, object: ThreeModule.Object3D): void;
  /** A-Frame's setAttribute also takes objects, e.g. setAttribute("material", { color: "red" }). */
  setAttribute(name: string, value: string | number | boolean | object): void;
  setAttribute(name: string, property: string, value: string | number | boolean): void;
  /** True while the entity is in a state, e.g. sceneEl.is("ar-mode"). */
  is(state: string): boolean;
}

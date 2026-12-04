import type { Entity } from "./Entity.ts";

/** Creates A-Frame elements from code. */
export class EntityFactory {
  /** Creates an element such as "a-box" with some attributes, and adds it to `parent`. */
  static create(parent: Element, tag: string, attributes: Record<string, string | number | boolean> = {}): Entity {
    const el = document.createElement(tag) as Entity;
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
    parent.appendChild(el);
    return el;
  }
}

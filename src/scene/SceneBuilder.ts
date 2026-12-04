import type { Entity } from "../aframe/Entity.ts";
import { EntityFactory } from "../aframe/EntityFactory.ts";
import type { Level } from "../model/Level.ts";
import type { Tile } from "../model/Tile.ts";
import { Vec3 } from "../model/Vec3.ts";
import { BuiltLevel } from "./BuiltLevel.ts";

/**
 * Creates the A-Frame entities for a level: blocks, pillars, stairs, turning parts with their wheels, the gem
 * and the character. Everything is an A-Frame primitive (<a-box>, <a-cone>...), so there are no models to
 * load.
 *
 * The tiles of a turning part go inside an entity of their own, placed on the hub, so turning that one
 * entity turns them all. Their positions inside it are measured from the hub.
 */
export class SceneBuilder {
  private static readonly COLOURS = {
    block: "#f2c9b1",
    path: "#fff1e4",
    pillar: "#d99a86",
    stairs: "#f0bfa2",
    goal: "#ffcf56",
    body: "#2f8f9d",
    head: "#fff4e6",
    lantern: "#ffd36e",
    marker: "#ffffff",
    wheel: "#2f8f9d",
    wheelCap: "#a7dbe0",
    // A turning part is tinted blue-green, like its wheel, so it reads as one machine apart from the rest.
    turningBlock: "#b7d6d3",
    turningPath: "#eef8f6",
    turningPillar: "#86b5b3",
  };

  /** The entities go inside `parent`. */
  constructor(private readonly parent: Entity) {}

  /** Creates every entity for the level. */
  build(level: Level): BuiltLevel {
    // Each turning part: an entity on its hub to hold its tiles, and a wheel to turn it by.
    const groups: Entity[] = [];
    const wheels: Entity[] = [];
    // tile id -> the entity of the part that carries it, and where that entity is in the level
    const groupOf = new Map<string, { group: Entity; origin: Vec3 }>();
    level.rotators.forEach((rotator, index) => {
      const hub = level.tile(rotator.hub);
      const group = EntityFactory.create(this.parent, "a-entity", {
        position: SceneBuilder.position(hub.x, 0, hub.z),
      });
      groups.push(group);
      wheels.push(this.addWheel(group, hub, index));
      for (const id of [rotator.hub, ...rotator.arms]) groupOf.set(id, { group, origin: new Vec3(hub.x, 0, hub.z) });
    });

    const tiles = new Map<string, Entity>();
    for (const tile of level.tiles) {
      const { group, origin } = groupOf.get(tile.id) ?? { group: this.parent, origin: Vec3.ZERO };
      // A turning part's arms have no pillars: they would sweep through things as it turns.
      const isArm = level.rotators.some((rotator) => rotator.arms.includes(tile.id));
      const parent = group;
      const turns = group !== this.parent;
      const el = tile.isStairs
        ? this.addStairs(tile, parent, origin, turns)
        : this.addFloor(tile, parent, origin, turns);
      if (!isArm) this.addPillar(tile, parent, origin, turns);
      tiles.set(tile.id, el);
    }
    return new BuiltLevel(
      tiles,
      groups,
      wheels,
      this.addCharacter(level.tile(level.start).walkPoint()),
      this.addGoal(level.tile(level.goal).walkPoint()),
      EntityFactory.create(this.parent, "a-ring", {
        "radius-inner": 0.24,
        "radius-outer": 0.32,
        rotation: "-90 0 0",
        visible: false,
        material: `color: ${SceneBuilder.COLOURS.marker}; shader: flat; opacity: 0.85; transparent: true`,
      }),
    );
  }

  /** Flat shading gives each face of a block one even shade, for the clean, paper-model look. */
  private static material(colour: string): string {
    return `color: ${colour}; flatShading: true; roughness: 1; metalness: 0`;
  }

  private static position(x: number, y: number, z: number): string {
    return `${x} ${y} ${z}`;
  }

  /**
   * A floor tile: a block whose top is the walkable surface. `origin` is where `parent` is in the level.
   * `turns` is true for the tiles of a turning part, which are tinted.
   */
  private addFloor(tile: Tile, parent: Entity, origin: Vec3, turns: boolean): Entity {
    const colours = SceneBuilder.COLOURS;
    const block = EntityFactory.create(parent, "a-box", {
      class: "tile",
      "data-tile": tile.id,
      position: SceneBuilder.position(tile.x - origin.x, tile.h - 0.5, tile.z - origin.z),
      material: SceneBuilder.material(turns ? colours.turningBlock : colours.block),
    });
    // A lighter inlay on top shows where the path is.
    EntityFactory.create(block, "a-box", {
      position: "0 0.51 0",
      width: 0.78,
      depth: 0.78,
      height: 0.02,
      material: SceneBuilder.material(turns ? colours.turningPath : colours.path),
    });
    return block;
  }

  /** Four steps climbing from height h-1 to h, towards the stairs' direction. */
  private addStairs(tile: Tile, parent: Entity, origin: Vec3, turns: boolean): Entity {
    const stairs = EntityFactory.create(parent, "a-entity", {
      class: "tile",
      "data-tile": tile.id,
      position: SceneBuilder.position(tile.x - origin.x, tile.h - 1, tile.z - origin.z),
    });
    const alongX = tile.dir?.alongX ?? true;
    const sign = (tile.dir?.dx ?? 0) + (tile.dir?.dz ?? 0); // 1 or -1
    for (let i = 0; i < 4; i++) {
      const height = (i + 1) * 0.25;
      const offset = sign * (-0.375 + i * 0.25);
      EntityFactory.create(stairs, "a-box", {
        position: alongX ? SceneBuilder.position(offset, height / 2, 0) : SceneBuilder.position(0, height / 2, offset),
        width: alongX ? 0.25 : 1,
        depth: alongX ? 1 : 0.25,
        height,
        material: SceneBuilder.material(turns ? SceneBuilder.COLOURS.turningBlock : SceneBuilder.COLOURS.stairs),
      });
    }
    return stairs;
  }

  /** A pillar from the ground (y = 0) up to the bottom of a raised tile. */
  private addPillar(tile: Tile, parent: Entity, origin: Vec3, turns: boolean): void {
    const top = tile.h - 1;
    if (top <= 0) return;
    EntityFactory.create(parent, "a-box", {
      position: SceneBuilder.position(tile.x - origin.x, top / 2, tile.z - origin.z),
      width: 0.62,
      depth: 0.62,
      height: top,
      material: SceneBuilder.material(turns ? SceneBuilder.COLOURS.turningPillar : SceneBuilder.COLOURS.pillar),
    });
  }

  /**
   * The wheel that turns a part of the level: a big toothed disc on the ground around the foot of the hub's
   * pillar, wide enough to show from every view. It is inside the part's entity, so it turns with it. It
   * gently glows on and off, to show it can be clicked. Clicks on it carry the rotator's number.
   */
  private addWheel(group: Entity, hub: Tile, index: number): Entity {
    const colours = SceneBuilder.COLOURS;
    const wheel = EntityFactory.create(group, "a-cylinder", {
      class: "tile",
      "data-rotator": index,
      position: SceneBuilder.position(0, 0.06, 0),
      radius: 1.1,
      height: 0.12,
      "segments-radial": 32,
      material: `${SceneBuilder.material(colours.wheel)}; emissive: ${colours.wheel}; emissiveIntensity: 0`,
      animation: "property: material.emissiveIntensity; from: 0; to: 0.6; dir: alternate; loop: true; " +
        "dur: 900; easing: easeInOutSine",
    });
    // Teeth round the rim, so the turning shows.
    for (let i = 0; i < 12; i++) {
      const angle = (i * Math.PI) / 6;
      EntityFactory.create(wheel, "a-box", {
        position: SceneBuilder.position(Math.cos(angle) * 1.16, 0, Math.sin(angle) * 1.16),
        rotation: SceneBuilder.position(0, (-angle * 180) / Math.PI, 0),
        width: 0.2,
        height: 0.12,
        depth: 0.2,
        material: SceneBuilder.material(colours.wheel),
      });
    }
    EntityFactory.create(wheel, "a-cylinder", {
      radius: 0.5,
      height: 0.16,
      material: SceneBuilder.material(colours.wheelCap),
    });
    return wheel;
  }

  /** The goal: a slowly spinning gem hovering over the goal tile. */
  private addGoal(at: Vec3): Entity {
    const colour = SceneBuilder.COLOURS.goal;
    return EntityFactory.create(this.parent, "a-entity", {
      position: SceneBuilder.position(at.x, at.y + 0.55, at.z),
      geometry: "primitive: octahedron; radius: 0.22",
      material: `${SceneBuilder.material(colour)}; emissive: ${colour}; emissiveIntensity: 0.35`,
      animation: "property: rotation; to: 0 360 0; loop: true; dur: 5000; easing: linear",
      animation__bob: `property: position; to: ${SceneBuilder.position(at.x, at.y + 0.7, at.z)}; ` +
        "dir: alternate; loop: true; dur: 1400; easing: easeInOutSine",
    });
  }

  /**
   * The character. Its origin is at its feet, so it stands on a tile's walk point. Its first child holds all
   * the visible parts, which the Walker bobs up and down.
   */
  private addCharacter(at: Vec3): Entity {
    const colours = SceneBuilder.COLOURS;
    const character = EntityFactory.create(this.parent, "a-entity", {
      id: "character",
      position: SceneBuilder.position(at.x, at.y, at.z),
    });
    const body = EntityFactory.create(character, "a-entity");
    EntityFactory.create(body, "a-cone", {
      position: "0 0.22 0",
      "radius-bottom": 0.17,
      "radius-top": 0.07,
      height: 0.44,
      material: SceneBuilder.material(colours.body),
    });
    EntityFactory.create(body, "a-sphere", {
      position: "0 0.53 0",
      radius: 0.13,
      material: SceneBuilder.material(colours.head),
    });
    // A small lantern held out in front.
    EntityFactory.create(body, "a-sphere", {
      position: "0.12 0.25 0.16",
      radius: 0.05,
      material: `color: ${colours.lantern}; emissive: ${colours.lantern}; emissiveIntensity: 0.8`,
    });
    return character;
  }
}

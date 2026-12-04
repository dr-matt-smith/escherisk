import { Direction } from "./Direction.ts";
import { IllusionEdge } from "./IllusionEdge.ts";
import type { LevelJson } from "./LevelJson.ts";
import { Rotator } from "./Rotator.ts";
import { Tile } from "./Tile.ts";
import { Vec3 } from "./Vec3.ts";

/**
 * A level as plain data: its tiles, its illusion edges, the parts that turn, and where the character starts
 * and must reach. A Level never changes: turning a part makes a new Level (see turned()).
 */
export class Level {
  private readonly tilesById: Map<string, Tile>;

  constructor(
    readonly name: string,
    readonly tiles: readonly Tile[],
    readonly illusions: readonly IllusionEdge[],
    /** The id of the tile the character starts on. */
    readonly start: string,
    /** The id of the tile with the gem. */
    readonly goal: string,
    /** The camera view (0-3) the level starts in. */
    readonly startView: number,
    /** The parts of the level that turn. */
    readonly rotators: readonly Rotator[] = [],
  ) {
    this.tilesById = new Map(tiles.map((t) => [t.id, t]));
  }

  /**
   * Makes a Level from the contents of a level file (see LevelJson). Throws, saying what is wrong, if the
   * data isn't a level: a missing field, a position that isn't [x, h, z], a start, goal or illusion that
   * names a tile the level doesn't have, or a turning part that is badly placed.
   */
  static fromJson(data: LevelJson): Level {
    const position = (value: unknown, what: string): number[] => {
      const ok = Array.isArray(value) && value.length === 3 && value.every((n) => Number.isInteger(n));
      if (!ok) throw new Error(`${what} should be a position [x, h, z] of whole numbers`);
      return value as number[];
    };
    const id = (value: unknown, what: string): string => position(value, what).join(",");

    if (typeof data?.name !== "string") throw new Error(`"name" should be the level's name`);
    if (!Array.isArray(data.tiles)) throw new Error(`"tiles" should be a list of tiles`);
    if (!Array.isArray(data.illusions)) throw new Error(`"illusions" should be a list (it can be empty)`);
    if (!Number.isInteger(data.startView)) throw new Error(`"startView" should be a camera view, 0-3`);
    if (data.rotators !== undefined && !Array.isArray(data.rotators)) {
      throw new Error(`"rotators" should be a list (or left out)`);
    }

    const tiles = data.tiles.map((tile, i) => {
      const [x, h, z] = position(tile?.at, `tiles[${i}].at`);
      return tile.stairs === undefined ? Tile.floor(x, h, z) : Tile.stairs(x, h, z, Direction.fromName(tile.stairs));
    });
    const illusions = data.illusions.map((edge, i) => {
      if (!Number.isInteger(edge?.view)) throw new Error(`illusions[${i}].view should be a camera view, 0-3`);
      return new IllusionEdge(id(edge.a, `illusions[${i}].a`), id(edge.b, `illusions[${i}].b`), edge.view);
    });
    const rotators = (data.rotators ?? []).map((rotator, i) => {
      if (!Array.isArray(rotator?.arms)) throw new Error(`rotators[${i}].arms should be a list of positions`);
      const arms = rotator.arms.map((arm, j) => id(arm, `rotators[${i}].arms[${j}]`));
      return new Rotator(id(rotator.hub, `rotators[${i}].hub`), arms);
    });
    const level = new Level(
      data.name,
      tiles,
      illusions,
      id(data.start, `"start"`),
      id(data.goal, `"goal"`),
      data.startView,
      rotators,
    );

    for (const [what, tileId] of [["start", level.start], ["goal", level.goal]]) {
      if (!level.findTile(tileId)) throw new Error(`"${what}" is ${tileId}, but there is no tile there`);
    }
    rotators.forEach((rotator, i) => level.checkRotator(i));
    // An end of an illusion can be where a turning part's arm only gets to after a turn or more.
    const everyPlace = level.everyTilePlace();
    for (const edge of illusions) {
      for (const tileId of [edge.a, edge.b]) {
        if (!everyPlace.has(tileId)) {
          throw new Error(`an illusion names tile ${tileId}, but there is no tile there, even after turning`);
        }
      }
    }
    return level;
  }

  /**
   * The illusion edges that work now: both their tiles are in place. An illusion that ends where a turning
   * part's arm only reaches after a turn appears when the arm gets there, and goes again when it leaves.
   */
  get activeIllusions(): readonly IllusionEdge[] {
    return this.illusions.filter((edge) => this.findTile(edge.a) && this.findTile(edge.b));
  }

  /** The id of every place a tile is now, or can be after turning any one turning part. */
  everyTilePlace(): Set<string> {
    const places = new Set(this.tiles.map((t) => t.id));
    this.rotators.forEach((_rotator, index) => {
      let level: Level = this;
      for (let turn = 1; turn < 4; turn++) {
        level = level.turned(index);
        for (const arm of level.rotators[index].arms) places.add(arm);
      }
    });
    return places;
  }

  /**
   * Throws if rotator `index` is badly placed: its hub or an arm isn't a tile, the hub is stairs, it would
   * carry the start or the goal, an arm would land on another tile as it turns, or it could hit another
   * turning part (whichever way each is turned). It may carry an end of an illusion: the illusion then works
   * only while the arm is in the place the illusion names.
   */
  private checkRotator(index: number): void {
    const rotator = this.rotators[index];
    const what = `rotators[${index}]`;
    const hub = this.findTile(rotator.hub);
    if (!hub || hub.isStairs) throw new Error(`${what}.hub is ${rotator.hub}, but there is no floor tile there`);
    for (const arm of rotator.arms) {
      if (!this.findTile(arm)) throw new Error(`${what} has an arm at ${arm}, but there is no tile there`);
    }
    for (const fixedId of [this.start, this.goal]) {
      if (rotator.arms.includes(fixedId)) {
        throw new Error(`${what} would carry ${fixedId} away, but the start and the goal must stay put`);
      }
    }
    let level: Level = this;
    for (let turn = 1; turn < 4; turn++) {
      level = level.turned(index);
      for (const arm of level.rotators[index].arms) {
        const clash = this.findTile(arm);
        if (clash && !rotator.carries(arm)) {
          throw new Error(`${what} would hit the tile at ${arm} after ${turn} quarter turn(s)`);
        }
      }
    }
    const mine = this.sweptBy(index);
    this.rotators.forEach((_other, otherIndex) => {
      if (otherIndex === index) return;
      const clash = [...this.sweptBy(otherIndex)].find((place) => mine.has(place));
      if (clash) throw new Error(`${what} and rotators[${otherIndex}] could both be at ${clash} as they turn`);
    });
  }

  /** Every place rotator `index` has a tile, whichever way round it is turned: its hub, and its arms. */
  private sweptBy(index: number): Set<string> {
    const places = new Set([this.rotators[index].hub]);
    let level: Level = this;
    for (let turn = 0; turn < 4; turn++) {
      for (const arm of level.rotators[index].arms) places.add(arm);
      level = level.turned(index);
    }
    return places;
  }

  /**
   * This level after rotator `index` makes a quarter turn: its arm tiles swing round its hub, the same way
   * three.js turns things for a rotation of +90 degrees about y. Everything else stays put.
   */
  turned(index: number): Level {
    const rotator = this.rotators[index];
    const hub = this.tile(rotator.hub);
    const newArms = rotator.arms.map((arm) => this.tile(arm).turnedAbout(hub.x, hub.z));
    const tiles = this.tiles.filter((tile) => !rotator.arms.includes(tile.id)).concat(newArms);
    const rotators = this.rotators.map((r, i) => i === index ? r.turned(newArms) : r);
    return new Level(this.name, tiles, this.illusions, this.start, this.goal, this.startView, rotators);
  }

  /** The tile with this id, or undefined if there isn't one. */
  findTile(id: string): Tile | undefined {
    return this.tilesById.get(id);
  }

  /** The tile with this id. Throws if there isn't one. */
  tile(id: string): Tile {
    const tile = this.tilesById.get(id);
    if (!tile) throw new Error(`${this.name} has no tile ${id}`);
    return tile;
  }

  /** The tile at a grid position, if there is one there. */
  tileAt(x: number, h: number, z: number): Tile | undefined {
    return this.tilesById.get(`${x},${h},${z}`);
  }

  /** The middle of the level's bounding box, so it can be centred under the camera. */
  centre(): Vec3 {
    const xs = this.tiles.map((t) => t.x);
    const zs = this.tiles.map((t) => t.z);
    const hs = this.tiles.map((t) => t.h);
    return new Vec3(
      (Math.min(...xs) + Math.max(...xs)) / 2,
      Math.max(...hs) / 2,
      (Math.min(...zs) + Math.max(...zs)) / 2,
    );
  }
}

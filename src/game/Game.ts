import { Behaviour } from "../aframe/Behaviour.ts";
import { FireworkSound } from "../audio/FireworkSound.ts";
import type { Entity } from "../aframe/Entity.ts";
import type { Scene } from "../aframe/Scene.ts";
import { OrthoCamera } from "../components/OrthoCamera.ts";
import { SnapRotate } from "../components/SnapRotate.ts";
import { Walker } from "../components/Walker.ts";
import { Level } from "../model/Level.ts";
import type { LevelJson } from "../model/LevelJson.ts";
import type { Move } from "../model/Move.ts";
import { NavGraph } from "../model/NavGraph.ts";
import type { Vec3 } from "../model/Vec3.ts";
import { ViewFraming } from "../model/ViewFraming.ts";
import type { BuiltLevel } from "../scene/BuiltLevel.ts";
import { Fireworks } from "../scene/Fireworks.ts";
import { GraphView } from "../scene/GraphView.ts";
import { SceneBuilder } from "../scene/SceneBuilder.ts";
import { Hud } from "../ui/Hud.ts";
import { ScreenInput } from "./ScreenInput.ts";
import { XrSupport } from "./XrSupport.ts";

/**
 * The game: the "game" component on <a-scene>. A-Frame creates it once the scene has loaded; then main.ts
 * calls start() with the level files to play. It loads levels, turns clicks into walks, and keeps the info
 * panel up to date.
 *
 * Two ways to play:
 *   - on screen: an orthographic, isometric view you turn in 90 degree steps (drag, Q / E, or the buttons)
 *   - in VR or AR: the level is a small diorama in front of you, and you walk round it to change the view
 */
export class Game extends Behaviour {
  private readonly scene = this.el as Scene;
  private readonly levelEl = document.querySelector("#level") as Entity;
  private readonly rig = SnapRotate.on(document.querySelector("#rig") as Entity, "snap-rotate");
  private readonly camera = OrthoCamera.on(document.querySelector("#camera") as Entity, "ortho-camera");
  private readonly hud = new Hud();
  private readonly fireworkSound = new FireworkSound();
  private readonly xr: XrSupport;

  /** Every level, in the order they are played. Empty until start() is called. */
  private levels: readonly Level[] = [];

  // The level being played, and everything made from it. loadLevel() sets them all.
  private levelIndex = 0;
  private level!: Level;
  private graph!: NavGraph;
  private built!: BuiltLevel;
  private walker!: Walker;
  private centre!: Vec3;

  /** The tile the character last stood in the middle of. */
  private currentTile = "";
  private won = false;
  /** True while a part of the level is turning. */
  private turning = false;
  /** The drawing of the path graph, and whether the player has asked to see it. */
  private graphView: GraphView | null = null;
  private showGraph = false;
  /** The celebration when the gem is reached, while it is going off. */
  private fireworks: Fireworks | null = null;
  private message = "";
  private messageUntil = 0;

  constructor(el: Entity) {
    super(el);
    this.xr = new XrSupport(this.scene, document.querySelector("#world") as Entity, this.hud, () => {
      this.positionLevel();
    });
    new ScreenInput(this.scene.canvas, this.rig, () => !this.xr.active, (x, y) => this.clickAt(x, y));
    this.hud.onButton("turn-left", () => this.rig.turn(-1));
    this.hud.onButton("turn-right", () => this.rig.turn(1));
    this.hud.onButton("reset", () => this.loadLevel(this.levelIndex));
    this.hud.onButton("next-level", () => this.loadLevel((this.levelIndex + 1) % this.levels.length));
    this.hud.onGraphToggle((on) => this.showGraph = on);
    addEventListener("keydown", (event) => {
      if (event.key === "g" && !this.xr.active) this.toggleGraph();
    });
  }

  /**
   * Starts the game with these levels: the contents of the level files (see LevelJson), in the order they
   * are played. If one isn't a valid level, the info panel says which and why, and the game doesn't start.
   */
  start(levelData: readonly LevelJson[]): void {
    try {
      this.levels = levelData.map((data, i) => {
        try {
          return Level.fromJson(data);
        } catch (error) {
          throw new Error(`Level ${i + 1} isn't a valid level: ${error instanceof Error ? error.message : error}`);
        }
      });
    } catch (error) {
      this.hud.showStatus(error instanceof Error ? error.message : String(error), true);
      return;
    }
    if (this.levels.length === 0) {
      this.hud.showStatus("There are no levels to play.", true);
      return;
    }
    this.hud.showLevelList(this.levels.map((level) => level.name), (index) => this.loadLevel(index));
    this.loadLevel(0);
    this.rig.setView(this.level.startView);
  }

  /** Shows or hides the path graph (the G key; the Show graph checkbox sets showGraph itself). */
  private toggleGraph(): void {
    this.showGraph = !this.showGraph;
    this.hud.showGraphOn(this.showGraph);
  }

  /** Removes the current level's entities (if any), and builds level `index` in their place. */
  private loadLevel(index: number): void {
    if (!this.started) return;
    this.levelIndex = index;
    this.level = this.levels[index];
    this.graph = new NavGraph(this.level);
    this.centre = this.level.centre();

    this.fireworks?.dispose();
    this.fireworks = null;
    this.graphView?.dispose();
    this.levelEl.replaceChildren();
    this.graphView = new GraphView(this.levelEl.object3D);
    this.built = new SceneBuilder(this.levelEl).build(this.level);
    this.positionLevel();
    const framing = new ViewFraming(this.level);
    this.camera.frame(framing.halfWidth, framing.halfHeight);

    this.walker = new Walker(this.built.character);
    this.walker.onTile = (id) => this.arrive(id);
    this.walker.canJump = (move) => this.canJump(move);

    // In VR and AR, A-Frame's cursor and laser-controls components do the raycasting, and send a "click"
    // event to whichever tile was selected. (Clicks bubble up from a tile's inlay or step to the tile.)
    for (const tileEl of this.built.tiles.values()) {
      tileEl.addEventListener("click", () => {
        if (this.xr.acceptsTileClicks && tileEl.dataset.tile) this.goTo(tileEl.dataset.tile);
      });
    }
    this.built.wheels.forEach((wheel, index) => {
      wheel.addEventListener("click", () => {
        if (this.xr.acceptsTileClicks) this.turnRotator(index);
      });
    });

    this.currentTile = this.level.start;
    this.won = false;
    this.turning = false;
    this.message = "";
    this.hud.showNextLevel(null);
    this.hud.showGameComplete(false);
    this.rig.turnTo(this.level.startView);
    this.hud.markLevel(index);
    this.hud.showTip(
      this.level.rotators.length > 0 ? "Click a blue cog to turn its bridge." : null,
    );
  }

  /**
   * Centres the level under the camera on screen. In VR and AR its base sits on #world's origin instead,
   * so the diorama stands on the surface it is placed on.
   */
  private positionLevel(): void {
    if (!this.started) return;
    this.levelEl.object3D.position.set(-this.centre.x, this.xr.active ? 0 : -this.centre.y, -this.centre.z);
  }

  /** Plans a path to a tile from where the character is (or is about to be), and sets off. */
  private goTo(tileId: string): void {
    if (this.turning) {
      this.say("Wait for the bridge to stop turning.");
      return;
    }
    const from = this.walker.nextTile ?? this.currentTile;
    const path = this.graph.findPath(from, tileId, this.currentView());
    if (!path) {
      this.say("No way there from this view.");
      return;
    }
    this.walker.walk(this.graph.movesAlong(path));
    this.built.showMarkerAt(this.level.tile(tileId).walkPoint());
  }

  /**
   * Turns part `index` of the level a quarter turn, if it can: not while the character is walking, and not
   * with the character on one of its arms (standing on the hub, in the middle, is fine). When the turn is
   * over, the level is the turned level, and paths are found on it.
   */
  private turnRotator(index: number): void {
    const rotator = this.level.rotators[index];
    if (this.turning) {
      this.say("Wait for the bridge to stop turning.");
      return;
    }
    if (this.walker.walking) {
      this.say("Wait until you have stopped walking.");
      return;
    }
    if (rotator.arms.includes(this.currentTile)) {
      this.say("The bridge can't turn with you on its end.");
      return;
    }
    this.turning = true;
    this.built.turnRotator(index, () => {
      this.level = this.level.turned(index);
      this.graph = new NavGraph(this.level);
      this.built.renameTiles(rotator.arms, this.level.rotators[index].arms);
      this.turning = false;
    });
  }

  private arrive(tileId: string): void {
    this.currentTile = tileId;
    if (!this.walker.walking) this.built.showMarkerAt(null);
    if (tileId === this.level.goal && !this.won) {
      this.won = true;
      this.built.celebrateGoal();
      this.fireworks = new Fireworks(this.levelEl.object3D, this.level.tile(tileId).walkPoint(), this.fireworkSound);
      // After the last level there is no next one: just the "Game Complete" message.
      if (this.isLastLevel()) this.hud.showGameComplete(true);
      else this.hud.showNextLevel("Next level");
    }
  }

  /** An illusion jump only works if the view still lines the two tiles up. */
  private canJump(move: Move): boolean {
    if (this.currentView() === move.view) return true;
    this.built.showMarkerAt(null);
    this.say("The view changed, and the path broke.");
    return false;
  }

  /** The view (0-3) the level is seen from now, or null if it isn't lined up with any of them. */
  private currentView(): number | null {
    return this.xr.active ? this.xr.viewFrom(this.levelEl, this.centre) : this.rig.view;
  }

  /** On screen: casts a ray from the camera through the pointer, and walks to the first tile it hits. */
  private clickAt(clientX: number, clientY: number): void {
    if (!this.started) return;
    const rect = this.scene.canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(pointer, this.scene.camera);
    const targets = [...this.built.tiles.values(), ...this.built.wheels].map((el) => el.object3D);
    const hit = raycaster.intersectObjects(targets, true)[0];

    // Walk up from the mesh that was hit to the entity of the tile (or wheel) it belongs to.
    for (let object: THREE.Object3D | null = hit?.object ?? null; object; object = object.parent) {
      const data = (object as THREE.Object3D & { el?: Entity }).el?.dataset;
      if (data?.tile) {
        this.goTo(data.tile);
        return;
      }
      if (data?.rotator) {
        this.turnRotator(Number(data.rotator));
        return;
      }
    }
  }

  /** Shows a message for a while, in place of the usual status. */
  private say(message: string, ms = 2500): void {
    this.message = message;
    this.messageUntil = performance.now() + ms;
  }

  override tick(time: number, dt: number): void {
    if (!this.started) return;
    this.walker.tick(time, dt);
    this.fireworks?.tick(dt);
    if (this.fireworks?.finished) this.fireworks = null;

    const view = this.currentView();
    const illusionOpen = this.level.activeIllusions.some((edge) => edge.view === view);
    // While a part turns, the graph would show its links where they were, so it is hidden until it stops.
    if (this.showGraph && !this.turning) this.graphView?.show(this.level, this.graph, view);
    else this.graphView?.hide();
    this.hud.showStatus(this.statusText(illusionOpen), illusionOpen || this.won);
  }

  /** False until start() has been given the levels (and stays false if one isn't valid). */
  private get started(): boolean {
    return this.levels.length > 0;
  }

  private isLastLevel(): boolean {
    return this.levelIndex === this.levels.length - 1;
  }

  /** The status line for now: one sentence per line (see Hud.showStatus). */
  private statusText(illusionOpen: boolean): string {
    if (performance.now() < this.messageUntil) return this.message;
    if (this.won) {
      return this.isLastLevel() ? "Game complete!\nYou finished every level." : "You reached the gem!";
    }
    if (this.xr.waitingToPlace) return "Point at a table or the floor.\nTap to place the level.";
    if (illusionOpen) return "The paths line up from here.\nA new way is open.";
    const first = this.xr.active ? "Select a tile to walk there." : "Click a tile to walk there.";
    return `${first}\n${this.goalHint()}`;
  }

  /** What to try, for this level: turn the view, turn its bridges, or both. */
  private goalHint(): string {
    const bridges = this.level.rotators.length > 1 ? "bridges" : "bridge";
    const view = this.xr.active ? "Walk round the level" : "Turn the view";
    if (this.level.rotators.length === 0) return `${view} to find a way to the gem.`;
    if (this.level.illusions.length === 0) return `Turn the ${bridges} to find a way to the gem.`;
    // Kept short enough for one line of the info panel.
    return this.xr.active ? `Turn the ${bridges} and walk round.` : `Turn the ${bridges} and the view.`;
  }

}

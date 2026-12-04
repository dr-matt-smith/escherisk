// Walker - walks the character through a list of moves, one at a time. The game creates it and calls its
// tick() each frame, because the character is created by code rather than written in the HTML.

import { Behaviour } from "../aframe/Behaviour.ts";
import type { Move } from "../model/Move.ts";

export class Walker extends Behaviour {
  /** Walking speed, in tiles per second. */
  private static readonly SPEED = 2.2;

  private moves: Move[] = [];
  private bobTime = 0;

  /** Called each time the character reaches the middle of a tile. */
  onTile: (tileId: string) => void = () => {};
  /** Called just before an illusion jump. Return false to stop there (the illusion has broken). */
  canJump: (move: Move) => boolean = () => true;

  get walking(): boolean {
    return this.moves.length > 0;
  }

  /**
   * The tile the character will stand on when the move it is making now ends (where to plan a new path
   * from), or undefined if it is standing still.
   */
  get nextTile(): string | undefined {
    return this.moves.find((m) => m.tile !== null)?.tile ?? undefined;
  }

  /**
   * Sets a new route. If the character is part-way through a step, it finishes that step first, so it never
   * turns round in the middle of a stair or a seam.
   */
  walk(moves: Move[]): void {
    const finishStep = this.moves.findIndex((m) => m.tile !== null);
    this.moves = [...this.moves.slice(0, finishStep + 1), ...moves];
  }

  stop(): void {
    this.moves = [];
  }

  override tick(_time: number, dt: number): void {
    const body = this.el.object3D;
    const move = this.moves[0];
    if (!move) {
      body.children[0]?.position.setY(0);
      return;
    }

    if (move.jump) {
      if (!this.canJump(move)) {
        this.stop();
        return;
      }
      body.position.copy(move.to);
      this.moves.shift();
      return;
    }

    const target = new THREE.Vector3(move.to.x, move.to.y, move.to.z);
    const toTarget = target.clone().sub(body.position);
    const step = Walker.SPEED * dt / 1000;
    if (Math.abs(toTarget.x) + Math.abs(toTarget.z) > 0.001) {
      body.rotation.y = Math.atan2(toTarget.x, toTarget.z); // face the way it is walking
    }
    if (toTarget.length() <= step) {
      body.position.copy(target);
      this.moves.shift();
      if (move.tile) this.onTile(move.tile);
    } else {
      body.position.addScaledVector(toTarget.normalize(), step);
    }

    // A little bob while walking: the first child is the character's visible body.
    this.bobTime += dt;
    body.children[0]?.position.setY(Math.abs(Math.sin(this.bobTime / 90)) * 0.06);
  }
}

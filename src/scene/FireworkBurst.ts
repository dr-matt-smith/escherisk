import type * as ThreeModule from "three";
import type { Vec3 } from "../model/Vec3.ts";

/**
 * One firework burst: a ball of small sparks that fly out from a point, slow down, fall, shrink and fade.
 * The sparks are one InstancedMesh (one draw call for all of them), so a burst is cheap even on a phone.
 * Sizes and speeds are in level units, where a tile is 1 wide, so a burst looks the same on screen and as a
 * diorama in VR or AR.
 */
export class FireworkBurst {
  private static readonly SPARKS = 60;
  private static readonly SPARK_SIZE = 0.045;
  /** How long a burst lasts, in seconds. */
  private static readonly LIFETIME = 1.5;
  private static readonly SPEED = 3.2;
  private static readonly GRAVITY = 2.2;
  /** How much of its speed a spark keeps each second: a little air resistance. */
  private static readonly DRAG = 0.25;

  private readonly mesh: ThreeModule.InstancedMesh;
  private readonly material: ThreeModule.MeshBasicMaterial;
  private readonly positions: ThreeModule.Vector3[] = [];
  private readonly velocities: ThreeModule.Vector3[] = [];
  private readonly matrix = new THREE.Matrix4();
  private age = 0;

  /** Starts a burst at `centre` (in the parent's coordinates), in one colour. */
  constructor(private readonly parent: ThreeModule.Object3D, centre: Vec3, colour: string) {
    const geometry = new THREE.OctahedronGeometry(FireworkBurst.SPARK_SIZE);
    this.material = new THREE.MeshBasicMaterial({ color: colour, transparent: true });
    this.mesh = new THREE.InstancedMesh(geometry, this.material, FireworkBurst.SPARKS);
    this.mesh.frustumCulled = false; // the sparks move away from where the mesh's bounds were worked out

    const white = new THREE.Color("#ffffff");
    const base = new THREE.Color(colour);
    for (let i = 0; i < FireworkBurst.SPARKS; i++) {
      this.positions.push(new THREE.Vector3(centre.x, centre.y, centre.z));
      // A random direction on a sphere, at a slightly random speed, so the burst is round but not too neat.
      const direction = new THREE.Vector3().randomDirection();
      this.velocities.push(direction.multiplyScalar(FireworkBurst.SPEED * (0.6 + Math.random() * 0.4)));
      // Most sparks are the burst's colour; a few are paler, to make it glitter.
      this.mesh.setColorAt(i, Math.random() < 0.25 ? base.clone().lerp(white, 0.6) : base);
    }
    this.update(0);
    parent.add(this.mesh);
  }

  /** True once the burst has faded away. */
  get finished(): boolean {
    return this.age >= FireworkBurst.LIFETIME;
  }

  /** Moves the sparks on by `seconds`. */
  update(seconds: number): void {
    this.age += seconds;
    const life = Math.min(1, this.age / FireworkBurst.LIFETIME); // 0 at the bang, 1 when it has gone
    const keep = Math.pow(FireworkBurst.DRAG, seconds);
    // Full size and fully visible at first, then shrinking and fading over the second half of the burst.
    const scale = 1 - Math.max(0, life - 0.5) * 2 * 0.8;
    this.material.opacity = 1 - Math.max(0, life - 0.4) / 0.6;

    for (let i = 0; i < FireworkBurst.SPARKS; i++) {
      const velocity = this.velocities[i];
      velocity.multiplyScalar(keep);
      velocity.y -= FireworkBurst.GRAVITY * seconds;
      this.positions[i].addScaledVector(velocity, seconds);
      this.matrix.makeScale(scale, scale, scale).setPosition(this.positions[i]);
      this.mesh.setMatrixAt(i, this.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Takes the burst out of the scene, and frees its memory on the graphics card. */
  dispose(): void {
    this.parent.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.dispose();
  }
}

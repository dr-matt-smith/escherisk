import type * as ThreeModule from "three";
import type { Level } from "../model/Level.ts";
import type { NavGraph } from "../model/NavGraph.ts";
import type { Vec3 } from "../model/Vec3.ts";

/**
 * Draws the graph the character finds paths on, over the level: a dot on every tile, and a rod for every
 * link between two tiles. Ordinary links are blue-green. Illusion links are orange while open (seen from
 * their view), and faint grey while closed. From its view, an open illusion link looks just as short as an
 * ordinary one, though in 3D it spans the gap between the two tiles: the illusion, made visible.
 *
 * It is drawn on top of everything (no depth test), so no block hides it.
 */
export class GraphView {
  private static readonly COLOURS = { link: "#2f8f9d", open: "#e0913a", closed: "#b9a59b", node: "#2f8f9d" };
  /** How far above a tile's walk point the graph floats, so it doesn't sink into the tile top. */
  private static readonly LIFT = 0.06;
  private static readonly ROD_RADIUS = 0.025;
  private static readonly NODE_RADIUS = 0.07;

  private readonly group = new THREE.Group();
  /** What the drawing shows now, so it is only redrawn when that changes. */
  private shownGraph: NavGraph | null = null;
  private shownView: number | null | undefined = undefined;

  constructor(private readonly parent: ThreeModule.Object3D) {
    this.group.renderOrder = 10;
    parent.add(this.group);
  }

  /** Draws `graph` (made from `level`), with the illusion links open from `view` coloured. */
  show(level: Level, graph: NavGraph, view: number | null): void {
    this.group.visible = true;
    if (graph === this.shownGraph && view === this.shownView) return;
    this.shownGraph = graph;
    this.shownView = view;
    this.clear();

    const lifted = (p: Vec3) => new THREE.Vector3(p.x, p.y + GraphView.LIFT, p.z);
    for (const tile of level.tiles) {
      this.addNode(lifted(tile.walkPoint()));
      for (const link of graph.linksFrom(tile.id)) {
        if (link.to < tile.id) continue; // each link is listed from both ends: draw it once
        const colour = !link.illusion
          ? GraphView.COLOURS.link
          : link.isOpenFrom(view)
          ? GraphView.COLOURS.open
          : GraphView.COLOURS.closed;
        this.addRod(lifted(tile.walkPoint()), lifted(level.tile(link.to).walkPoint()), colour, !!link.illusion);
      }
    }
  }

  /** Hides the drawing (it is redrawn by the next show()). */
  hide(): void {
    this.group.visible = false;
  }

  /** Takes the drawing out of the scene, and frees its memory on the graphics card. */
  dispose(): void {
    this.clear();
    this.parent.remove(this.group);
  }

  private addNode(at: ThreeModule.Vector3): void {
    const geometry = new THREE.SphereGeometry(GraphView.NODE_RADIUS, 12, 8);
    const mesh = new THREE.Mesh(geometry, this.material(GraphView.COLOURS.node));
    mesh.position.copy(at);
    this.add(mesh);
  }

  /** A thin cylinder from `a` to `b`. Illusion links are a little thicker, to stand out. */
  private addRod(a: ThreeModule.Vector3, b: ThreeModule.Vector3, colour: string, illusion: boolean): void {
    const radius = GraphView.ROD_RADIUS * (illusion ? 1.4 : 1);
    const length = a.distanceTo(b);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 8), this.material(colour));
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    // A cylinder stands along y: turn it to point from a to b.
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    this.add(mesh);
  }

  private material(colour: string): ThreeModule.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({ color: colour, depthTest: false, transparent: true, opacity: 0.9 });
  }

  private add(mesh: ThreeModule.Mesh): void {
    mesh.renderOrder = 10; // after the level, so it is drawn over it
    this.group.add(mesh);
  }

  private clear(): void {
    for (const child of [...this.group.children]) {
      const mesh = child as ThreeModule.Mesh;
      mesh.geometry.dispose();
      (mesh.material as ThreeModule.Material).dispose();
      this.group.remove(mesh);
    }
  }
}

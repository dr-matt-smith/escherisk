"use strict";
(() => {
  // src/aframe/Behaviour.ts
  var Behaviour = class _Behaviour {
    constructor(el) {
      this.el = el;
    }
    el;
    /**
     * Registers this class as an A-Frame component called `name`. `dependencies` names components that
     * must be set up first (e.g. "camera").
     */
    static register(name, dependencies = []) {
      _Behaviour.defineComponent(name, this, dependencies);
    }
    /** The object literal A-Frame wants: each component it creates makes one `BehaviourClass` and passes on calls. */
    static defineComponent(name, BehaviourClass, dependencies) {
      AFRAME.registerComponent(name, {
        dependencies,
        init() {
          this.behaviour = new BehaviourClass(this.el);
        },
        tick(time, dt) {
          this.behaviour?.tick?.(time, dt);
        },
        remove() {
          this.behaviour?.remove?.();
        }
      });
    }
    /** This class's instance behind component `name` on an entity, e.g. SnapRotate.on(rigEl, "snap-rotate"). */
    static on(el, name) {
      const behaviour = el.components[name]?.behaviour;
      if (!(behaviour instanceof this)) throw new Error(`<${el.tagName.toLowerCase()}> has no ${name} component`);
      return behaviour;
    }
  };

  // src/components/OrthoCamera.ts
  var OrthoCamera = class _OrthoCamera extends Behaviour {
    /** How far the camera sits from the middle of the level. Far enough to be outside it from every view. */
    static DISTANCE = 30;
    /** Extra room around the level, as a fraction of its size: space for the panels at the top of the page. */
    static MARGIN = 1.2;
    ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, _OrthoCamera.DISTANCE * 4);
    perspective;
    /** What must fit on screen, in world units either side of the middle. frame() sets them. */
    halfWidth = 5;
    halfHeight = 5;
    constructor(el) {
      super(el);
      this.perspective = el.getObject3D("camera");
      el.object3D.position.set(_OrthoCamera.DISTANCE, _OrthoCamera.DISTANCE, _OrthoCamera.DISTANCE);
      el.object3D.rotation.set(-Math.atan(1 / Math.SQRT2), Math.PI / 4, 0, "YXZ");
      this.useCamera(this.ortho);
      addEventListener("resize", this.fitToScreen);
      this.fitToScreen();
      const scene = el.sceneEl;
      scene.addEventListener("enter-vr", this.onEnterXR);
      scene.addEventListener("exit-vr", this.onExitXR);
    }
    useCamera(camera) {
      this.el.setObject3D("camera", camera);
      this.el.sceneEl.camera = camera;
    }
    /**
     * Zooms so that this much of the world fits on screen: `halfWidth` either side of the middle, across the
     * screen, and `halfHeight` above and below it (in world units; see ViewFraming).
     */
    frame(halfWidth, halfHeight) {
      this.halfWidth = halfWidth;
      this.halfHeight = halfHeight;
      this.fitToScreen();
    }
    /** Fits what frame() asked for, whatever shape the window is. */
    fitToScreen = () => {
      const width = this.el.sceneEl.canvas?.clientWidth || innerWidth;
      const height = this.el.sceneEl.canvas?.clientHeight || innerHeight;
      const aspect = width / height;
      const halfHeight = Math.max(this.halfHeight, this.halfWidth / aspect) * _OrthoCamera.MARGIN;
      this.ortho.top = halfHeight;
      this.ortho.bottom = -halfHeight;
      this.ortho.left = -halfHeight * aspect;
      this.ortho.right = halfHeight * aspect;
      this.ortho.updateProjectionMatrix();
    };
    // In a headset the camera is wherever the headset is, measured from the scene's origin - so this entity
    // goes back to the origin, with no rotation, and the perspective camera comes back.
    onEnterXR = () => {
      this.el.object3D.position.set(0, 0, 0);
      this.el.object3D.rotation.set(0, 0, 0);
      this.useCamera(this.perspective);
    };
    onExitXR = () => {
      this.el.object3D.position.set(_OrthoCamera.DISTANCE, _OrthoCamera.DISTANCE, _OrthoCamera.DISTANCE);
      this.el.object3D.rotation.set(-Math.atan(1 / Math.SQRT2), Math.PI / 4, 0, "YXZ");
      this.useCamera(this.ortho);
      this.fitToScreen();
    };
    remove() {
      removeEventListener("resize", this.fitToScreen);
    }
  };

  // src/model/Vec3.ts
  var Vec3 = class _Vec3 {
    constructor(x, y, z) {
      this.x = x;
      this.y = y;
      this.z = z;
    }
    x;
    y;
    z;
    static ZERO = new _Vec3(0, 0, 0);
    add(other) {
      return new _Vec3(this.x + other.x, this.y + other.y, this.z + other.z);
    }
    scale(k) {
      return new _Vec3(this.x * k, this.y * k, this.z * k);
    }
  };

  // src/model/View.ts
  var View = class _View {
    static COUNT = 4;
    /** Wraps any whole number of 90 degree turns into 0-3: -1 becomes 3, 4 becomes 0. */
    static wrap(view) {
      return (view % _View.COUNT + _View.COUNT) % _View.COUNT;
    }
    /**
     * The direction from the level towards the camera, for a view. Under an orthographic camera, two points
     * that differ by any multiple of this vector land on the same spot on screen - which is the whole trick
     * behind illusion edges.
     */
    static direction(view) {
      return _View.turn(new Vec3(1, 1, 1), view);
    }
    /** The direction that is "right" on screen, for a view (a unit vector, level with the ground). */
    static screenRight(view) {
      return _View.turn(new Vec3(1, 0, -1).scale(1 / Math.SQRT2), view);
    }
    /** The direction that is "up" on screen, for a view (a unit vector, tilted back from straight up). */
    static screenUp(view) {
      return _View.turn(new Vec3(-1, 2, -1).scale(1 / Math.sqrt(6)), view);
    }
    /** Turns a vector about the vertical axis by `view` quarter turns, the way three.js turns rotation.y. */
    static turn(v, view) {
      const angle = _View.wrap(view) * Math.PI / 2;
      const cos = Math.round(Math.cos(angle));
      const sin = Math.round(Math.sin(angle));
      return new Vec3(v.x * cos + v.z * sin, v.y, -v.x * sin + v.z * cos);
    }
  };

  // src/components/SnapRotate.ts
  var SnapRotate = class _SnapRotate extends Behaviour {
    /** Degrees of turn for each pixel dragged. */
    static DRAG_SPEED = 0.35;
    /** How quickly the rig eases towards its target: the time, in ms, to cover about two thirds of the way. */
    static EASE_MS = 120;
    /** The angle the rig is at right now, in degrees. */
    angle = 0;
    /** The view the rig is heading for. Not wrapped to 0-3, so turning past 3 to 4 goes the short way round. */
    target = 0;
    dragging = false;
    dragStartAngle = 0;
    /** Jumps straight to a view, with no easing. */
    setView(view) {
      this.target = view;
      this.angle = view * 90;
    }
    /** Turns the view by a number of 90 degree steps: -1 is one step left, 1 one step right. */
    turn(steps) {
      this.target += steps;
    }
    /** Eases to a view (0-3), whichever way round is shorter. */
    turnTo(view) {
      const current = View.wrap(this.target);
      let steps = view - current;
      if (steps > 2) steps -= 4;
      if (steps < -2) steps += 4;
      this.target += steps;
    }
    startDrag() {
      this.dragging = true;
      this.dragStartAngle = this.angle;
    }
    /** `dx` is how far the pointer has moved across since the drag started, in pixels. */
    drag(dx) {
      this.angle = this.dragStartAngle - dx * _SnapRotate.DRAG_SPEED;
    }
    endDrag() {
      this.dragging = false;
      this.target = Math.round(this.angle / 90);
    }
    /** The view (0-3) the rig is resting on, or null while it is turning. */
    get view() {
      if (this.dragging || Math.abs(this.target * 90 - this.angle) > 0.5) return null;
      return View.wrap(this.target);
    }
    tick(_time, dt) {
      const scene = this.el.sceneEl;
      if (scene.is("vr-mode") || scene.is("ar-mode")) {
        this.el.object3D.rotation.y = 0;
        return;
      }
      if (!this.dragging) {
        const goal = this.target * 90;
        this.angle += (goal - this.angle) * (1 - Math.exp(-dt / _SnapRotate.EASE_MS));
        if (Math.abs(goal - this.angle) < 0.01) this.angle = goal;
      }
      this.el.object3D.rotation.y = THREE.MathUtils.degToRad(this.angle);
    }
  };

  // src/data/level1.json
  var level1_default = {
    name: "One view",
    description: "The low path climbs some stairs to a dead end. From view 0 the dead end lines up with the high platform, and the character can walk across.",
    startView: 1,
    start: [0, 1, 0],
    goal: [6, 3, 3],
    tiles: [
      { at: [0, 1, 0] },
      { at: [0, 1, -1] },
      { at: [0, 1, -2] },
      { at: [1, 1, -2] },
      { at: [2, 1, -2] },
      { at: [3, 2, -2], stairs: "+x" },
      { at: [4, 2, -2] },
      { at: [4, 2, -1] },
      { at: [4, 2, 0] },
      { at: [5, 3, 2] },
      { at: [5, 3, 3] },
      { at: [6, 3, 3] }
    ],
    illusions: [
      { a: [4, 2, 0], b: [5, 3, 2], view: 0 }
    ]
  };

  // src/data/level2.json
  var level2_default = {
    name: "Two views",
    description: "Two illusions from two views, one after the other. From view 2 the low path joins a tall tower; up the tower's stairs, from view 3, the top joins a platform two levels lower. Being lower, that platform is further from the camera, so it has to appear on the far side of the tower top.",
    startView: 0,
    start: [2, 1, 2],
    goal: [5, 2, -5],
    tiles: [
      { at: [2, 1, 2] },
      { at: [2, 1, 1] },
      { at: [2, 1, 0] },
      { at: [1, 1, 0] },
      { at: [0, 1, 0] },
      { at: [-2, 3, -3] },
      { at: [-1, 3, -3] },
      { at: [0, 4, -3], stairs: "+x" },
      { at: [1, 4, -3] },
      { at: [1, 4, -4] },
      { at: [4, 2, -6] },
      { at: [5, 2, -6] },
      { at: [5, 2, -5] }
    ],
    illusions: [
      { a: [0, 1, 0], b: [-2, 3, -3], view: 2 },
      { a: [1, 4, -4], b: [4, 2, -6], view: 3 }
    ]
  };

  // src/data/level3.json
  var level3_default = {
    name: "The long climb",
    description: "Two flights of stairs climb from the low path to a balcony. From view 1 the balcony's end joins a high platform two levels above it.",
    startView: 3,
    start: [-3, 1, 0],
    goal: [6, 5, -2],
    tiles: [
      { at: [-3, 1, 0] },
      { at: [-2, 1, 0] },
      { at: [-1, 1, 0] },
      { at: [0, 2, 0], stairs: "+x" },
      { at: [1, 3, 0], stairs: "+x" },
      { at: [2, 3, 0] },
      { at: [2, 3, 1] },
      { at: [5, 5, -1] },
      { at: [6, 5, -1] },
      { at: [6, 5, -2] }
    ],
    illusions: [
      { a: [2, 3, 1], b: [5, 5, -1], view: 1 }
    ]
  };

  // src/data/level4.json
  var level4_default = {
    name: "The turning bridge",
    description: "A bridge turns on a wheel. Turn it once to step onto it from the start, walk to its middle, then turn it again to reach the stairs up to the gem. It won't turn while you stand on one of its ends.",
    startView: 1,
    start: [-4, 2, 0],
    goal: [0, 3, 4],
    tiles: [
      { at: [-4, 2, 0] },
      { at: [-3, 2, 0] },
      { at: [-2, 2, 0] },
      { at: [0, 2, -1] },
      { at: [0, 2, 0] },
      { at: [0, 2, 1] },
      { at: [2, 2, 0] },
      { at: [3, 2, 0] },
      { at: [0, 2, 2] },
      { at: [0, 3, 3], stairs: "+z" },
      { at: [0, 3, 4] }
    ],
    illusions: [],
    rotators: [
      { hub: [0, 2, 0], arms: [[0, 2, -1], [0, 2, 1]] }
    ]
  };

  // src/data/level5.json
  var level5_default = {
    name: "A turn for the better",
    description: "The bridge starts out joining the start to its hub, and turning it east only leads to a dead end. Turned south instead, it seems to go nowhere - until, from view 0, its end lines up with a high platform two levels up, and the way to the gem opens. The illusion only exists while the bridge points south.",
    startView: 1,
    start: [-4, 2, 0],
    goal: [3, 4, 5],
    tiles: [
      { at: [-4, 2, 0] },
      { at: [-3, 2, 0] },
      { at: [-2, 2, 0] },
      { at: [-1, 2, 0] },
      { at: [0, 2, 0] },
      { at: [3, 2, 0] },
      { at: [4, 2, 0] },
      { at: [2, 4, 5] },
      { at: [3, 4, 5] }
    ],
    illusions: [
      { a: [0, 2, 2], b: [2, 4, 5], view: 0 }
    ],
    rotators: [
      { hub: [0, 2, 0], arms: [[-1, 2, 0], [-2, 2, 0]] }
    ]
  };

  // src/data/level6.json
  var level6_default = {
    name: "Two cogs",
    description: "Two one-armed bridges, each on its own cog. Turn the first to reach its hub, then turn both so their arms meet in the middle, and cross to the second hub. The stairs to the south look like the way on, but lead nowhere. The gem is on a high platform that only joins the second bridge from view 2, while that bridge points north. A bridge only turns while you are off its arm, so the hubs are where the turning happens.",
    startView: 0,
    start: [-4, 2, 0],
    goal: [2, 4, -5],
    tiles: [
      { at: [-4, 2, 0] },
      { at: [-3, 2, 0] },
      { at: [0, 2, -2] },
      { at: [0, 2, -1] },
      { at: [0, 2, 0] },
      { at: [5, 2, 0] },
      { at: [6, 2, 0] },
      { at: [7, 2, 0] },
      { at: [8, 2, 0] },
      { at: [9, 2, 0] },
      { at: [5, 2, 3] },
      { at: [5, 3, 4], stairs: "+z" },
      { at: [5, 3, 5] },
      { at: [3, 4, -5] },
      { at: [2, 4, -5] }
    ],
    illusions: [
      { a: [5, 2, -2], b: [3, 4, -5], view: 2 }
    ],
    rotators: [
      { hub: [0, 2, 0], arms: [[0, 2, -1], [0, 2, -2]] },
      { hub: [5, 2, 0], arms: [[6, 2, 0], [7, 2, 0]] }
    ]
  };

  // src/data/level7.json
  var level7_default = {
    name: "Cogs at two heights",
    description: "Two one-armed bridges on two cogs, the second two levels higher than the first. They never truly meet: the low bridge must point east and the high one west, and then, from view 1, the end of the low bridge seems to touch the end of the high one. Cross there, then turn the high bridge round to the stairs up to the gem. The platform south of the low bridge is a dead end.",
    startView: 0,
    start: [-4, 2, 0],
    goal: [7, 5, 3],
    tiles: [
      { at: [-4, 2, 0] },
      { at: [-3, 2, 0] },
      { at: [0, 2, -2] },
      { at: [0, 2, -1] },
      { at: [0, 2, 0] },
      { at: [0, 2, 3] },
      { at: [1, 2, 3] },
      { at: [7, 4, -4] },
      { at: [7, 4, -3] },
      { at: [7, 4, -2] },
      { at: [7, 4, 1] },
      { at: [7, 5, 2], stairs: "+z" },
      { at: [7, 5, 3] }
    ],
    illusions: [
      { a: [2, 2, 0], b: [5, 4, -2], view: 1 }
    ],
    rotators: [
      { hub: [0, 2, 0], arms: [[0, 2, -1], [0, 2, -2]] },
      { hub: [7, 4, -2], arms: [[7, 4, -3], [7, 4, -4]] }
    ]
  };

  // src/audio/FireworkSound.ts
  var FireworkSound = class _FireworkSound {
    static VOLUME = 0.5;
    static CRACKLES = 40;
    context = null;
    output = null;
    /** One second of white noise, shared by every bang: the raw material for the boom and the crackle. */
    noise = null;
    constructor() {
      const unlock = () => this.unlock();
      for (const type of ["pointerdown", "keydown"]) addEventListener(type, unlock, { capture: true });
    }
    /** One firework bang. Each sounds a little different: a random pitch, and random crackles. */
    bang() {
      const context = this.context;
      if (!context || !this.output || context.state !== "running") return;
      const now = context.currentTime;
      const pitch = 0.8 + Math.random() * 0.4;
      this.thump(now, pitch);
      this.boom(now, pitch);
      for (let i = 0; i < _FireworkSound.CRACKLES; i++) {
        this.crackle(now + 0.15 + Math.pow(Math.random(), 1.6) * 1.1);
      }
    }
    /** Creates the audio (or wakes it up again) during a click or key press, when the browser allows it. */
    unlock() {
      if (!this.context) {
        this.context = new AudioContext();
        this.output = this.context.createGain();
        this.output.gain.value = _FireworkSound.VOLUME;
        this.output.connect(this.context.destination);
        this.noise = this.makeNoise(this.context);
      }
      if (this.context.state === "suspended") void this.context.resume();
    }
    makeNoise(context) {
      const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      return buffer;
    }
    thump(at, pitch) {
      const context = this.context;
      const oscillator = context.createOscillator();
      oscillator.frequency.setValueAtTime(140 * pitch, at);
      oscillator.frequency.exponentialRampToValueAtTime(40, at + 0.35);
      const gain = this.envelope(at, 0.9, 0.4);
      oscillator.connect(gain);
      oscillator.start(at);
      oscillator.stop(at + 0.45);
    }
    boom(at, pitch) {
      const context = this.context;
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(2500 * pitch, at);
      filter.frequency.exponentialRampToValueAtTime(150, at + 0.7);
      const gain = this.envelope(at, 0.8, 0.8);
      filter.connect(gain);
      this.playNoise(at, 0.9, filter);
    }
    crackle(at) {
      const context = this.context;
      const filter = context.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = 2500 + Math.random() * 3e3;
      const gain = this.envelope(at, 0.15 + Math.random() * 0.35, 0.02 + Math.random() * 0.03);
      filter.connect(gain);
      this.playNoise(at, 0.06, filter);
    }
    /** A gain node, connected to the output, that jumps to `peak` at `at` and dies away over `length` seconds. */
    envelope(at, peak, length) {
      const gain = this.context.createGain();
      gain.gain.setValueAtTime(1e-4, at);
      gain.gain.exponentialRampToValueAtTime(peak, at + 5e-3);
      gain.gain.exponentialRampToValueAtTime(1e-4, at + length);
      gain.connect(this.output);
      return gain;
    }
    /** Plays `seconds` of noise, from a random place in the noise buffer, into `into`. */
    playNoise(at, seconds, into) {
      const source = this.context.createBufferSource();
      source.buffer = this.noise;
      source.connect(into);
      source.start(at, Math.random() * (1 - seconds), seconds);
    }
  };

  // src/components/Walker.ts
  var Walker = class _Walker extends Behaviour {
    /** Walking speed, in tiles per second. */
    static SPEED = 2.2;
    moves = [];
    bobTime = 0;
    /** Called each time the character reaches the middle of a tile. */
    onTile = () => {
    };
    /** Called just before an illusion jump. Return false to stop there (the illusion has broken). */
    canJump = () => true;
    get walking() {
      return this.moves.length > 0;
    }
    /**
     * The tile the character will stand on when the move it is making now ends (where to plan a new path
     * from), or undefined if it is standing still.
     */
    get nextTile() {
      return this.moves.find((m) => m.tile !== null)?.tile ?? void 0;
    }
    /**
     * Sets a new route. If the character is part-way through a step, it finishes that step first, so it never
     * turns round in the middle of a stair or a seam.
     */
    walk(moves) {
      const finishStep = this.moves.findIndex((m) => m.tile !== null);
      this.moves = [...this.moves.slice(0, finishStep + 1), ...moves];
    }
    stop() {
      this.moves = [];
    }
    tick(_time, dt) {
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
      const step = _Walker.SPEED * dt / 1e3;
      if (Math.abs(toTarget.x) + Math.abs(toTarget.z) > 1e-3) {
        body.rotation.y = Math.atan2(toTarget.x, toTarget.z);
      }
      if (toTarget.length() <= step) {
        body.position.copy(target);
        this.moves.shift();
        if (move.tile) this.onTile(move.tile);
      } else {
        body.position.addScaledVector(toTarget.normalize(), step);
      }
      this.bobTime += dt;
      body.children[0]?.position.setY(Math.abs(Math.sin(this.bobTime / 90)) * 0.06);
    }
  };

  // src/model/Direction.ts
  var Direction = class _Direction {
    constructor(name, dx, dz) {
      this.name = name;
      this.dx = dx;
      this.dz = dz;
    }
    name;
    dx;
    dz;
    static PLUS_X = new _Direction("+x", 1, 0);
    static MINUS_X = new _Direction("-x", -1, 0);
    static PLUS_Z = new _Direction("+z", 0, 1);
    static MINUS_Z = new _Direction("-z", 0, -1);
    static ALL = [
      _Direction.PLUS_X,
      _Direction.MINUS_X,
      _Direction.PLUS_Z,
      _Direction.MINUS_Z
    ];
    /** The direction with this name ("+x", "-x", "+z" or "-z"). Throws for any other name. */
    static fromName(name) {
      const direction = _Direction.ALL.find((d) => d.name === name);
      if (!direction) throw new Error(`"${name}" is not a direction: use "+x", "-x", "+z" or "-z"`);
      return direction;
    }
    /**
     * This direction after a quarter turn about the vertical axis, the same way three.js turns things for a
     * rotation of +90 degrees about y: +x becomes -z, -z becomes -x, -x becomes +z, and +z becomes +x.
     */
    get turned() {
      return _Direction.ALL.find((d) => d.dx === this.dz && d.dz === -this.dx);
    }
    /** True for the two directions along the x axis. */
    get alongX() {
      return this.dx !== 0;
    }
    toString() {
      return this.name;
    }
  };

  // src/model/IllusionEdge.ts
  var IllusionEdge = class {
    constructor(a, b, view) {
      this.a = a;
      this.b = b;
      this.view = view;
    }
    a;
    b;
    view;
    /**
     * How far the character jumps along the view direction to cross from `from` to `to`: the difference in
     * height of their walk points. Positive when `to` is higher (and so nearer the camera).
     */
    jumpLength(from, to) {
      return to.walkPoint().y - from.walkPoint().y;
    }
    /**
     * Where `to` appears to be, seen from `from` through this edge's view: slid along the view direction
     * until it is level with `from`. For a valid edge this is right next to `from`.
     */
    appearsAt(from, to) {
      return to.walkPoint().add(View.direction(this.view).scale(-this.jumpLength(from, to)));
    }
    /**
     * True when the edge really works: both are floor tiles, `b` appears right next to `a`, and the depth
     * order agrees with what the player sees (see isDrawnInFront).
     */
    isValid(level) {
      const a = level.findTile(this.a);
      const b = level.findTile(this.b);
      if (!a || !b || a.isStairs || b.isStairs) return false;
      const seen = this.appearsAt(a, b);
      const nextToA = seen.y === a.h && Math.abs(seen.x - a.x) + Math.abs(seen.z - a.z) === 1;
      return nextToA && this.isDrawnInFront(a, b);
    }
    /**
     * Lining up on screen is not enough: the tile that should look in front must really be nearer the
     * camera, or the other tile's block is drawn over it and gives the trick away.
     *
     * If `b` appears on the camera's side of `a`, then from the camera you would see the side face of a's
     * block there - so `b` must be higher than `a` (nearer the camera), to be drawn over that face. If `b`
     * appears on the far side of `a`, it must be lower (further away), so that a's top hides b's block
     * rather than b's block being drawn over a's top.
     */
    isDrawnInFront(a, b) {
      const seen = this.appearsAt(a, b);
      const towardsCamera = View.direction(this.view);
      const onCameraSide = (seen.x - a.x) * towardsCamera.x + (seen.z - a.z) * towardsCamera.z > 0;
      const height = this.jumpLength(a, b);
      return onCameraSide ? height > 0 : height < 0;
    }
  };

  // src/model/Rotator.ts
  var Rotator = class _Rotator {
    constructor(hub, arms, turns = 0) {
      this.hub = hub;
      this.arms = arms;
      this.turns = turns;
    }
    hub;
    arms;
    turns;
    /** True if the tile with this id turns with this rotator: the hub, or one of its arms. */
    carries(tileId) {
      return tileId === this.hub || this.arms.includes(tileId);
    }
    /** The same rotator after a quarter turn, given the arm tiles in their new places (in the same order). */
    turned(newArms) {
      return new _Rotator(this.hub, newArms.map((t) => t.id), (this.turns + 1) % 4);
    }
  };

  // src/model/Tile.ts
  var Tile = class _Tile {
    constructor(kind, x, h, z, dir) {
      this.kind = kind;
      this.x = x;
      this.h = h;
      this.z = z;
      this.dir = dir;
      this.id = `${x},${h},${z}`;
    }
    kind;
    x;
    h;
    z;
    dir;
    /** "x,h,z" - unique, because no two tiles share a grid position. */
    id;
    static floor(x, h, z) {
      return new _Tile("floor", x, h, z, null);
    }
    static stairs(x, h, z, dir) {
      return new _Tile("stairs", x, h, z, dir);
    }
    get isStairs() {
      return this.kind === "stairs";
    }
    /**
     * This tile after a quarter turn about the vertical line through (x, z) = (cx, cz), the same way three.js
     * turns things for a rotation of +90 degrees about y. Stairs turn too, so they climb a new way.
     */
    turnedAbout(cx, cz) {
      const x = cx + (this.z - cz);
      const z = cz - (this.x - cx);
      return this.dir ? _Tile.stairs(x, this.h, z, this.dir.turned) : _Tile.floor(x, this.h, z);
    }
    /** How many steps a stairs tile has. SceneBuilder draws them, each 1/STEPS deep and 1/STEPS high. */
    static STEPS = 4;
    /** Where the character stands: the middle of the top, or for stairs, on the step at the middle. */
    walkPoint() {
      return new Vec3(this.x, this.groundAt(this.x, this.z), this.z);
    }
    /**
     * The height of the surface at a point (x, z) inside this tile's square. For a floor tile it is the top.
     * For stairs it is the top of whichever step is under the point: step 0 at the low side, rising by
     * 1/STEPS for each step towards `dir`.
     */
    groundAt(x, z) {
      if (!this.dir) return this.h;
      const along = (x - this.x) * this.dir.dx + (z - this.z) * this.dir.dz + 0.5;
      const step = Math.min(_Tile.STEPS - 1, Math.max(0, Math.floor(along * _Tile.STEPS)));
      return this.h - 1 + (step + 1) / _Tile.STEPS;
    }
    /**
     * The edges of the steps (the "risers"), as the distance along the climb at which each step starts: 0 at
     * the low edge of the square. There is no riser at the high edge, because the top step is level with the
     * floor tile above.
     */
    riserPoints() {
      if (!this.dir) return [];
      const points = [];
      for (let step = 0; step < _Tile.STEPS; step++) {
        const along = step / _Tile.STEPS - 0.5;
        points.push(new Vec3(this.x + this.dir.dx * along, 0, this.z + this.dir.dz * along));
      }
      return points;
    }
    /** True if the point (x, z) is inside this tile's square (edges included). */
    contains(x, z) {
      return Math.abs(x - this.x) <= 0.5 && Math.abs(z - this.z) <= 0.5;
    }
  };

  // src/model/Level.ts
  var Level = class _Level {
    constructor(name, tiles, illusions, start, goal, startView, rotators = []) {
      this.name = name;
      this.tiles = tiles;
      this.illusions = illusions;
      this.start = start;
      this.goal = goal;
      this.startView = startView;
      this.rotators = rotators;
      this.tilesById = new Map(tiles.map((t) => [t.id, t]));
    }
    name;
    tiles;
    illusions;
    start;
    goal;
    startView;
    rotators;
    tilesById;
    /**
     * Makes a Level from the contents of a level file (see LevelJson). Throws, saying what is wrong, if the
     * data isn't a level: a missing field, a position that isn't [x, h, z], a start, goal or illusion that
     * names a tile the level doesn't have, or a turning part that is badly placed.
     */
    static fromJson(data) {
      const position = (value, what) => {
        const ok = Array.isArray(value) && value.length === 3 && value.every((n) => Number.isInteger(n));
        if (!ok) throw new Error(`${what} should be a position [x, h, z] of whole numbers`);
        return value;
      };
      const id = (value, what) => position(value, what).join(",");
      if (typeof data?.name !== "string") throw new Error(`"name" should be the level's name`);
      if (!Array.isArray(data.tiles)) throw new Error(`"tiles" should be a list of tiles`);
      if (!Array.isArray(data.illusions)) throw new Error(`"illusions" should be a list (it can be empty)`);
      if (!Number.isInteger(data.startView)) throw new Error(`"startView" should be a camera view, 0-3`);
      if (data.rotators !== void 0 && !Array.isArray(data.rotators)) {
        throw new Error(`"rotators" should be a list (or left out)`);
      }
      const tiles = data.tiles.map((tile, i) => {
        const [x, h, z] = position(tile?.at, `tiles[${i}].at`);
        return tile.stairs === void 0 ? Tile.floor(x, h, z) : Tile.stairs(x, h, z, Direction.fromName(tile.stairs));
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
      const level = new _Level(
        data.name,
        tiles,
        illusions,
        id(data.start, `"start"`),
        id(data.goal, `"goal"`),
        data.startView,
        rotators
      );
      for (const [what, tileId] of [["start", level.start], ["goal", level.goal]]) {
        if (!level.findTile(tileId)) throw new Error(`"${what}" is ${tileId}, but there is no tile there`);
      }
      rotators.forEach((rotator, i) => level.checkRotator(i));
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
    get activeIllusions() {
      return this.illusions.filter((edge) => this.findTile(edge.a) && this.findTile(edge.b));
    }
    /** The id of every place a tile is now, or can be after turning any one turning part. */
    everyTilePlace() {
      const places = new Set(this.tiles.map((t) => t.id));
      this.rotators.forEach((_rotator, index) => {
        let level = this;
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
    checkRotator(index) {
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
      let level = this;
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
    sweptBy(index) {
      const places = /* @__PURE__ */ new Set([this.rotators[index].hub]);
      let level = this;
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
    turned(index) {
      const rotator = this.rotators[index];
      const hub = this.tile(rotator.hub);
      const newArms = rotator.arms.map((arm) => this.tile(arm).turnedAbout(hub.x, hub.z));
      const tiles = this.tiles.filter((tile) => !rotator.arms.includes(tile.id)).concat(newArms);
      const rotators = this.rotators.map((r, i) => i === index ? r.turned(newArms) : r);
      return new _Level(this.name, tiles, this.illusions, this.start, this.goal, this.startView, rotators);
    }
    /** The tile with this id, or undefined if there isn't one. */
    findTile(id) {
      return this.tilesById.get(id);
    }
    /** The tile with this id. Throws if there isn't one. */
    tile(id) {
      const tile = this.tilesById.get(id);
      if (!tile) throw new Error(`${this.name} has no tile ${id}`);
      return tile;
    }
    /** The tile at a grid position, if there is one there. */
    tileAt(x, h, z) {
      return this.tilesById.get(`${x},${h},${z}`);
    }
    /** The middle of the level's bounding box, so it can be centred under the camera. */
    centre() {
      const xs = this.tiles.map((t) => t.x);
      const zs = this.tiles.map((t) => t.z);
      const hs = this.tiles.map((t) => t.h);
      return new Vec3(
        (Math.min(...xs) + Math.max(...xs)) / 2,
        Math.max(...hs) / 2,
        (Math.min(...zs) + Math.max(...zs)) / 2
      );
    }
  };

  // src/model/Link.ts
  var Link = class {
    constructor(to, illusion = null) {
      this.to = to;
      this.illusion = illusion;
    }
    to;
    illusion;
    /** True if the link can be used from a view (0-3, or null while the camera is turning). */
    isOpenFrom(view) {
      return this.illusion === null || this.illusion.view === view;
    }
  };

  // src/model/Move.ts
  var Move = class _Move {
    constructor(to, jump, view, tile) {
      this.to = to;
      this.jump = jump;
      this.view = view;
      this.tile = tile;
    }
    to;
    jump;
    view;
    tile;
    static walkTo(to, tile = null) {
      return new _Move(to, false, null, tile);
    }
    static jumpTo(to, view) {
      return new _Move(to, true, view, null);
    }
  };

  // src/model/NavGraph.ts
  var NavGraph = class _NavGraph {
    constructor(level) {
      this.level = level;
      for (const tile of level.tiles) {
        this.links.set(tile.id, this.neighbours(tile).map((n) => new Link(n.id)));
      }
      for (const edge of level.activeIllusions) {
        this.links.get(edge.a)?.push(new Link(edge.b, edge));
        this.links.get(edge.b)?.push(new Link(edge.a, edge));
      }
    }
    level;
    /** How far either side of a step's edge the character's hop up (or down) it starts and ends. */
    static HOP_HALF_LENGTH = 0.07;
    links = /* @__PURE__ */ new Map();
    /** The links out of a tile. */
    linksFrom(tileId) {
      return this.links.get(tileId) ?? [];
    }
    /**
     * The shortest path from one tile to another, as a list of tile ids (both ends included), or null if
     * there is none. `view` is the camera view right now (0-3), or null while the camera is turning.
     *
     * It is a breadth-first search: every step costs the same, so the first time the search reaches the goal
     * is along a shortest path.
     */
    findPath(from, to, view) {
      const cameFrom = /* @__PURE__ */ new Map([[from, null]]);
      const queue = [from];
      while (queue.length > 0) {
        const current = queue.shift();
        if (current === to) {
          const path = [current];
          for (let step = cameFrom.get(current); step; step = cameFrom.get(step)) path.unshift(step);
          return path;
        }
        for (const link of this.linksFrom(current)) {
          if (link.isOpenFrom(view) && !cameFrom.has(link.to)) {
            cameFrom.set(link.to, current);
            queue.push(link.to);
          }
        }
      }
      return null;
    }
    /**
     * Turns a path of tile ids into the moves the character makes. A step between floor tiles is one move to
     * the next tile. A step onto, off or along stairs follows the steps: level along each step, then a short
     * hop up (or down) each step's edge. An illusion step is three moves: walk to the seam where the two
     * tiles appear to meet, jump instantly to the matching spot on the far tile (which looks like the same
     * spot on screen), then walk on.
     */
    movesAlong(path) {
      const moves = [];
      for (let i = 1; i < path.length; i++) {
        const from = this.level.tile(path[i - 1]);
        const to = this.level.tile(path[i]);
        const illusion = this.linksFrom(from.id).find((l) => l.to === to.id)?.illusion;
        if (illusion) {
          const seam = from.walkPoint().add(illusion.appearsAt(from, to)).scale(0.5);
          const jump = View.direction(illusion.view).scale(illusion.jumpLength(from, to));
          moves.push(Move.walkTo(seam));
          moves.push(Move.jumpTo(seam.add(jump), illusion.view));
        }
        moves.push(...this.stepMoves(from, to));
      }
      return moves;
    }
    /**
     * The moves for one step from tile `from` to its neighbour `to`. Walking straight from one walk point to
     * the next would cut through the corners of any steps in between, so for each step edge crossed there is
     * a hop: from just before the edge, at the height of the step being left, up to the higher of the two
     * steps right at the edge, then on to just after it, at the height of the step being reached.
     */
    stepMoves(from, to) {
      const start = from.walkPoint();
      const end = to.walkPoint();
      const length = Math.hypot(end.x - start.x, end.z - start.z);
      const pointAt = (t) => {
        const x = start.x + (end.x - start.x) * t;
        const z = start.z + (end.z - start.z) * t;
        const tile = [from, to].find((candidate) => candidate.contains(x, z)) ?? to;
        return new Vec3(x, tile.groundAt(x, z), z);
      };
      const crossings = [from, to].flatMap((tile) => tile.riserPoints()).map((riser) => ((riser.x - start.x) * (end.x - start.x) + (riser.z - start.z) * (end.z - start.z)) / length ** 2).filter((t) => t > 0 && t < 1).sort((a, b) => a - b);
      const hop = _NavGraph.HOP_HALF_LENGTH / length;
      const moves = [];
      for (const t of crossings) {
        const before = pointAt(t - hop);
        const after = pointAt(t + hop);
        const edge = pointAt(t);
        moves.push(Move.walkTo(before));
        moves.push(Move.walkTo(new Vec3(edge.x, Math.max(before.y, after.y), edge.z)));
        moves.push(Move.walkTo(after));
      }
      moves.push(Move.walkTo(end, to.id));
      return moves;
    }
    /** The tiles the character can step to from `tile`, not counting illusion edges. */
    neighbours(tile) {
      const level = this.level;
      if (tile.isStairs && tile.dir) {
        const { dx, dz } = tile.dir;
        const found2 = [];
        const low = level.tileAt(tile.x - dx, tile.h - 1, tile.z - dz);
        const highFloor = level.tileAt(tile.x + dx, tile.h, tile.z + dz);
        const highStairs = level.tileAt(tile.x + dx, tile.h + 1, tile.z + dz);
        if (low && (!low.isStairs || low.dir === tile.dir)) found2.push(low);
        if (highFloor && !highFloor.isStairs) found2.push(highFloor);
        if (highStairs?.isStairs && highStairs.dir === tile.dir) found2.push(highStairs);
        return found2;
      }
      const found = level.tiles.filter(
        (other) => !other.isStairs && other.h === tile.h && Math.abs(other.x - tile.x) + Math.abs(other.z - tile.z) === 1
      );
      for (const stairs of level.tiles.filter((t) => t.isStairs)) {
        if (this.neighbours(stairs).includes(tile)) found.push(stairs);
      }
      return found;
    }
  };

  // src/model/ViewFraming.ts
  var ViewFraming = class _ViewFraming {
    /** Room above each tile top for the character and the gem. */
    static HEADROOM = 0.9;
    halfWidth;
    halfHeight;
    constructor(level) {
      const centre = level.centre();
      const tiles = [...level.tiles];
      level.rotators.forEach((_rotator, index) => {
        let turned = level;
        for (let turn = 1; turn < 4; turn++) {
          turned = turned.turned(index);
          tiles.push(...turned.rotators[index].arms.map((arm) => turned.tile(arm)));
        }
      });
      const corners = tiles.flatMap((tile) => {
        const points = [];
        for (const dx of [-0.5, 0.5]) {
          for (const dz of [-0.5, 0.5]) {
            points.push(new Vec3(tile.x + dx, 0, tile.z + dz));
            points.push(new Vec3(tile.x + dx, tile.h + _ViewFraming.HEADROOM, tile.z + dz));
          }
        }
        return points;
      }).map((p) => p.add(centre.scale(-1)));
      let halfWidth = 0;
      let halfHeight = 0;
      for (let view = 0; view < View.COUNT; view++) {
        const right = View.screenRight(view);
        const up = View.screenUp(view);
        for (const p of corners) {
          halfWidth = Math.max(halfWidth, Math.abs(p.x * right.x + p.y * right.y + p.z * right.z));
          halfHeight = Math.max(halfHeight, Math.abs(p.x * up.x + p.y * up.y + p.z * up.z));
        }
      }
      this.halfWidth = halfWidth;
      this.halfHeight = halfHeight;
    }
  };

  // src/scene/FireworkBurst.ts
  var FireworkBurst = class _FireworkBurst {
    /** Starts a burst at `centre` (in the parent's coordinates), in one colour. */
    constructor(parent, centre, colour) {
      this.parent = parent;
      const geometry = new THREE.OctahedronGeometry(_FireworkBurst.SPARK_SIZE);
      this.material = new THREE.MeshBasicMaterial({ color: colour, transparent: true });
      this.mesh = new THREE.InstancedMesh(geometry, this.material, _FireworkBurst.SPARKS);
      this.mesh.frustumCulled = false;
      const white = new THREE.Color("#ffffff");
      const base = new THREE.Color(colour);
      for (let i = 0; i < _FireworkBurst.SPARKS; i++) {
        this.positions.push(new THREE.Vector3(centre.x, centre.y, centre.z));
        const direction = new THREE.Vector3().randomDirection();
        this.velocities.push(direction.multiplyScalar(_FireworkBurst.SPEED * (0.6 + Math.random() * 0.4)));
        this.mesh.setColorAt(i, Math.random() < 0.25 ? base.clone().lerp(white, 0.6) : base);
      }
      this.update(0);
      parent.add(this.mesh);
    }
    parent;
    static SPARKS = 60;
    static SPARK_SIZE = 0.045;
    /** How long a burst lasts, in seconds. */
    static LIFETIME = 1.5;
    static SPEED = 3.2;
    static GRAVITY = 2.2;
    /** How much of its speed a spark keeps each second: a little air resistance. */
    static DRAG = 0.25;
    mesh;
    material;
    positions = [];
    velocities = [];
    matrix = new THREE.Matrix4();
    age = 0;
    /** True once the burst has faded away. */
    get finished() {
      return this.age >= _FireworkBurst.LIFETIME;
    }
    /** Moves the sparks on by `seconds`. */
    update(seconds) {
      this.age += seconds;
      const life = Math.min(1, this.age / _FireworkBurst.LIFETIME);
      const keep = Math.pow(_FireworkBurst.DRAG, seconds);
      const scale = 1 - Math.max(0, life - 0.5) * 2 * 0.8;
      this.material.opacity = 1 - Math.max(0, life - 0.4) / 0.6;
      for (let i = 0; i < _FireworkBurst.SPARKS; i++) {
        const velocity = this.velocities[i];
        velocity.multiplyScalar(keep);
        velocity.y -= _FireworkBurst.GRAVITY * seconds;
        this.positions[i].addScaledVector(velocity, seconds);
        this.matrix.makeScale(scale, scale, scale).setPosition(this.positions[i]);
        this.mesh.setMatrixAt(i, this.matrix);
      }
      this.mesh.instanceMatrix.needsUpdate = true;
    }
    /** Takes the burst out of the scene, and frees its memory on the graphics card. */
    dispose() {
      this.parent.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.material.dispose();
      this.mesh.dispose();
    }
  };

  // src/scene/Fireworks.ts
  var Fireworks = class _Fireworks {
    /** Starts the show over `at` (a point in the parent's coordinates, such as the goal tile's walk point). */
    constructor(parent, at, sound) {
      this.parent = parent;
      this.at = at;
      this.sound = sound;
    }
    parent;
    at;
    sound;
    static COLOURS = ["#ff6fb5", "#5ee0f2", "#ffd34d", "#7af0a8", "#b88cff"];
    static BURSTS = 1;
    /** The time between one burst and the next, in milliseconds. */
    static GAP_MS = 280;
    bursts = [];
    launched = 0;
    elapsedMs = 0;
    /** True once every burst has gone off and faded away. */
    get finished() {
      return this.launched === _Fireworks.BURSTS && this.bursts.length === 0;
    }
    /** Every frame: sets off any burst that is due, and moves the others on. `dt` is in milliseconds. */
    tick(dt) {
      this.elapsedMs += dt;
      while (this.launched < _Fireworks.BURSTS && this.elapsedMs >= this.launched * _Fireworks.GAP_MS) {
        this.launch(this.launched);
        this.launched++;
      }
      const seconds = Math.min(dt, 50) / 1e3;
      for (const burst of [...this.bursts]) {
        burst.update(seconds);
        if (burst.finished) this.remove(burst);
      }
    }
    /** Stops the show at once, such as when the player moves to another level. */
    dispose() {
      for (const burst of [...this.bursts]) this.remove(burst);
      this.launched = _Fireworks.BURSTS;
    }
    /** The first burst goes off at the gem itself; the rest at random points above and around it. */
    launch(index) {
      const spread = index === 0 ? 0 : 1.2;
      const centre = new Vec3(
        this.at.x + (Math.random() - 0.5) * spread,
        this.at.y + 0.6 + (index === 0 ? 0 : 0.6 + Math.random() * 0.9),
        this.at.z + (Math.random() - 0.5) * spread
      );
      this.bursts.push(new FireworkBurst(this.parent, centre, _Fireworks.COLOURS[index % _Fireworks.COLOURS.length]));
      this.sound.bang();
    }
    remove(burst) {
      burst.dispose();
      this.bursts.splice(this.bursts.indexOf(burst), 1);
    }
  };

  // src/scene/GraphView.ts
  var GraphView = class _GraphView {
    constructor(parent) {
      this.parent = parent;
      this.group.renderOrder = 10;
      parent.add(this.group);
    }
    parent;
    static COLOURS = { link: "#2f8f9d", open: "#e0913a", closed: "#b9a59b", node: "#2f8f9d" };
    /** How far above a tile's walk point the graph floats, so it doesn't sink into the tile top. */
    static LIFT = 0.06;
    static ROD_RADIUS = 0.025;
    static NODE_RADIUS = 0.07;
    group = new THREE.Group();
    /** What the drawing shows now, so it is only redrawn when that changes. */
    shownGraph = null;
    shownView = void 0;
    /** Draws `graph` (made from `level`), with the illusion links open from `view` coloured. */
    show(level, graph, view) {
      this.group.visible = true;
      if (graph === this.shownGraph && view === this.shownView) return;
      this.shownGraph = graph;
      this.shownView = view;
      this.clear();
      const lifted = (p) => new THREE.Vector3(p.x, p.y + _GraphView.LIFT, p.z);
      for (const tile of level.tiles) {
        this.addNode(lifted(tile.walkPoint()));
        for (const link of graph.linksFrom(tile.id)) {
          if (link.to < tile.id) continue;
          const colour = !link.illusion ? _GraphView.COLOURS.link : link.isOpenFrom(view) ? _GraphView.COLOURS.open : _GraphView.COLOURS.closed;
          this.addRod(lifted(tile.walkPoint()), lifted(level.tile(link.to).walkPoint()), colour, !!link.illusion);
        }
      }
    }
    /** Hides the drawing (it is redrawn by the next show()). */
    hide() {
      this.group.visible = false;
    }
    /** Takes the drawing out of the scene, and frees its memory on the graphics card. */
    dispose() {
      this.clear();
      this.parent.remove(this.group);
    }
    addNode(at) {
      const geometry = new THREE.SphereGeometry(_GraphView.NODE_RADIUS, 12, 8);
      const mesh = new THREE.Mesh(geometry, this.material(_GraphView.COLOURS.node));
      mesh.position.copy(at);
      this.add(mesh);
    }
    /** A thin cylinder from `a` to `b`. Illusion links are a little thicker, to stand out. */
    addRod(a, b, colour, illusion) {
      const radius = _GraphView.ROD_RADIUS * (illusion ? 1.4 : 1);
      const length = a.distanceTo(b);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 8), this.material(colour));
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      this.add(mesh);
    }
    material(colour) {
      return new THREE.MeshBasicMaterial({ color: colour, depthTest: false, transparent: true, opacity: 0.9 });
    }
    add(mesh) {
      mesh.renderOrder = 10;
      this.group.add(mesh);
    }
    clear() {
      for (const child of [...this.group.children]) {
        const mesh = child;
        mesh.geometry.dispose();
        mesh.material.dispose();
        this.group.remove(mesh);
      }
    }
  };

  // src/aframe/EntityFactory.ts
  var EntityFactory = class {
    /** Creates an element such as "a-box" with some attributes, and adds it to `parent`. */
    static create(parent, tag, attributes = {}) {
      const el = document.createElement(tag);
      for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
      parent.appendChild(el);
      return el;
    }
  };

  // src/scene/BuiltLevel.ts
  var BuiltLevel = class _BuiltLevel {
    constructor(tileEntities, rotatorEntities, wheels, character, goal, marker) {
      this.tileEntities = tileEntities;
      this.rotatorEntities = rotatorEntities;
      this.wheels = wheels;
      this.character = character;
      this.goal = goal;
      this.marker = marker;
    }
    tileEntities;
    rotatorEntities;
    wheels;
    character;
    goal;
    marker;
    /** The two colours the gem shimmers between once it has been reached. */
    static WIN_COLOURS = ["#5ee0f2", "#ff6fb5"];
    /** The entity for each tile, by tile id. */
    get tiles() {
      return this.tileEntities;
    }
    /**
     * Turns part `index` a quarter turn, smoothly, then calls `done`. It turns +90 degrees about y, the same
     * way as Level.turned(), so the entities end up where the new Level says the tiles are.
     */
    turnRotator(index, done) {
      const entity = this.rotatorEntities[index];
      const degrees = Math.round(entity.object3D.rotation.y * 180 / Math.PI) + 90;
      entity.addEventListener("animationcomplete__turn", () => done(), { once: true });
      entity.setAttribute(
        "animation__turn",
        `property: rotation; from: 0 ${degrees - 90} 0; to: 0 ${degrees} 0; dur: 700; easing: easeInOutQuad`
      );
    }
    /** After a turn, the tiles of a turning part have new ids: `from[i]` is now `to[i]`. */
    renameTiles(from, to) {
      const entities = from.map((id) => this.tileEntities.get(id));
      for (const id of from) this.tileEntities.delete(id);
      entities.forEach((entity, i) => {
        entity.dataset.tile = to[i];
        this.tileEntities.set(to[i], entity);
      });
    }
    /**
     * The gem celebrates being reached: it pops up in size, glows brighter, and shimmers between two new
     * colours (A-Frame's animation component can animate a colour, such as material.color).
     */
    celebrateGoal() {
      const goal = this.goal;
      const [from, to] = _BuiltLevel.WIN_COLOURS;
      goal.setAttribute("material", "emissiveIntensity", 0.9);
      goal.setAttribute(
        "animation__pop",
        "property: scale; from: 1 1 1; to: 1.6 1.6 1.6; dur: 500; easing: easeOutBack"
      );
      goal.setAttribute(
        "animation__colour",
        `property: material.color; type: color; from: ${from}; to: ${to}; dir: alternate; loop: true; dur: 700; easing: easeInOutSine`
      );
      goal.setAttribute(
        "animation__glow",
        `property: material.emissive; type: color; from: ${from}; to: ${to}; dir: alternate; loop: true; dur: 700; easing: easeInOutSine`
      );
      goal.setAttribute("animation", "dur", 1200);
    }
    /** Shows the marker ring on a point (a tile's walk point), or hides it with null. */
    showMarkerAt(point) {
      this.marker.object3D.visible = point !== null;
      if (point) this.marker.object3D.position.set(point.x, point.y + 0.03, point.z);
    }
  };

  // src/scene/SceneBuilder.ts
  var SceneBuilder = class _SceneBuilder {
    /** The entities go inside `parent`. */
    constructor(parent) {
      this.parent = parent;
    }
    parent;
    static COLOURS = {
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
      turningPillar: "#86b5b3"
    };
    /** Creates every entity for the level. */
    build(level) {
      const groups = [];
      const wheels = [];
      const groupOf = /* @__PURE__ */ new Map();
      level.rotators.forEach((rotator, index) => {
        const hub = level.tile(rotator.hub);
        const group = EntityFactory.create(this.parent, "a-entity", {
          position: _SceneBuilder.position(hub.x, 0, hub.z)
        });
        groups.push(group);
        wheels.push(this.addWheel(group, hub, index));
        for (const id of [rotator.hub, ...rotator.arms]) groupOf.set(id, { group, origin: new Vec3(hub.x, 0, hub.z) });
      });
      const tiles = /* @__PURE__ */ new Map();
      for (const tile of level.tiles) {
        const { group, origin } = groupOf.get(tile.id) ?? { group: this.parent, origin: Vec3.ZERO };
        const isArm = level.rotators.some((rotator) => rotator.arms.includes(tile.id));
        const parent = group;
        const turns = group !== this.parent;
        const el = tile.isStairs ? this.addStairs(tile, parent, origin, turns) : this.addFloor(tile, parent, origin, turns);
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
          material: `color: ${_SceneBuilder.COLOURS.marker}; shader: flat; opacity: 0.85; transparent: true`
        })
      );
    }
    /** Flat shading gives each face of a block one even shade, for the clean, paper-model look. */
    static material(colour) {
      return `color: ${colour}; flatShading: true; roughness: 1; metalness: 0`;
    }
    static position(x, y, z) {
      return `${x} ${y} ${z}`;
    }
    /**
     * A floor tile: a block whose top is the walkable surface. `origin` is where `parent` is in the level.
     * `turns` is true for the tiles of a turning part, which are tinted.
     */
    addFloor(tile, parent, origin, turns) {
      const colours = _SceneBuilder.COLOURS;
      const block = EntityFactory.create(parent, "a-box", {
        class: "tile",
        "data-tile": tile.id,
        position: _SceneBuilder.position(tile.x - origin.x, tile.h - 0.5, tile.z - origin.z),
        material: _SceneBuilder.material(turns ? colours.turningBlock : colours.block)
      });
      EntityFactory.create(block, "a-box", {
        position: "0 0.51 0",
        width: 0.78,
        depth: 0.78,
        height: 0.02,
        material: _SceneBuilder.material(turns ? colours.turningPath : colours.path)
      });
      return block;
    }
    /** Four steps climbing from height h-1 to h, towards the stairs' direction. */
    addStairs(tile, parent, origin, turns) {
      const stairs = EntityFactory.create(parent, "a-entity", {
        class: "tile",
        "data-tile": tile.id,
        position: _SceneBuilder.position(tile.x - origin.x, tile.h - 1, tile.z - origin.z)
      });
      const alongX = tile.dir?.alongX ?? true;
      const sign = (tile.dir?.dx ?? 0) + (tile.dir?.dz ?? 0);
      for (let i = 0; i < 4; i++) {
        const height = (i + 1) * 0.25;
        const offset = sign * (-0.375 + i * 0.25);
        EntityFactory.create(stairs, "a-box", {
          position: alongX ? _SceneBuilder.position(offset, height / 2, 0) : _SceneBuilder.position(0, height / 2, offset),
          width: alongX ? 0.25 : 1,
          depth: alongX ? 1 : 0.25,
          height,
          material: _SceneBuilder.material(turns ? _SceneBuilder.COLOURS.turningBlock : _SceneBuilder.COLOURS.stairs)
        });
      }
      return stairs;
    }
    /** A pillar from the ground (y = 0) up to the bottom of a raised tile. */
    addPillar(tile, parent, origin, turns) {
      const top = tile.h - 1;
      if (top <= 0) return;
      EntityFactory.create(parent, "a-box", {
        position: _SceneBuilder.position(tile.x - origin.x, top / 2, tile.z - origin.z),
        width: 0.62,
        depth: 0.62,
        height: top,
        material: _SceneBuilder.material(turns ? _SceneBuilder.COLOURS.turningPillar : _SceneBuilder.COLOURS.pillar)
      });
    }
    /**
     * The wheel that turns a part of the level: a big toothed disc on the ground around the foot of the hub's
     * pillar, wide enough to show from every view. It is inside the part's entity, so it turns with it. It
     * gently glows on and off, to show it can be clicked. Clicks on it carry the rotator's number.
     */
    addWheel(group, hub, index) {
      const colours = _SceneBuilder.COLOURS;
      const wheel = EntityFactory.create(group, "a-cylinder", {
        class: "tile",
        "data-rotator": index,
        position: _SceneBuilder.position(0, 0.06, 0),
        radius: 1.1,
        height: 0.12,
        "segments-radial": 32,
        material: `${_SceneBuilder.material(colours.wheel)}; emissive: ${colours.wheel}; emissiveIntensity: 0`,
        animation: "property: material.emissiveIntensity; from: 0; to: 0.6; dir: alternate; loop: true; dur: 900; easing: easeInOutSine"
      });
      for (let i = 0; i < 12; i++) {
        const angle = i * Math.PI / 6;
        EntityFactory.create(wheel, "a-box", {
          position: _SceneBuilder.position(Math.cos(angle) * 1.16, 0, Math.sin(angle) * 1.16),
          rotation: _SceneBuilder.position(0, -angle * 180 / Math.PI, 0),
          width: 0.2,
          height: 0.12,
          depth: 0.2,
          material: _SceneBuilder.material(colours.wheel)
        });
      }
      EntityFactory.create(wheel, "a-cylinder", {
        radius: 0.5,
        height: 0.16,
        material: _SceneBuilder.material(colours.wheelCap)
      });
      return wheel;
    }
    /** The goal: a slowly spinning gem hovering over the goal tile. */
    addGoal(at) {
      const colour = _SceneBuilder.COLOURS.goal;
      return EntityFactory.create(this.parent, "a-entity", {
        position: _SceneBuilder.position(at.x, at.y + 0.55, at.z),
        geometry: "primitive: octahedron; radius: 0.22",
        material: `${_SceneBuilder.material(colour)}; emissive: ${colour}; emissiveIntensity: 0.35`,
        animation: "property: rotation; to: 0 360 0; loop: true; dur: 5000; easing: linear",
        animation__bob: `property: position; to: ${_SceneBuilder.position(at.x, at.y + 0.7, at.z)}; dir: alternate; loop: true; dur: 1400; easing: easeInOutSine`
      });
    }
    /**
     * The character. Its origin is at its feet, so it stands on a tile's walk point. Its first child holds all
     * the visible parts, which the Walker bobs up and down.
     */
    addCharacter(at) {
      const colours = _SceneBuilder.COLOURS;
      const character = EntityFactory.create(this.parent, "a-entity", {
        id: "character",
        position: _SceneBuilder.position(at.x, at.y, at.z)
      });
      const body = EntityFactory.create(character, "a-entity");
      EntityFactory.create(body, "a-cone", {
        position: "0 0.22 0",
        "radius-bottom": 0.17,
        "radius-top": 0.07,
        height: 0.44,
        material: _SceneBuilder.material(colours.body)
      });
      EntityFactory.create(body, "a-sphere", {
        position: "0 0.53 0",
        radius: 0.13,
        material: _SceneBuilder.material(colours.head)
      });
      EntityFactory.create(body, "a-sphere", {
        position: "0.12 0.25 0.16",
        radius: 0.05,
        material: `color: ${colours.lantern}; emissive: ${colours.lantern}; emissiveIntensity: 0.8`
      });
      return character;
    }
  };

  // src/ui/Hud.ts
  var Hud = class _Hud {
    statusEl = _Hud.element("status");
    nextLevelButton = _Hud.element("next-level");
    levelList = _Hud.element("level-list");
    cogHint = _Hud.element("cog-hint");
    graphCheckbox = _Hud.element("show-graph");
    gameComplete = _Hud.element("game-complete");
    levelButtons = [];
    /** The element that holds all the HTML, for the WebXR DOM overlay. */
    overlay = _Hud.element("overlay");
    static element(id) {
      const el = document.getElementById(id);
      if (!el) throw new Error(`public/index.html has no element with id "${id}"`);
      return el;
    }
    /**
     * Shows a message in the info panel, in up to two lines: a "\n" in the text starts the second line, so
     * each sentence can have a line of its own. `highlight` colours it, for "the paths line up".
     */
    showStatus(text, highlight) {
      if (this.statusEl.textContent !== text) this.statusEl.textContent = text;
      this.statusEl.classList.toggle("highlight", highlight);
    }
    /**
     * Shows the "next level" button with this label, or hides it with null. Hidden, it still keeps its
     * space, so the other buttons never move.
     */
    showNextLevel(label) {
      this.nextLevelButton.classList.toggle("unavailable", label === null);
      if (label !== null) this.nextLevelButton.textContent = label;
    }
    /**
     * Adds a numbered button to the controls panel for each level, given the levels' names. Clicking one
     * calls `onPick` with its index (0 for level 1).
     */
    showLevelList(names, onPick) {
      this.levelButtons.forEach((button) => button.remove());
      this.levelButtons = names.map((name, index) => {
        const button = document.createElement("button");
        button.textContent = String(index + 1);
        button.title = `Level ${index + 1}: ${name}`;
        button.addEventListener("click", () => onPick(index));
        this.levelList.appendChild(button);
        return button;
      });
    }
    /** Marks the button of the level being played. */
    markLevel(index) {
      this.levelButtons.forEach((button, i) => button.classList.toggle("current", i === index));
    }
    /** Shows a tip under the status (for a level with a turning part), or hides it with null. */
    showTip(text) {
      this.cogHint.hidden = text === null;
      this.cogHint.textContent = text ?? "";
    }
    /** Ticks or clears the Show graph checkbox (for the G key). */
    showGraphOn(on) {
      this.graphCheckbox.checked = on;
    }
    /** Calls `handler` with the new state whenever the player ticks or clears the Show graph checkbox. */
    onGraphToggle(handler) {
      this.graphCheckbox.addEventListener("change", () => handler(this.graphCheckbox.checked));
    }
    /** Shows or hides the "Game Complete" message in the middle of the screen. */
    showGameComplete(show) {
      this.gameComplete.hidden = !show;
    }
    /** Calls `handler` when the button with this id is clicked. */
    onButton(id, handler) {
      _Hud.element(id).addEventListener("click", handler);
    }
    /** Shows the controls for the current mode: on screen, in VR, or in AR. */
    setMode(inXR, inAR) {
      document.body.classList.toggle("in-xr", inXR);
      document.body.classList.toggle("in-ar", inAR);
    }
  };

  // src/game/ScreenInput.ts
  var ScreenInput = class _ScreenInput {
    constructor(canvas, rig, isActive, onClick) {
      this.canvas = canvas;
      this.rig = rig;
      this.isActive = isActive;
      this.onClick = onClick;
      canvas.addEventListener("pointerdown", this.onPointerDown);
      canvas.addEventListener("pointermove", this.onPointerMove);
      canvas.addEventListener("pointerup", this.onPointerUp);
      document.addEventListener("keydown", this.onKeyDown);
    }
    canvas;
    rig;
    isActive;
    onClick;
    /** A pointer that moves less than this many pixels between press and release is a click, not a drag. */
    static CLICK_SLOP = 6;
    downX = 0;
    downY = 0;
    pressed = false;
    dragging = false;
    onPointerDown = (event) => {
      if (!this.isActive()) return;
      this.downX = event.clientX;
      this.downY = event.clientY;
      this.pressed = true;
      this.dragging = false;
      this.canvas.setPointerCapture(event.pointerId);
    };
    onPointerMove = (event) => {
      if (!this.pressed) return;
      const dx = event.clientX - this.downX;
      if (!this.dragging && Math.hypot(dx, event.clientY - this.downY) > _ScreenInput.CLICK_SLOP) {
        this.dragging = true;
        this.rig.startDrag();
      }
      if (this.dragging) this.rig.drag(dx);
    };
    onPointerUp = (event) => {
      if (!this.pressed) return;
      this.pressed = false;
      if (this.dragging) this.rig.endDrag();
      else this.onClick(event.clientX, event.clientY);
    };
    onKeyDown = (event) => {
      if (!this.isActive()) return;
      if (event.key === "q" || event.key === "ArrowLeft") this.rig.turn(-1);
      if (event.key === "e" || event.key === "ArrowRight") this.rig.turn(1);
    };
  };

  // src/game/XrSupport.ts
  var XrSupport = class _XrSupport {
    constructor(scene, world, hud, onModeChange) {
      this.scene = scene;
      this.world = world;
      scene.addEventListener("enter-vr", () => {
        hud.setMode(true, this.inAR);
        world.object3D.scale.setScalar(_XrSupport.SCALE);
        world.object3D.position.set(0, 1, -0.6);
        this.setPlacing(true);
        onModeChange();
      });
      scene.addEventListener("exit-vr", () => {
        hud.setMode(false, false);
        world.object3D.scale.setScalar(1);
        world.object3D.position.set(0, 0, 0);
        world.object3D.quaternion.identity();
        onModeChange();
      });
      scene.addEventListener("ar-hit-test-select", () => {
        this.placed = true;
        setTimeout(() => this.scene.setAttribute("ar-hit-test", "enabled", false));
      });
      hud.onButton("place-again", () => this.setPlacing(true));
      hud.overlay.addEventListener("beforexrselect", (event) => event.preventDefault());
    }
    scene;
    world;
    /** The diorama's size: this many metres per tile. */
    static SCALE = 0.06;
    /** How close (in degrees) you must be to looking along a view for its illusions to work. */
    static VIEW_TOLERANCE = 12;
    /** In AR, true once the diorama has been placed on a surface. */
    placed = false;
    /** True in VR or AR. */
    get active() {
      return this.scene.is("vr-mode") || this.scene.is("ar-mode");
    }
    get inAR() {
      return this.scene.is("ar-mode");
    }
    /** True in AR until the diorama has been placed. */
    get waitingToPlace() {
      return this.inAR && !this.placed;
    }
    /** True when a selected tile should walk the character (not when a tap is placing the diorama). */
    get acceptsTileClicks() {
      return this.active && !this.waitingToPlace;
    }
    /**
     * In a headset the view is wherever you are standing. This finds the direction from the middle of the
     * level to your head, in the level's own coordinates, and checks whether it is close to one of the four
     * view directions. It is never pixel-perfect (each eye has real perspective), so close is enough.
     */
    viewFrom(levelEl, centre) {
      const head = new THREE.Vector3();
      this.scene.camera.getWorldPosition(head);
      levelEl.object3D.worldToLocal(head);
      head.sub(new THREE.Vector3(centre.x, centre.y, centre.z)).normalize();
      for (let view = 0; view < View.COUNT; view++) {
        const d = View.direction(view);
        const towards = new THREE.Vector3(d.x, d.y, d.z).normalize();
        if (THREE.MathUtils.radToDeg(head.angleTo(towards)) < _XrSupport.VIEW_TOLERANCE) return view;
      }
      return null;
    }
    setPlacing(placing) {
      this.placed = !placing;
      this.scene.setAttribute("ar-hit-test", "enabled", placing);
    }
  };

  // src/game/Game.ts
  var Game = class extends Behaviour {
    scene = this.el;
    levelEl = document.querySelector("#level");
    rig = SnapRotate.on(document.querySelector("#rig"), "snap-rotate");
    camera = OrthoCamera.on(document.querySelector("#camera"), "ortho-camera");
    hud = new Hud();
    fireworkSound = new FireworkSound();
    xr;
    /** Every level, in the order they are played. Empty until start() is called. */
    levels = [];
    // The level being played, and everything made from it. loadLevel() sets them all.
    levelIndex = 0;
    level;
    graph;
    built;
    walker;
    centre;
    /** The tile the character last stood in the middle of. */
    currentTile = "";
    won = false;
    /** True while a part of the level is turning. */
    turning = false;
    /** The drawing of the path graph, and whether the player has asked to see it. */
    graphView = null;
    showGraph = false;
    /** The celebration when the gem is reached, while it is going off. */
    fireworks = null;
    message = "";
    messageUntil = 0;
    constructor(el) {
      super(el);
      this.xr = new XrSupport(this.scene, document.querySelector("#world"), this.hud, () => {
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
    start(levelData) {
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
    toggleGraph() {
      this.showGraph = !this.showGraph;
      this.hud.showGraphOn(this.showGraph);
    }
    /** Removes the current level's entities (if any), and builds level `index` in their place. */
    loadLevel(index) {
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
      for (const tileEl of this.built.tiles.values()) {
        tileEl.addEventListener("click", () => {
          if (this.xr.acceptsTileClicks && tileEl.dataset.tile) this.goTo(tileEl.dataset.tile);
        });
      }
      this.built.wheels.forEach((wheel, index2) => {
        wheel.addEventListener("click", () => {
          if (this.xr.acceptsTileClicks) this.turnRotator(index2);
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
        this.level.rotators.length > 0 ? "Click a blue cog to turn its bridge." : null
      );
    }
    /**
     * Centres the level under the camera on screen. In VR and AR its base sits on #world's origin instead,
     * so the diorama stands on the surface it is placed on.
     */
    positionLevel() {
      if (!this.started) return;
      this.levelEl.object3D.position.set(-this.centre.x, this.xr.active ? 0 : -this.centre.y, -this.centre.z);
    }
    /** Plans a path to a tile from where the character is (or is about to be), and sets off. */
    goTo(tileId) {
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
    turnRotator(index) {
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
    arrive(tileId) {
      this.currentTile = tileId;
      if (!this.walker.walking) this.built.showMarkerAt(null);
      if (tileId === this.level.goal && !this.won) {
        this.won = true;
        this.built.celebrateGoal();
        this.fireworks = new Fireworks(this.levelEl.object3D, this.level.tile(tileId).walkPoint(), this.fireworkSound);
        if (this.isLastLevel()) this.hud.showGameComplete(true);
        else this.hud.showNextLevel("Next level");
      }
    }
    /** An illusion jump only works if the view still lines the two tiles up. */
    canJump(move) {
      if (this.currentView() === move.view) return true;
      this.built.showMarkerAt(null);
      this.say("The view changed, and the path broke.");
      return false;
    }
    /** The view (0-3) the level is seen from now, or null if it isn't lined up with any of them. */
    currentView() {
      return this.xr.active ? this.xr.viewFrom(this.levelEl, this.centre) : this.rig.view;
    }
    /** On screen: casts a ray from the camera through the pointer, and walks to the first tile it hits. */
    clickAt(clientX, clientY) {
      if (!this.started) return;
      const rect = this.scene.canvas.getBoundingClientRect();
      const pointer = new THREE.Vector2(
        (clientX - rect.left) / rect.width * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(pointer, this.scene.camera);
      const targets = [...this.built.tiles.values(), ...this.built.wheels].map((el) => el.object3D);
      const hit = raycaster.intersectObjects(targets, true)[0];
      for (let object = hit?.object ?? null; object; object = object.parent) {
        const data = object.el?.dataset;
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
    say(message, ms = 2500) {
      this.message = message;
      this.messageUntil = performance.now() + ms;
    }
    tick(time, dt) {
      if (!this.started) return;
      this.walker.tick(time, dt);
      this.fireworks?.tick(dt);
      if (this.fireworks?.finished) this.fireworks = null;
      const view = this.currentView();
      const illusionOpen = this.level.activeIllusions.some((edge) => edge.view === view);
      if (this.showGraph && !this.turning) this.graphView?.show(this.level, this.graph, view);
      else this.graphView?.hide();
      this.hud.showStatus(this.statusText(illusionOpen), illusionOpen || this.won);
    }
    /** False until start() has been given the levels (and stays false if one isn't valid). */
    get started() {
      return this.levels.length > 0;
    }
    isLastLevel() {
      return this.levelIndex === this.levels.length - 1;
    }
    /** The status line for now: one sentence per line (see Hud.showStatus). */
    statusText(illusionOpen) {
      if (performance.now() < this.messageUntil) return this.message;
      if (this.won) {
        return this.isLastLevel() ? "Game complete!\nYou finished every level." : "You reached the gem!";
      }
      if (this.xr.waitingToPlace) return "Point at a table or the floor.\nTap to place the level.";
      if (illusionOpen) return "The paths line up from here.\nA new way is open.";
      const first = this.xr.active ? "Select a tile to walk there." : "Click a tile to walk there.";
      return `${first}
${this.goalHint()}`;
    }
    /** What to try, for this level: turn the view, turn its bridges, or both. */
    goalHint() {
      const bridges = this.level.rotators.length > 1 ? "bridges" : "bridge";
      const view = this.xr.active ? "Walk round the level" : "Turn the view";
      if (this.level.rotators.length === 0) return `${view} to find a way to the gem.`;
      if (this.level.illusions.length === 0) return `Turn the ${bridges} to find a way to the gem.`;
      return this.xr.active ? `Turn the ${bridges} and walk round.` : `Turn the ${bridges} and the view.`;
    }
  };

  // src/main.ts
  var LEVELS = [level1_default, level2_default, level3_default, level4_default, level5_default, level6_default, level7_default];
  OrthoCamera.register("ortho-camera", ["camera"]);
  SnapRotate.register("snap-rotate");
  Game.register("game");
  document.addEventListener("DOMContentLoaded", () => {
    const scene = document.querySelector("a-scene");
    const start = () => Game.on(scene, "game").start(LEVELS);
    if (scene.hasLoaded) start();
    else scene.addEventListener("loaded", start, { once: true });
  });
})();

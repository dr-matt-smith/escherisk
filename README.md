# Escherisk - an A-Frame + TypeScript prototype

**Play it at https://dr-matt-smith.github.io/escherisk/** (VR and AR work there too, as it is served over HTTPS).

Escherisk was created in [Celbridge](https://www.celbridge.org/), which can be used to edit the code and
the level data, and to build the HTML/JS web distribution in `dist/`. Open this folder as a Celbridge
project to work on it. Celbridge can be downloaded from https://www.celbridge.org/download/.

A proof of concept for an isometric, point-and-click puzzle game built on impossible geometry, made with
A-Frame and TypeScript. It runs in three ways:

- **on screen**: an orthographic (isometric) view. Click a tile and the character walks there. Turn the
  view in 90 degree steps by dragging, with **Q** / **E** or the arrow keys, or with the buttons.
- **in VR** (e.g. a Quest): the level is a small diorama in front of you. Point a controller at a tile and
  pull the trigger.
- **in AR** (e.g. Chrome on Android, or a Quest in passthrough): tap a real surface to put the diorama on
  it, then tap tiles to walk. "Place again" moves it.


## Screenshots

| | |
|---|---|
| ![Level 1: a low path that climbs to a dead end, and the gem on a high platform](screenshots/level1.png) | ![Level 4: a blue-green bridge on a cog, which the player turns to make a path](screenshots/level4.png) |
| **Level 1: One view.** Turn the view until the paths line up. | **Level 4: The turning bridge.** Click the blue cog to turn the bridge. |
| ![Level 6 with Show graph on: a line for every link the character can walk along](screenshots/level6-graph.png) | ![Level 7: two turning bridges at different heights](screenshots/level7.png) |
| **Level 6: Two cogs**, with Show graph on: a line for every link. | **Level 7: Cogs at two heights.** Two bridges and an illusion. |

## The levels

- **Level 1: One view.** The low path climbs some stairs to a dead end. Far away, a high platform holds
  the gem. Turn the view until the dead end and the high platform line up on screen, and they *are*
  connected: the character walks straight across. Turn the view back and the character is stranded on
  the far platform.
- **Level 2: Two views.** Two illusions, each from a different view. From one view the low path joins a
  tall tower. From another, the top of the tower joins a platform far *below* it. No single view opens
  both, so the player walks part of the way, turns the view, and walks on.

- **Level 3: The long climb.** Two flights of stairs lead up to a balcony. From view 1 its end joins a
  high platform two levels above it.
- **Level 4: The turning bridge.** A blue-green bridge turns on a cog. Click the cog and the
  bridge makes a quarter turn. Turn it once to step onto it from the start, walk to its middle, then turn
  it again to reach the stairs up to the gem. It won't turn while you stand on one of its ends, or while
  you are walking.
- **Level 5: A turn for the better.** The bridge already joins the start to its hub, and the gem sits on a
  high platform far out of reach. Turning the bridge east leads to a dead end; turning it south seems to
  lead nowhere at all. But once it points south, from view 0 its end lines up with the high platform, and
  the character can walk across. The illusion only exists while the bridge points that way.
- **Level 6: Two cogs.** Two one-armed bridges, each on a cog of its own. Turn the first to get onto it
  and walk to its hub. From there, turn both bridges until their arms meet in the middle, and cross to
  the second hub. The stairs to the south look like the way on, but lead nowhere: the gem is on a high
  platform that only joins the second bridge from view 2, while that bridge points north.
- **Level 7: Cogs at two heights.** Two one-armed bridges again, but the second is two levels higher than
  the first, so they can never truly meet. Turn the low bridge east and the high one west, and from view 1
  the end of one seems to touch the end of the other: the two look like one long bridge. Cross there, then
  turn the high bridge round to the stairs up to the gem. The platform south of the low bridge is a dead
  end.

When the character reaches the gem, it shimmers in new colours and a firework bursts over it, with a bang
and a crackle. The "Next level" button appears then, glowing and pulsing. After the last
level there is no next one: "Game Complete" shows in the middle of the screen instead.
"Reset" starts the current level again. The numbered buttons above "Turn left" jump to any level at any
time, as this is a proof of concept (hover over one for the level's name). The info panel keeps to two
lines, one sentence on each.

## Seeing the graph

The "Show graph" checkbox (or the **G** key) draws the graph the character finds paths on, over the level: a dot on
every tile and a rod for every link. Ordinary links are blue-green. An illusion link is a long, faint grey
rod while it is closed, because in 3D it spans the gap between its two tiles. Turn to its view and it turns
orange, and looks as short as any other link: the illusion, made visible. While a bridge turns the graph
hides, and it comes back with the new links once the bridge stops (`src/scene/GraphView.ts`).

## Level files

Each level is a JSON file in `src/data/`. `src/main.ts` imports the files and lists them in `LEVELS`,
in the order they are played. To add a level, write a file, import it in `main.ts`, and add it to the
list. `src/model/LevelJson.ts`
describes the format. Positions are `[x, h, z]`, where `h` is the height of the tile's walkable top:

```json
{
  "name": "One view",
  "startView": 1,
  "start": [0, 1, 0],
  "goal": [6, 3, 3],
  "tiles": [
    { "at": [0, 1, 0] },
    { "at": [3, 2, -2], "stairs": "+x" }
  ],
  "illusions": [
    { "a": [4, 2, 0], "b": [5, 3, 2], "view": 0 }
  ]
}
```

Because `main.ts` imports them, the level files are built into `dist/app.js`, so the page still works
opened straight from the disk. If a level is broken (a missing field, a position that isn't `[x, h, z]`,
a start, goal or illusion with no tile there, a turning part that would hit another tile), the info panel
says which level and what is wrong. The tests check the level files too, so
list a new file in `tests/TestLevels.ts` as well.

A level can also have parts that turn, listed under `"rotators"` (level 4 has one). Each has a `hub`, the
floor tile in the middle, and `arms`, the tiles fixed to it, which swing round the hub a quarter turn at
a time. All of them are tiles in the `"tiles"` list too:

```json
"rotators": [
  { "hub": [0, 2, 0], "arms": [[0, 2, -1], [0, 2, 1]] }
]
```

## How a turning part works

A `Level` never changes. Turning a part makes a new `Level` (`Level.turned()`), with the arm tiles in their
new places, and the game finds paths on that one, so the pathfinding needs no changes at all. On screen,
`SceneBuilder` puts the part's tiles and its wheel inside one entity on the hub, and turning that entity
by 90 degrees turns them all. `Level.turned()` turns the tiles the same way three.js does, so the model and
the picture always agree. The level check makes sure a part never carries the start or the goal, and never
swings into another tile. Two turning parts may never be able to reach the same place, whichever way each
is turned.

An end of an illusion may name a place that a turning arm only reaches after a turn, as in level 5. The
illusion then only works while the arm is there (`Level.activeIllusions`): it appears when the arm swings
into place, and goes again when the arm swings away. The tests check every illusion in every way each
level can be turned: each must line up whenever both its tiles are in place, and nothing may hide the path.

## How the illusion works

An orthographic camera has no perspective: two points that differ only by a step along the viewing
direction land on exactly the same pixel. From view 0 the camera looks along (1, 1, 1), so a tile at
(5, 3, 2) appears exactly where a tile at (4, 2, 1) would be, right next to the dead end at (4, 2, 0).

The game uses this in three places:

1. **The level file** (e.g. `src/data/level1.json`) lists an *illusion edge* between the two tiles, and the view it needs.
2. **Pathfinding** (`src/model/NavGraph.ts`) is a breadth-first search over a graph of tiles. Ordinary links
   always work. An illusion link only counts while the camera is resting on its view.
3. **Walking** crosses an illusion edge by walking to the seam where the tiles appear to meet, then jumping
   instantly along the viewing direction to the matching spot on the far tile. On screen the jump moves
   nothing at all.

The tests check every level's design: each illusion edge really lines up, no level can be finished
without an illusion, and from each illusion's view no block hides any of the path. That last check
(`src/model/VisibilityChecker.ts`) caught a first draft of level 2 whose tower hid the character.

Lining up on screen is not enough: the depth order has to agree with what the player sees. If the far
tile appears on the camera's side of the near tile, it must be higher (nearer the camera), so it is
drawn over the near tile's side face. If it appears on the far side, it must be lower, so the near
tile's top covers it. Break the rule and the near tile's block is drawn over the far tile, and the
height difference shows. A first draft of level 2 did exactly that. `IllusionEdge.isDrawnInFront()`
now checks it for every illusion.

In VR and AR there is no orthographic camera, because each eye needs real perspective. Instead the game
works out which way you are looking at the diorama, and opens the illusion when you are within 12 degrees
of the right view. It is never pixel-perfect in a headset, which is a good discussion point: the trick
belongs to the flat screen.

## Paths: a graph, not a navmesh

The level is made of whole tiles, so a graph of tiles is all the pathfinding it needs, and it is built
automatically: floor tiles side by side at the same height are linked, and so are the floor tiles at
either end of some stairs. A navmesh (e.g. recast-navigation-js) suits continuous terrain. It also works
in real 3D space, which the illusion deliberately ignores.

## Walking up stairs

Walking in a straight line from a floor tile to the middle of some stairs would cut through the corners
of the steps. So a step onto, along or off stairs follows the steps instead (`stepMoves()` in
`src/model/NavGraph.ts`): level along each step, then a short hop at each step's edge that reaches the
higher step's height right at the edge. A test samples every step between neighbouring tiles in every
level, and checks the character's feet never go below the surface.

## The camera

The camera is a child of a rig (`src/components/SnapRotate.ts`). Turning the rig swings the camera around
the level, and it always eases to rest on one of four views. Each level is zoomed to fit: `ViewFraming` works out how far
the level reaches across and up the screen from every view, and `OrthoCamera.frame()` zooms to that,
so taller levels are shown from further out.

## Files

The code follows Java conventions: one class or interface per file, each file named after its class
(`UpperCamelCase.ts`), and the files grouped into lowercase "package" folders. The one exception is
`src/main.ts`, the start script, which is not a class.

| Folder / file | What it holds |
|---|---|
| `public/index.html` | The A-Frame scene (lights, the camera rig, WebXR settings, controllers) and the HTML panels |
| `src/main.ts` | The start script: registers the A-Frame components, imports the level files, and starts the game with them |
| `src/data/` | The level files, `level1.json` to `level7.json` |
| `src/model/` | The game's data and logic, with no A-Frame or three.js, so the tests run in plain Node: `Vec3`, `Direction`, `View`, `Tile`, `IllusionEdge`, `Level`, `LevelJson` (the level file format), `Rotator` and `RotatorJson` (turning parts), `Link`, `Move`, `NavGraph` (the tile graph and breadth-first search), `Box` and `VisibilityChecker` (the level-design check) |
| `src/aframe/` | Minimal types for A-Frame (`Entity`, `Scene`, `RawComponent`, `AFrameGlobal`), `Behaviour` (write a component as a typed class, then `MyClass.register("my-name")`) and `EntityFactory` |
| `src/components/` | The A-Frame components: `OrthoCamera` (orthographic on screen, perspective in a headset), `SnapRotate` (turns the rig in 90 degree steps) and `Walker` (moves the character) |
| `src/scene/` | `SceneBuilder` makes a level's blocks, pillars, stairs, gem and character from A-Frame primitives, and returns a `BuiltLevel`. `GraphView` draws the path graph. `Fireworks` and `FireworkBurst` make the celebration at the gem: bursts of sparks, each burst one three.js `InstancedMesh` |
| `src/game/` | `Game` (levels, walking, which view is showing), `ScreenInput` (mouse, touch and keys) and `XrSupport` (VR and AR) |
| `src/audio/` | `FireworkSound`: the bang of each firework burst, made with the Web Audio API, so there are no sound files to load |
| `src/ui/` | `Hud`: the HTML panels, including the level buttons and the cog tip |
| `tests/` | `View.test.ts`, `NavGraph.test.ts`, `ViewFraming.test.ts`, `LevelJson.test.ts` (reading level files), `Rotator.test.ts` (turning parts, and levels 4 to 7), and `Levels.test.ts`, which checks every level's design. `TestLevels.ts` gives the tests the level files, and `LevelSolver.ts` solves a level the way a player would (walking, turning the view and turning bridges), so the tests check every level can be finished |

A-Frame loads from its CDN in `index.html`, and puts `AFRAME` and `THREE` on the page. The TypeScript code
imports only *types* for three.js (`@types/three`, matching the three.js version inside A-Frame 1.8), so
`dist/app.js` stays small.

## Running it

It needs [Node.js](https://nodejs.org) 24 or later, and nothing else: `npm install` fetches the tools
(TypeScript, esbuild to bundle, tsx to run TypeScript, and the three.js types) into `node_modules/`.

Open this folder in Celbridge. The console runs `npm install` and then `npm run dev` by itself: it builds
`src/` and `public/` into `dist/`, runs the tests (report in `test_output/index.html`), and rebuilds on
every save. Without Celbridge, run the same commands in a terminal:

```bash
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Build, test, and rebuild and retest on every save |
| `npm run build` | Build into `dist/` and test, once |
| `npm test` | Type check and run the tests, once |
| `npm run check` | Type check `src/` and `tests/` |
| `npm run serve` | Serve `dist/` at http://localhost:8000 |

`build.ts` does the building, `tools/test_report.ts` runs the tests with Node's own test runner
(`node:test`) and writes the report, and `tools/serve.ts` is the web server. `tsconfig.json` holds the
type checker's settings.

**On screen**, open `dist/index.html` in a browser. It needs the internet, for A-Frame.

**In VR or AR**, WebXR only runs on a secure page: `https://`, or `http://localhost`. Opening the file
itself is not enough. Run:

```bash
npm run serve
```

Then:

- **On this computer**: open http://localhost:8000. Desktop browsers have no AR. The
  [Immersive Web Emulator](https://github.com/meta-quest/immersive-web-emulator) browser extension can fake
  a headset for testing.
- **On an Android phone or a Quest, over USB**: with developer mode on, run
  `adb reverse tcp:8000 tcp:8000`, then open http://localhost:8000 on the device. The device treats it as
  its own localhost, so it counts as secure, with no certificates needed.
- **Anywhere else**: put `dist/` on any HTTPS host, such as GitHub Pages.

AR on a phone needs Chrome on Android with ARCore. Safari on iPhone does not support WebXR.

## Licence

MIT. See [LICENSE](LICENSE).

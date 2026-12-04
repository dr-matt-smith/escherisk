// Builds the project, then tests it:
//   1. type checks src/ and tests/
//   2. bundles src/main.ts + everything it imports -> dist/app.js   (ONE plain script, no server needed)
//   3. copies public/**/*                           -> dist/**/*    (HTML, CSS, images, as-is)
//   4. removes anything in dist/ that no longer comes from public/
//   5. runs every test in tests/ and writes a readable report to test_output/
//
// Run once:                         npm run build
// Rebuild and retest on every save: npm run dev   (terminal.console starts this for you)
//
// You never need to edit this file.

import * as esbuild from "esbuild";
import { existsSync, statSync, watch as watchFolder } from "node:fs";
import { copyFile, mkdir, readdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runTests, typeCheck } from "./tools/test_report.ts";

const ROOT_DIR = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(ROOT_DIR, "public");
const DIST_DIR = join(ROOT_DIR, "dist");
const WATCHED_DIRS = ["src", "public", "tests"];

// Copies every file under public/ (HTML, CSS, images, ...) as-is. Returns how many were copied.
async function copyFolder(from: string, to: string): Promise<number> {
  let copied = 0;
  await mkdir(to, { recursive: true });
  for (const entry of await readdir(from, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      copied += await copyFolder(join(from, entry.name), join(to, entry.name));
    } else if (entry.name !== ".DS_Store" && !entry.name.endsWith(".cel")) { // .cel = Celbridge editor settings
      await copyFile(join(from, entry.name), join(to, entry.name));
      copied++;
    }
  }
  return copied;
}

// Removes anything in dist/ that no longer comes from public/ (e.g. a deleted image).
async function removeOldFiles(dist: string, from: string, prefix = ""): Promise<void> {
  for (const entry of await readdir(dist, { withFileTypes: true })) {
    if (prefix + entry.name === "app.js" || entry.name === ".DS_Store") continue;
    const name = entry.name + (entry.isDirectory() ? "/" : "");
    if (!existsSync(join(from, entry.name))) {
      await rm(join(dist, entry.name), { recursive: true, force: true });
      console.log(`Removed dist/${prefix}${name} (no longer in public/)`);
    } else if (entry.isDirectory()) {
      await removeOldFiles(join(dist, entry.name), join(from, entry.name), prefix + name);
    }
  }
}

// Bundles src/main.ts, and every file it imports, into dist/app.js. Returns true if it worked.
async function bundle(): Promise<boolean> {
  try {
    await esbuild.build({
      absWorkingDir: ROOT_DIR,
      entryPoints: ["src/main.ts"],
      outfile: "dist/app.js",
      bundle: true,
      // iife makes a plain <script>, so dist/index.html works opened straight from the disk.
      format: "iife",
      platform: "browser",
      target: "es2022",
      logLevel: "silent",
    });
    return true;
  } catch (error) {
    const errors = (error as esbuild.BuildFailure).errors;
    if (errors) {
      const text = await esbuild.formatMessages(errors, { kind: "error", color: false });
      console.log(text.join(""));
    } else {
      console.log(error);
    }
    return false;
  }
}

async function build(): Promise<void> {
  const started = performance.now();
  console.log(`\n=== Build started at ${new Date().toLocaleTimeString()} ===`);

  // dist/ is updated in place (not deleted and recreated), so a preview that has dist/index.html open
  // keeps working across rebuilds. Old files are cleaned up at the end instead (step 4).
  await mkdir(DIST_DIR, { recursive: true });

  // 1. Type check (bundling only strips the types, it doesn't check them).
  //    Errors are reported, but the page is still built so you can keep experimenting.
  const checked = await typeCheck(ROOT_DIR);
  if (!checked.ok) {
    console.log(checked.text);
    console.log("TypeScript found errors (see above) - the page was still built, but may not work");
  }

  // 2. Bundle src/main.ts into dist/app.js.
  if (await bundle()) {
    console.log("Built dist/app.js from src/main.ts (and the files it imports)");
  } else {
    console.log("The page could not be built (see above)");
  }

  // 3. Copy public/ into dist/.
  const copied = await copyFolder(PUBLIC_DIR, DIST_DIR);
  console.log(`Copied ${copied} file(s) from public/ to dist/`);

  // 4. Clean up dist/.
  await removeOldFiles(DIST_DIR, PUBLIC_DIR);

  const builtIn = ((performance.now() - started) / 1000).toFixed(1);
  console.log(`dist/ is up to date (${builtIn}s) - press refresh on the dist/index.html preview`);

  // 5. Test, and write test_output/index.html + test_output/summary.md.
  await runTests(ROOT_DIR, checked);
}

// Rebuilds whenever a file in src/, public/ or tests/ changes.
//
// Only ONE build ever runs at a time: a save during a build just means "build again once this one is
// done". Without that, a burst of saves would start several builds at once, each starting the type
// checker and the tests, until the computer grinds to a halt.
async function watch(): Promise<void> {
  let building = false;
  let changedDuringBuild = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function rebuild(): Promise<void> {
    if (building) {
      changedDuringBuild = true; // picked up when the current build finishes
      return;
    }
    building = true;
    do {
      changedDuringBuild = false;
      try {
        await build();
      } catch (error) {
        console.log(`The build failed: ${error instanceof Error ? error.message : error}`);
      }
    } while (changedDuringBuild);
    building = false;
    console.log("\nWatching src/, public/ and tests/ - save a file to rebuild and retest (Ctrl+C to stop)");
  }

  await rebuild();

  // One save often fires several events (and editors may write several files at once), so wait until
  // things have been quiet for a moment before building. Folders that don't exist (e.g. an empty folder
  // git didn't keep) are skipped.
  for (const dir of WATCHED_DIRS) {
    const path = join(ROOT_DIR, dir);
    if (!existsSync(path) || !statSync(path).isDirectory()) {
      console.log(`Not watching ${path} (folder not found)`);
      continue;
    }
    watchFolder(path, { recursive: true }, (_event, file) => {
      if (file?.endsWith(".DS_Store")) return;
      clearTimeout(timer);
      timer = setTimeout(rebuild, 300);
    });
  }
}

// "npm run dev" passes --watch.
if (process.argv.includes("--watch")) {
  await watch();
} else {
  await build();
}

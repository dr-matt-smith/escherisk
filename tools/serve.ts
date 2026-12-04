// Serves dist/ at http://localhost:8000, for VR and AR: WebXR only runs on a secure page, and
// http://localhost counts as secure where a file opened from the disk does not.
//
// Run:  npm run serve        (Ctrl+C to stop)
//
// You never need to edit this file.

import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT ?? 8000);
const DIST_DIR = join(dirname(dirname(fileURLToPath(import.meta.url))), "dist");

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

const server = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
  let file = normalize(join(DIST_DIR, path));
  // Never serve anything outside dist/.
  if (file !== DIST_DIR && !file.startsWith(DIST_DIR + sep)) {
    response.writeHead(403).end("Forbidden");
    return;
  }
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file)) {
    response.writeHead(404, { "content-type": "text/plain" }).end(`Not found: ${path}`);
    return;
  }
  response.writeHead(200, {
    "content-type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream",
    "cache-control": "no-store", // always the latest build
  });
  createReadStream(file).pipe(response);
});

server.listen(PORT, () => {
  console.log(`Serving dist/ at http://localhost:${PORT} (Ctrl+C to stop)`);
});

// Export the circuits exactly as the game builds them, then turn each into a .blend.
//   node scripts/export-preview.mjs [trackId ...]     (default: the eight redesigned circuits)
// Needs Playwright with Chromium, and Python with bpy (pip install bpy).
// Writes blender/previews/<name>_full.blend. Nothing here touches the game's assets.
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "vite";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

/** game preset id -> name in blender/manifest.json */
const CIRCUITS = {
  monte_azur: "monaco",
  monza_park: "monza",
  silver_moor: "silverstone",
  spa_francorchamps: "spa_francorchamps",
  sakura_alps: "suzuka",
  inter_hills: "interlagos",
  red_bull_ring: "red_bull_ring",
  marina_bay: "marina_bay",
};

const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CIRCUITS);
mkdirSync("blender/previews", { recursive: true });
const server = await createServer({ server: { port: 5188 }, logLevel: "error" });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
let failed = 0;
for (const id of ids) {
  const page = await browser.newPage();
  await page.route("**/blank.html", (r) => r.fulfill({ contentType: "text/html", body: "<html><body></body></html>" }));
  await page.goto(`${base}blank.html`);
  const data = await page.evaluate(async (trackId) => (await import("/scripts/previewScene.ts")).exportTrack(trackId), id);
  await page.close();
  const name = CIRCUITS[id] ?? id;
  const glb = `blender/previews/${name}.tmp.glb`;
  writeFileSync(glb, Buffer.from(data, "base64"));
  const out = `blender/previews/${name}_full.blend`;
  const run = spawnSync("python3", ["blender/import_preview.py", glb, out], { encoding: "utf8", maxBuffer: 1 << 26 });
  rmSync(glb);
  if (run.status !== 0) {
    failed++;
    console.error(`${name}: import failed\n${run.stderr}`);
  } else {
    console.log(run.stdout.split("\n").find((line) => line.startsWith(`${name}_full.blend:`)));
  }
}
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);

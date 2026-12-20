// Minimal headless DOM canvas stub so Three.js CanvasTexture decals build cleanly in Node
if (typeof globalThis.document === "undefined") {
  const noop = () => {};
  const makeCtx = () =>
    new Proxy(
      {
        measureText: (t: string) => ({ width: t.length * 8 }),
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
        getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      } as Record<string, unknown>,
      {
        get: (target, prop: string) => (prop in target ? target[prop] : noop),
        set: () => true,
      }
    );
  (globalThis as Record<string, unknown>).document = {
    createElement: (tag: string) =>
      tag === "canvas" ? { width: 256, height: 256, getContext: () => makeCtx() } : { style: {} },
  };
}

import path from "node:path";
import { runNascarValidation } from "../src/testing/NascarValidationSystem";

const root = path.resolve(process.cwd(), "public", "models", "tracks", "nascar");
const report = runNascarValidation(root);

console.log("NASCAR CIRCUIT VALIDATION");
for (const c of report.categories) {
  console.log(`${c.label}: ${c.passed}/${c.total} PASSED`);
  for (const e of c.errors) console.log(`  [ERROR] ${e}`);
}
console.log(`Total Tracks: ${report.total}`);
console.log(`Passed: ${report.passed}`);
console.log(`Failed: ${report.failed}`);
console.log(`Overall Status: ${report.status}`);

if (report.status !== "PASS") {
  process.exit(1);
}

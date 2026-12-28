import * as THREE from "three";
import type { CarTeamSpec } from "./CarCatalog";
import { carNo } from "./GtRoster";

// Same atlas as GtLivery: top view above, right and left sides below. Drawn in 1024 units at 2048px.
const S = 1024;
const cache = new Map<string, THREE.CanvasTexture>();
// Plain-text brand wordmarks, one per team (no logo artwork).
const WORDMARK: Record<CarTeamSpec["id"], string> = {
  rossa: "FERRARI", apex_rb: "PORSCHE", kannapolis: "CADILLAC", silver_arrow: "BMW M", detroit: "TOYOTA GR",
  grove: "PEUGEOT", enstone: "ALPINE", faenza: "LAMBORGHINI", hinwil: "ACURA", emerald: "ASTON MARTIN",
  papaya: "GENESIS",
};
const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

export function hyperLiveryTexture(spec: CarTeamSpec): THREE.CanvasTexture {
  const id = spec.id;
  const key = `${id}_${spec.carNumber}`;
  let tex = cache.get(key);
  if (tex) return tex;
  const canvas = Object.assign(document.createElement("canvas"), { width: 2048, height: 2048 });
  const g = canvas.getContext("2d")!;
  g.scale(2, 2);
  const second = hex(spec.secondaryHex);
  const X = (u: number) => ((u + 1) / 2) * S;
  const top = (v: number) => (1 - (0.5 + (v / 2 + 0.5) * 0.5)) * S;
  const poly = (fill: string, pts: number[][]) => {
    g.fillStyle = fill;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.fill();
  };
  const T = (fill: string, pts: number[][]) => poly(fill, pts.map(([u, v]) => [X(u), top(v)]));
  const both = (fill: string, pts: number[][]) => [1, -1].forEach((k) => T(fill, pts.map(([u, v]) => [u, v * k])));
  const label = carNo(spec);
  const plate = (x: number, y: number, w: number, h: number, angle = 0) => {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.fillStyle = "#ffffff";
    g.fillRect(-w / 2 - 5, -h / 2 - 5, w + 10, h + 10);
    g.fillStyle = "#d5001c";
    g.fillRect(-w / 2, -h / 2, w, h);
    g.fillStyle = "#ffffff";
    if (label === "1") {
      // A lone font "1" reads as a stripe at race distance, so draw it with a flag and a foot.
      g.beginPath();
      [[-0.06, -0.4], [0.13, -0.4], [0.13, 0.25], [0.3, 0.25], [0.3, 0.4], [-0.3, 0.4], [-0.3, 0.25],
        [-0.1, 0.25], [-0.1, -0.16], [-0.27, -0.08], [-0.27, -0.24]].forEach(([px, py], i) =>
        i ? g.lineTo(px * h, py * h) : g.moveTo(px * h, py * h));
      g.fill();
    } else {
      g.font = `900 ${h * 0.82}px system-ui, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(label, 0, h * 0.05, w * 0.9);
    }
    g.restore();
  };

  g.fillStyle = hex(spec.primaryHex);
  g.fillRect(0, 0, S, S);

  if (id === "rossa") T(second, [[-1, -0.1], [1, -0.1], [1, 0.1], [-1, 0.1]]);
  if (id === "apex_rb") { both(second, [[1, 0.25], [-0.2, 0.75], [-1, 0.75], [-1, 0.55], [-0.2, 0.55], [1, 0.1]]); both("#111216", [[0.6, 0.6], [-1, 1], [-1, 0.8]]); }
  if (id === "kannapolis") { both(second, [[0.9, 0.2], [-1, 0.2], [-1, 0.5], [0.2, 0.5]]); both("#d4a72c", [[0.95, 0.19], [-1, 0.19], [-1, 0.14], [0.95, 0.15]]); }
  if (id === "silver_arrow") ["#0066b1", "#14245c", "#e4002b"].forEach((c, i) => both(c, [[1, 0.15 + i * 0.1], [-0.3, 0.6 + i * 0.12], [-1, 0.6 + i * 0.12], [-1, 0.72 + i * 0.12], [-0.3, 0.72 + i * 0.12], [1, 0.25 + i * 0.1]]));
  if (id === "detroit") { both(second, [[1, 0.1], [0.2, 0.4], [-0.9, 0.4], [-0.9, 0.5], [0.2, 0.52], [1, 0.22]]); both("#ffffff", [[1, 0.24], [0.2, 0.55], [-0.6, 0.55], [-0.6, 0.6], [0.2, 0.62], [1, 0.3]]); }
  if (id === "grove") { both(second, [[0.95, 0.55], [0.2, 0.3], [-0.2, 0.75], [0.15, 0.6]]); both("#ffffff", [[-0.25, 0.8], [-0.7, 0.3], [-0.85, 0.35], [-0.5, 0.85]]); }
  if (id === "enstone") { both(second, [[0.3, 0.45], [-1, 0.2], [-1, 1], [-0.1, 1]]); ["#0a4bd1", "#ffffff", "#e4002b"].forEach((c, i) => T(c, [[0.66 + i * 0.05, -0.3], [0.71 + i * 0.05, -0.3], [0.71 + i * 0.05, 0.3], [0.66 + i * 0.05, 0.3]])); }
  if (id === "faenza") { both(second, [[0.7, 0.3], [0, 1], [-0.45, 1], [0.1, 0.45], [-0.5, 0.2], [-1, 0.45], [-1, 0], [0.4, 0]]); }
  if (id === "hinwil") { both(second, [[0.9, 0.3], [0, 0.95], [-0.25, 0.95], [0.55, 0.3]]); both("#0057d8", [[0.45, 0.35], [-0.35, 0.95], [-0.8, 0.95], [-0.1, 0.35]]); }
  if (id === "emerald") both(second, [[1, 0.7], [-0.5, 0.92], [-0.5, 0.98], [1, 0.78]]);
  if (id === "papaya") both(second, [[-0.15, 1], [-0.6, 0.25], [-1, 0.25], [-1, 1]]);

  for (const [base, dir] of [[0.25, 1], [0, -1]]) {
    const x = (u: number) => X(u * dir);
    const y = (z: number) => (1 - (base + (z / 1.5) * 0.25)) * S;
    const band = (fill: string, pts: number[][]) => poly(fill, pts.map(([u, z]) => [x(u), y(z)]));
    g.save();
    g.beginPath();
    g.rect(0, y(1.5), S, S * 0.25);
    g.clip();
    const sill = id === "rossa" ? second : "#131418";
    band(second, [[-1, 0.3], [0.3, 0.2], [1, 0.25], [1, 0.33], [0.2, 0.34], [-1, 0.52]]);
    if (id === "kannapolis") band("#d4a72c", [[-1, 0.54], [0.2, 0.36], [1, 0.34], [1, 0.38], [0.2, 0.41], [-1, 0.6]]);
    if (id === "silver_arrow") ["#14245c", "#e4002b"].forEach((c, i) => band(c, [[-1, 0.54 + i * 0.09], [0.2, 0.36 + i * 0.07], [1, 0.34 + i * 0.07], [1, 0.4 + i * 0.07], [0.2, 0.43 + i * 0.07], [-1, 0.63 + i * 0.09]]));
    band(sill, [[-1, 0], [1, 0], [1, 0.2], [-1, 0.2]]);
    // Number panel and wordmark share one baseline on the flank between the rear arch and undercut.
    const mid = 0.37;
    plate(x(-0.34), y(mid), label.length > 2 ? 104 : 82, 58);
    g.font = "italic 900 34px system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.lineWidth = 7;
    const dark = ["apex_rb", "silver_arrow", "hinwil"].includes(id);
    g.strokeStyle = dark ? "#ffffff" : "#101114";
    g.fillStyle = dark ? "#101114" : "#ffffff";
    g.strokeText(WORDMARK[id], x(-0.03), y(mid), 190);
    g.fillText(WORDMARK[id], x(-0.03), y(mid), 190);
    g.restore();
  }

  tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cache.set(key, tex);
  return tex;
}
